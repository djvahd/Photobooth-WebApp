// status.js — bar status di atas halaman admin + peringatan.
// Mengambil getStatus setiap 15 detik; masalah ditampilkan sebagai banner merah
// dan (kalau diizinkan) notifikasi browser.
import { adminApi } from './auth.js'
import { el } from './ui.js'

const POLL_MS = 15000
const KIOSK_OFFLINE_MS = 3 * 60 * 1000      // kiosk heartbeat tiap 60 dtk
const STATION_OFFLINE_MS = 2 * 60 * 1000    // stasiun cetak heartbeat tiap 30 dtk

let timer = null
let lastAlertKeys = new Set()
const listeners = new Map() // fn → onFail
let latest = null

// onFail: status terbaru gagal dimuat, yang terakhir diterima mungkin sudah usang
export function onStatus(fn, onFail) {
  listeners.set(fn, onFail)
  if (latest) fn(latest)
  return () => listeners.delete(fn)
}

export function startStatus(bar, banner) {
  stopStatus()
  const refresh = async () => {
    try {
      latest = await adminApi('getStatus', {}, { timeoutMs: 30000 })
      render(bar, banner, latest)
      listeners.forEach((_, fn) => fn(latest))
    } catch (err) {
      if (err.code !== 'unauthorized') {
        update(bar, [chip('Tidak bisa terhubung ke server', 'bad')])
        listeners.forEach(onFail => onFail && onFail())
      }
    }
  }
  refresh()
  timer = setInterval(refresh, POLL_MS)
  return refresh
}

export function stopStatus() {
  clearInterval(timer)
}

function isFresh(heartbeat, maxAgeMs) {
  return !!heartbeat && Date.now() - new Date(heartbeat.at).getTime() < maxAgeMs
}

const GB = 1024 ** 3
const STORAGE_LOW = GB          // sekitar 250 sesi
const STORAGE_CRITICAL = GB / 5
const SESSION_BYTES = 4 * 1024 * 1024 // perkiraan: 3 foto, hasil akhir, dan live photo

const fmtBytes = n => (n >= GB ? `${(n / GB).toFixed(1).replace('.', ',')} GB` : `${Math.round(n / 1024 / 1024)} MB`)

// ruang Google Drive; null = backend lama, akun tanpa batas, atau tidak terbaca
export function driveSpace(storage) {
  if (!storage || !storage.limit) return null
  const free = Math.max(0, storage.limit - storage.used)
  return {
    level: free < STORAGE_CRITICAL ? 'bad' : free < STORAGE_LOW ? 'low' : 'ok',
    text: `Sisa ${fmtBytes(free)} dari ${fmtBytes(storage.limit)}, cukup untuk sekitar ${Math.floor(free / SESSION_BYTES)} sesi.`
  }
}

// ringkasan yang dipakai bar status & halaman lain
export function summarize(status) {
  const kiosks = status.devices.map(d => ({
    ...d,
    online: isFresh(d.heartbeat, KIOSK_OFFLINE_MS),
    info: (d.heartbeat && d.heartbeat.info) || {}
  }))
  const admin = status.admin
  const stationInfo = (admin && admin.info) || {}
  const stationOnline = !!stationInfo.printStation && isFresh(admin, STATION_OFFLINE_MS)

  return {
    kiosks,
    kiosksOnline: kiosks.filter(k => k.online).length,
    pendingUploads: kiosks.reduce((sum, k) => sum + (Number(k.info.pendingUploads) || 0), 0),
    failedUploads: kiosks.reduce((sum, k) => sum + (Number(k.info.failedUploads) || 0), 0),
    station: {
      online: stationOnline,
      paused: !!stationInfo.paused,
      lastError: stationInfo.lastError || null,
      lastSeen: admin ? admin.at : null
    },
    printerOff: status.printerEnabled === false,
    printQueue: status.printQueue,
    drive: driveSpace(status.storage)
  }
}

// href: halaman yang bisa menindaklanjutinya
function chip(text, kind, href) {
  return el(href ? 'a' : 'span', { class: `chip${kind ? ' is-' + kind : ''}`, href, tabindex: href ? null : '-1', text })
}

