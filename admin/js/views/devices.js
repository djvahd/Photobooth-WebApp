// views/devices.js — kiosk terdaftar, status online, tambah kiosk (pairing), cabut akses.
import { adminApi } from '../auth.js'
import { onStatus, summarize } from '../status.js'
import { el, fill, toast, openModal, badge, timeAgo, emptyState, confirmDialog, errorState, skeletons } from '../ui.js'

export function mount(root) {
  const loading = () => skeletons(3, { lines: 4 })
  const list = el('div', { class: 'device-list fade-swap' }, loading())
  const station = el('section', { class: 'card print-only' })

  root.append(
    el('header', { class: 'view-head' },
      el('div', {}, el('h1', { text: 'Perangkat' }), el('p', { class: 'muted', text: 'Kiosk yang terhubung ke sistem.' })),
      el('button', { class: 'btn btn-primary', type: 'button', icon: 'plus', text: 'Tambah kiosk', onclick: addKiosk })
    ),
    list,
    el('h2', { class: 'section-title print-only', text: 'Stasiun cetak' }),
    station
  )

  function render(status) {
    const s = summarize(status)

    list.replaceChildren(...(s.kiosks.length ? s.kiosks.map(k => el('article', { class: 'card device' },
      el('div', { class: 'device-head' },
        el('div', {}, el('h3', { text: k.name }), el('span', { class: 'muted small mono', text: k.id })),
        k.online ? badge('Online', 'ok') : badge(k.heartbeat ? 'Offline' : 'Belum pernah aktif', k.heartbeat ? 'bad' : 'neutral')
      ),
      el('dl', { class: 'facts' },
        el('dt', { text: 'Terakhir aktif' }), el('dd', { text: k.heartbeat ? timeAgo(k.heartbeat.at) : 'belum pernah' }),
        el('dt', { text: 'Menunggu upload' }), el('dd', { text: `${Number(k.info.pendingUploads) || 0} sesi` }),
        el('dt', { text: 'Gagal upload' }), el('dd', { text: `${Number(k.info.failedUploads) || 0} sesi` }),
        Number(k.info.pendingVideos) ? el('dt', { text: 'Live photo menyusul' }) : null,
        Number(k.info.pendingVideos) ? el('dd', { text: `${Number(k.info.pendingVideos)} sesi · jangan tutup kiosk dulu` }) : null,
        k.info.storageLow ? el('dt', { text: 'Penyimpanan' }) : null,
        k.info.storageLow ? el('dd', { class: 'error-text', text: 'Hampir penuh' }) : null,
        k.info.lastError ? el('dt', { text: 'Error terakhir' }) : null,
        k.info.lastError ? el('dd', { class: 'error-text', text: String(k.info.lastError) }) : null
      ),
      Number(k.info.failedUploads) || Number(k.info.pendingVideos) || (Number(k.info.pendingUploads) && k.info.lastError)
        ? el('button', { class: 'btn btn-sm btn-outline', type: 'button', icon: 'arrow-clockwise', text: 'Coba upload lagi', onclick: () => retry(k) }) : null,
      el('button', { class: 'btn btn-sm btn-ghost', type: 'button', icon: 'link-break', text: 'Cabut akses', onclick: () => revoke(k) })
    )) : [emptyState('Belum ada kiosk. Klik "Tambah kiosk" untuk menghubungkan perangkat pertama.')]))

    const st = s.station
    fill(station,
      el('div', { class: 'device-head' },
        el('div', {},
          el('h3', { text: 'Laptop printer' }),
          el('span', { class: 'muted small', text: st.lastSeen ? `Terakhir aktif ${timeAgo(st.lastSeen)}` : 'Belum pernah aktif' })
        ),
        !st.online ? badge('Offline', 'bad') : st.paused ? badge('Dijeda', 'warn') : badge('Siap', 'ok')
      ),
      st.lastError ? el('p', { class: 'error-text small', text: 'Error terakhir: ' + st.lastError }) : null,
      el('p', { class: 'muted small', text: 'Atur di menu Antrean print pada laptop yang tersambung ke printer.' })
    )
  }

  async function addKiosk() {
    let result
    try {
      result = await adminApi('createPairingCode')
    } catch (err) {
      toast(err.message, 'bad')
      return
    }

    const timer = el('b', { text: '10:00' })
    const modal = openModal({
      title: 'Tambah kiosk',
      body: el('div', { class: 'pair-box' },
        el('p', { text: 'Di perangkat kiosk, buka halaman kiosk lalu masukkan kode ini:' }),
        el('div', { class: 'pair-code', text: result.code }),
        el('p', { class: 'muted' }, 'Berlaku ', timer, ' · hanya bisa dipakai sekali.')
      ),
      actions: [el('button', { class: 'btn btn-primary', type: 'button', text: 'Selesai', onclick: () => modal.close() })],
      onClose: () => clearInterval(tick)
    })

    const expires = Date.now() + result.expiresIn * 1000
    const tick = setInterval(() => {
      const left = Math.max(0, Math.round((expires - Date.now()) / 1000))
      timer.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`
      if (!left) clearInterval(tick)
    }, 1000)
  }

  async function retry(device) {
    try {
      await adminApi('retryUploads', { deviceId: device.id })
      toast(device.online ? 'Permintaan terkirim. Kiosk mencoba lagi dalam satu menit.' : 'Permintaan disimpan. Kiosk mencoba lagi kalau online dalam 6 jam ke depan.', 'ok')
    } catch (err) {
      toast(err.code === 'unknown_action' ? 'Perlu backend versi baru. Untuk sekarang, tekan "Coba upload lagi" di pengaturan kiosk.' : err.message, 'bad')
    }
  }

  async function revoke(device) {
    const ok = await confirmDialog(`Cabut akses "${device.name}"? Kiosk ini harus di-pairing ulang untuk dipakai lagi. Foto yang belum terupload tetap tersimpan di perangkat itu.`, { okText: 'Cabut akses', danger: true })
    if (!ok) return
    try {
      await adminApi('revokeDevice', { deviceId: device.id })
      toast('Akses dicabut', 'ok')
      if (refreshStatus) refreshStatus()
    } catch (err) {
      toast(err.message, 'bad')
    }
  }

  // gagal sebelum ada data: pesan dan tombol, bukan bentuk kosong terus. Data yang sudah tampil dibiarkan.
  function failed() {
    if (!list.querySelector('.skeleton-card')) return
    list.replaceChildren(errorState(new Error('Status perangkat belum bisa dimuat. Halaman ini mencoba lagi sendiri.'), () => {
      list.replaceChildren(...loading())
      if (refreshStatus) refreshStatus()
    }))
    fill(station, el('p', { class: 'muted', text: 'Status stasiun cetak belum bisa dimuat.' }))
  }

  const off = onStatus(render, failed)
  return { destroy: off }
}

// diisi app.js supaya halaman ini bisa meminta status terbaru
let refreshStatus = null
export function setStatusRefresher(fn) {
  refreshStatus = fn
}