// Isi yang sama tidak ditulis ulang, dan fokus keyboard tetap di link yang sama:
// status dimuat tiap 15 detik, jadi tanpa ini link yang sedang dipilih hilang.
function update(box, nodes) {
  const sign = nodes.map(n => `${n.className}|${n.getAttribute('href')}|${n.textContent}`).join('\n')
  if (box.dataset.sign === sign) return
  box.dataset.sign = sign
  const old = [...box.children]
  const at = old.indexOf(document.activeElement)
  const key = n => n.dataset.key || n.textContent.split(':')[0]
  box.replaceChildren(...nodes)
  if (at === -1) return
  const next = nodes.find(n => key(n) === key(old[at])) || nodes[Math.min(at, nodes.length - 1)]
  if (next) next.focus()
  else box.previousElementSibling?.querySelector('a')?.focus() // peringatan terakhir selesai: pindah ke bar status
}

function render(bar, banner, status) {
  const s = summarize(status)

  let stationChip
  if (!s.station.online) stationChip = chip('Stasiun cetak offline', s.printQueue.queued ? 'bad' : '', '#/print')
  else if (s.station.paused) stationChip = chip('Printer dijeda', 'warn', '#/print')
  else stationChip = chip('Printer siap', 'ok', '#/print')

  update(bar, [
    chip(`Kiosk online: ${s.kiosksOnline}/${s.kiosks.length}`, s.kiosks.length && !s.kiosksOnline ? 'bad' : s.kiosksOnline ? 'ok' : '', '#/perangkat'),
    chip(`Menunggu upload: ${s.pendingUploads}`, s.pendingUploads ? 'warn' : 'ok', '#/perangkat'),
    ...(s.printerOff ? [] : [chip(`Antrean print: ${s.printQueue.queued + s.printQueue.printing}`, s.printQueue.queued ? 'warn' : 'ok', '#/print'), stationChip])
  ])

  // ===== peringatan =====
  const alerts = []
  s.kiosks.filter(k => k.heartbeat && !k.online).forEach(k => {
    alerts.push({ key: 'kiosk-' + k.id, text: `Kiosk "${k.name}" tidak terhubung (offline).` })
  })
  s.kiosks.filter(k => k.online && k.info.cameraMissing).forEach(k => {
    alerts.push({ key: 'camera-' + k.id, text: `Kamera "${k.info.cameraMissing}" di kiosk "${k.name}" tidak terhubung. Kiosk memakai kamera lain.` })
  })
  s.kiosks.filter(k => k.online && k.info.storageLow).forEach(k => {
    alerts.push({ key: 'storage-' + k.id, text: `Penyimpanan kiosk "${k.name}" hampir penuh, foto berikutnya bisa gagal disimpan. Kosongkan ruang di perangkat itu.` })
  })
  if (s.drive && s.drive.level !== 'ok') alerts.push({ key: 'drive-storage', text: `Google Drive hampir penuh. ${s.drive.text} Kalau penuh, foto tertahan di kiosk.` })
  if (status.themeFramesMissing) alerts.push({ key: 'theme-frames', text: 'Semua frame pilihan tema aktif sudah dihapus atau dinonaktifkan. Kiosk memakai frame lain — atur di menu Tema acara.' })
  if (s.failedUploads) alerts.push({ key: 'upload-failed', text: `${s.failedUploads} sesi gagal diupload dari kiosk — cek menu Perangkat.` })
  if (!s.printerOff && s.printQueue.failed) alerts.push({ key: 'print-failed', text: `${s.printQueue.failed} job print gagal — buka Antrean print untuk cetak ulang.` })
  if (!s.printerOff && s.printQueue.queued && !s.station.online) alerts.push({ key: 'station-offline', text: 'Ada foto menunggu dicetak, tapi stasiun cetak offline. Nyalakan stasiun cetak di laptop printer.' })
  if (s.printQueue.queued && s.station.online && s.station.paused) alerts.push({ key: 'station-paused', text: 'Printer dijeda — foto tetap mengantre sampai dilanjutkan.' })

  banner.hidden = alerts.length === 0
  update(banner, alerts.map(a => el('a', { href: alertPage(a.key), dataset: { key: a.key }, icon: 'warning', text: a.text })))

  notifyNew(alerts)
}

function alertPage(key) {
  if (key === 'theme-frames') return '#/tema'
  if (key === 'drive-storage') return '#/siapkan'
  return key === 'print-failed' || key.startsWith('station-') ? '#/print' : '#/perangkat'
}

function notifyNew(alerts) {
  const keys = new Set(alerts.map(a => a.key))
  const fresh = alerts.filter(a => !lastAlertKeys.has(a.key))
  lastAlertKeys = keys
  if (!fresh.length) return

  if ('Notification' in window && Notification.permission === 'granted') {
    fresh.forEach(a => new Notification('Photobooth Admin', { body: a.text, tag: a.key }))
  }
  beep()
}

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.15, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.4)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.4)
  } catch (err) {
    // browser tidak mendukung audio — abaikan
  }
}
