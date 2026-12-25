// views/sessions.js — daftar sesi foto, detail, QR/link download, dan cetak.
import { adminApi } from '../auth.js'
import { el, fill, toast, openModal, confirmDialog, badge, fmtDate, timeAgo, emptyState, errorState, skeletons, shimmer } from '../ui.js'
import { onStatus } from '../status.js'
import { STATUS_LABEL as PRINT_STATUS } from './print.js'
import { eventLabel } from './events.js'
import qrcode from '../../../shared/vendor/qrcode.mjs'
import { slideshow } from '../../../shared/slideshow.js'
import { loadLiveVideo } from '../../../shared/live-video.js'

const PAGE_SIZE = 24
const REFRESH_MS = 20000
const STUCK_LIMIT = 200          // batas server
const STUCK_MS = 10 * 60 * 1000  // tanpa berkas baru selama ini = tertahan, bukan sekadar sedang dikirim
const DOWNLOAD_PAGE = new URL('../download/', location.href).href

const STATUS_BADGE = {
  complete: ['Selesai', 'ok'],
  uploading: ['Mengupload', 'warn'],
  incomplete: ['Tidak lengkap', 'bad'],
  deleting: ['Belum tuntas dihapus', 'bad']
}

// backend lama tidak mengirim updatedAt dan missingPhotos
const lastFileAt = s => s.updatedAt || s.createdAt
const isStuck = s => s.status === 'uploading' && Date.now() - new Date(lastFileAt(s)).getTime() > STUCK_MS
const statusBadge = s => (isStuck(s) ? ['Tertahan', 'bad'] : STATUS_BADGE[s.status] || [s.status, 'neutral'])

function missingText(s) {
  const photos = s.photoCount - s.uploadedPhotos
  return [
    photos ? (s.missingPhotos ? `foto ${s.missingPhotos.join(', ')}` : `${photos} foto`) : '',
    s.final ? '' : 'hasil akhir'
  ].filter(Boolean).join(' dan ')
}

let deviceNames = {} // id → nama; kiosk yang aksesnya dicabut tetap dikenali

async function loadDeviceNames() {
  const devices = await adminApi('listDevices')
  deviceNames = Object.fromEntries(devices.map(d => [d.id, d.name + (d.revoked ? ' (akses dicabut)' : '')]))
}

export function mount(root) {
  let stuckOnly = false
  let query = ''
  // dari halaman Acara: #/sesi/acara=<nama>; null = semua acara, '' = sesi tanpa tema
  const asked = location.hash.match(/^#\/sesi\/acara=(.*)$/)
  let event = asked ? decodeURIComponent(asked[1]) : null
  let items = []
  let total = 0
  let searchTimer = null

  const search = el('input', { class: 'input', type: 'search', placeholder: 'Cari ID sesi…', 'aria-label': 'Cari sesi' })
  const count = el('span', { class: 'muted' })
  const grid = el('div', { class: 'session-grid fade-swap' }, skeletons(8, { media: 200 }))
  const more = el('button', { class: 'btn btn-outline', type: 'button', text: 'Muat lebih banyak', hidden: true })

  const stuckBtn = el('button', {
    class: 'btn btn-outline', type: 'button', 'aria-pressed': 'false', text: 'Belum lengkap',
    onclick: () => {
      stuckOnly = !stuckOnly
      stuckBtn.setAttribute('aria-pressed', String(stuckOnly))
      stuckBtn.className = `btn ${stuckOnly ? 'btn-primary' : 'btn-outline'}`
      load(true)
    }
  })

  const ALL = '-'
  const eventSelect = el('select', {
    class: 'input', 'aria-label': 'Acara', hidden: true,
    onchange: () => {
      event = eventSelect.value === ALL ? null : eventSelect.value.slice(1)
      load(true)
    }
  })
  // backend lama tidak mengenal acara: pilihannya tidak tampil, semua sesi terlihat seperti biasa
  adminApi('listEvents').then(events => {
    const names = events.map(e => e.name)
    if (event !== null && !names.includes(event)) names.push(event)
    eventSelect.replaceChildren(
      el('option', { value: ALL, text: 'Semua acara' }),
      ...names.map(name => el('option', { value: '=' + name, text: eventLabel(name) })))
    eventSelect.value = event === null ? ALL : '=' + event
    eventSelect.hidden = names.length < 2 && event === null
  }).catch(() => {})

  root.append(
    el('header', { class: 'view-head session-head' },
      el('div', {}, el('h1', { text: 'Sesi foto' }), count),
      el('div', { class: 'view-tools' }, search, eventSelect, stuckBtn,
        el('button', { class: 'btn btn-outline', type: 'button', text: 'Semua foto per tanggal', onclick: () => openDayFolder(items[0] && items[0].createdAt) }),
        el('button', { class: 'btn btn-outline', type: 'button', icon: 'arrow-clockwise', 'aria-label': 'Muat ulang', onclick: () => load(true) }, el('span', { text: 'Muat ulang' })))
    ),
    grid,
    el('div', { class: 'center' }, more)
  )

  search.addEventListener('input', () => {
    clearTimeout(searchTimer)
    searchTimer = setTimeout(() => {
      query = search.value.trim()
      load(true)
    }, 350)
  })
  more.addEventListener('click', () => load(false))

  let request = 0 // hanya jawaban permintaan terakhir yang dipakai; pencarian lama bisa dijawab belakangan
  let loading = false
  let partial = false // saringan hanya memeriksa sebagian sesi (batas server, atau backend lama)

  // quiet: penyegaran berkala, jadi daftarnya tidak diredupkan dan gambarnya tidak berkedip
  async function load(reset, quiet = false) {
    if (!reset && loading) return // daftar baru sedang ditunggu; halaman berikutnya menyusul setelah itu
    const mine = ++request
    loading = true
    if (reset && !quiet) grid.setAttribute('aria-busy', 'true') // daftar lama diredupkan sampai yang baru datang
    // nama kiosk hanya pelengkap: menyusul belakangan, dan kalau gagal ID-nya yang tampil
    if (reset) loadDeviceNames().then(() => { if (stuckOnly && !loading) render() }).catch(() => {})
    try {
      const filter = event === null ? { query } : { query, event }
      const result = await adminApi('listSessions', stuckOnly
        ? { ...filter, status: 'uploading', limit: STUCK_LIMIT }
        : { ...filter, limit: PAGE_SIZE, offset: reset ? 0 : items.length })
      if (mine !== request) return
      // sesi baru menggeser urutan di server, jadi halaman berikutnya bisa berisi sesi yang sudah tampil
      const shown = new Set(reset ? [] : items.map(s => s.id))
      items = (reset ? [] : items).concat(result.items.filter(s => !shown.has(s.id)))
      total = result.total
      partial = stuckOnly && result.total > result.items.length
      if (stuckOnly) {
        items = items.filter(s => s.status === 'uploading') // backend lama mengabaikan status
        total = items.length
      }
      render(quiet)
    } catch (err) {
      if (err.code === 'unauthorized' || mine !== request) return
      grid.replaceChildren(errorState(err, () => load(true)))
    } finally {
      if (mine === request) {
        loading = false
        grid.removeAttribute('aria-busy')
      }
    }
  }

  function render(quiet = false) {
    count.textContent = `${total} sesi${partial ? ` · hanya ${STUCK_LIMIT} sesi terbaru yang diperiksa` : ''}`
    more.hidden = items.length >= total
    if (!items.length) {
      grid.replaceChildren(emptyState(query || event !== null && !stuckOnly ? 'Tidak ada sesi yang cocok.' : stuckOnly ? (partial ? 'Tidak ada yang tertahan di antara sesi terbaru.' : 'Semua sesi sudah lengkap.') : 'Belum ada sesi foto.'))
      return
    }
    grid.replaceChildren(...items.map(s => card(s, quiet)))
  }

  // 2+ foto → bergantian seperti GIF; 1 foto / belum ada foto → gambar biasa
  function thumbnail(s) {
    if (s.previews && s.previews.length) return slideshow(s.previews)
    if (s.thumb) return el('img', { src: s.thumb.thumb, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' })
    return el('span', { class: 'muted', text: 'Belum ada foto' })
  }

  function card(s, quiet) {
    const [label, kind] = statusBadge(s)
    return el('button', { class: 'session-card', type: 'button', onclick: () => openDetail(s.id, () => load(true)) },
      !quiet && (s.thumb || (s.previews && s.previews.length))
        ? shimmer(el('div', { class: 'session-thumb' }, thumbnail(s)))
        : el('div', { class: 'session-thumb' }, thumbnail(s)),
      el('div', { class: 'session-meta' },
        el('strong', { class: 'mono', text: s.id }),
        el('span', { class: 'muted small', text: timeAgo(s.createdAt) }),
        stuckOnly ? el('span', { class: 'small', text: `Dari ${deviceNames[s.deviceId] || s.deviceId}` }) : null,
        stuckOnly ? el('span', { class: 'small', text: `Kurang ${missingText(s)}` }) : null,
        stuckOnly && s.updatedAt ? el('span', { class: 'muted small', text: `Berkas terakhir masuk ${timeAgo(lastFileAt(s))}` }) : null,
        el('div', { class: 'badges' },
          badge(label, kind),
          s.gallery ? badge('Setuju galeri', 'neutral') : null,
          s.legacy ? badge('Akun lama', 'neutral') : null,
          el('span', { class: 'badges print-only' },
            s.prints.done ? badge(`Dicetak ${s.prints.done}×`, 'ok') : null,
            s.prints.queued ? badge('Antre cetak', 'warn') : null,
            s.prints.failed ? badge('Cetak gagal', 'bad') : null)
        )
      )
    )
  }

  load(true)
  // muat ulang berkala hanya saat melihat halaman pertama tanpa pencarian
  const timer = setInterval(() => {
    if (!loading && !query && !stuckOnly && items.length <= PAGE_SIZE && !document.querySelector('dialog[open]')) load(true, true)
  }, REFRESH_MS)

  const offStatus = onStatus(status => {
    const n = status.sessions ? status.sessions.uploading : 0
    stuckBtn.textContent = n ? `Belum lengkap (${n})` : 'Belum lengkap'
  })

  return { destroy: () => { clearInterval(timer); offStatus() } }
}

/* =========================
   SEMUA FOTO SATU TANGGAL
========================= */

function openDayFolder(latest) {
  const input = el('input', { class: 'input', type: 'date', 'aria-label': 'Tanggal acara' })
  input.value = new Date(latest || Date.now()).toLocaleDateString('sv-SE') // yyyy-mm-dd menurut jam laptop
  const result = el('div', { 'aria-live': 'polite' })
  openModal({
    title: 'Semua foto per tanggal',
    body: el('div', { class: 'day-folder' },
      el('p', { class: 'muted', text: 'Foto disimpan di Google Drive, satu folder per tanggal. Buka foldernya, klik nama folder di bagian atas, lalu pilih Download untuk mengambil semuanya.' }),
      input, result,
      el('p', { class: 'muted small', text: 'Folder ini privat: hanya terbuka di browser yang masuk dengan akun Google pemilik Drive. Acara yang melewati tengah malam terbagi di dua tanggal.' }))
  })

  let request = 0
  async function check() {
    const mine = ++request
    if (!input.value) return result.replaceChildren()
    result.replaceChildren(el('p', { class: 'muted', text: 'Memeriksa…' }))
    try {
      const day = await adminApi('getDayFolder', { date: input.value })
      if (mine !== request) return
      fill(result,
        el('p', { text: day.total ? `${day.total} sesi pada tanggal ini.` : 'Tidak ada sesi pada tanggal ini.' }),
        day.uploading ? el('p', { class: 'error-text', text: `${day.uploading} sesi belum lengkap. Tunggu sampai semua foto terkirim supaya tidak ada yang tertinggal.` }) : null,
        day.url && day.total ? el('a', { class: 'btn btn-primary', href: day.url, target: '_blank', rel: 'noopener', icon: 'arrow-square-out', text: 'Buka folder di Drive' }) : null)
    } catch (err) {
      if (mine !== request || err.code === 'unauthorized') return
      result.replaceChildren(err.code === 'unknown_action'
        ? el('p', { class: 'error-text', text: 'Perlu backend versi baru. Untuk sekarang, buka folder Photobooth/Sessions di Google Drive.' })
        : errorState(err, check))
    }
  }
  input.addEventListener('change', check)
  check()
}

/* =========================
   DETAIL SESI
========================= */

async function openDetail(sessionId, onDeleted) {
  const body = el('div', { class: 'detail fade-swap' }, skeletons(1, { media: 320, lines: 3 }))
  const modal = openModal({ title: `Sesi ${sessionId}`, body, wide: true })

  let s
  try {
    s = await adminApi('getSession', { sessionId })
  } catch (err) {
    body.replaceChildren(errorState(err))
    return
  }

  const link = DOWNLOAD_PAGE + '#t=' + s.downloadToken
  const qr = qrcode(0, 'M')
  qr.addData(link)
  qr.make()
  const qrBox = el('div', { class: 'qr' })
  // SVG dibuat oleh library dari link milik sendiri (bukan input pengguna)
  qrBox.innerHTML = qr.createSvgTag({ cellSize: 6, margin: 0, scalable: true })

  const copies = el('select', { class: 'input input-sm', 'aria-label': 'Jumlah cetak' },
    [1, 2, 3, 4, 5].map(n => el('option', { value: String(n), text: `${n} lembar` }))
  )
  const printBtn = el('button', {
    class: 'btn btn-primary', type: 'button', icon: 'printer', text: 'Cetak',
    disabled: s.status !== 'complete',
    onclick: async () => {
      printBtn.disabled = true
      try {
        await adminApi('enqueuePrint', { sessionId: s.id, copies: Number(copies.value) })
        toast('Masuk antrean print', 'ok')
        modal.close()
      } catch (err) {
        toast(err.message, 'bad')
        printBtn.disabled = false
      }
    }
  })

  const copyBtn = el('button', {
    class: 'btn btn-outline', type: 'button', icon: 'copy', text: 'Salin link',
    onclick: async () => {
      try {
        await navigator.clipboard.writeText(link)
        toast('Link disalin', 'ok')
      } catch (err) {
        toast('Gagal menyalin link', 'bad')
      }
    }
  })

  const hideBtn = !s.gallery ? null : el('button', {
    class: 'btn btn-outline', type: 'button', text: 'Keluarkan dari galeri',
    onclick: async () => {
      hideBtn.disabled = true
      try {
        await adminApi('hideFromGallery', { sessionId: s.id })
        hideBtn.remove()
        onDeleted() // tanda di daftar ikut hilang
        toast('Foto dikeluarkan dari galeri dalam sekitar 1 menit', 'ok')
      } catch (err) {
        toast(err.message, 'bad')
        hideBtn.disabled = false
      }
    }
  })

  // penghapusan sebelumnya terhenti di Drive: link sudah mati, file-nya belum semua dibuang
  const halfDeleted = s.status === 'deleting'
  const deleteBtn = el('button', {
    class: 'btn btn-danger', type: 'button', icon: 'trash', text: halfDeleted ? 'Selesaikan penghapusan' : 'Hapus sesi',
    onclick: async () => {
      if (!await confirmDialog(`Hapus sesi ${s.id}? Link dan QR tamu langsung berhenti jalan, dan cetakan yang masih menunggu dibatalkan. Fotonya masuk sampah Google Drive dan terhapus permanen setelah 30 hari.${s.status === 'uploading' ? ` Yang belum terkirim (${missingText(s)}) ikut dibuang dari kiosk dan TIDAK bisa dipulihkan.` : ''}${s.legacy ? ' Foto aslinya di folder akun lama tidak ikut dihapus.' : ''}`, { okText: 'Hapus sesi', danger: true })) return
      deleteBtn.disabled = true
      try {
        await adminApi('deleteSession', { sessionId: s.id }, { timeoutMs: 120000 })
        toast('Sesi dihapus', 'ok')
        modal.close()
        onDeleted()
      } catch (err) {
        toast(err.code === 'unknown_action' ? 'Perlu backend versi baru untuk menghapus sesi.' : err.message, 'bad')
        deleteBtn.disabled = false
        if (err.code === 'drive_failed') onDeleted() // daftar menandai sesi ini belum tuntas
      }
    }
  })

  fill(body,
    el('div', { class: 'detail-main' },
      el('div', { class: 'detail-final' },
        s.final
          ? el('img', { src: s.final.view, alt: 'Foto dengan frame', referrerpolicy: 'no-referrer' })
          : el('p', { class: 'muted', text: `Foto final belum diupload (${s.uploadedPhotos}/${s.photoCount} foto masuk).` })
      ),
      el('aside', { class: 'detail-side' },
        el('dl', { class: 'facts' },
          el('dt', { text: 'Waktu' }), el('dd', { text: fmtDate(s.createdAt) }),
          el('dt', { text: 'Status' }), el('dd', { text: statusBadge(s)[0] }),
          el('dt', { text: 'Foto' }), el('dd', { text: `${s.uploadedPhotos}/${s.photoCount}` }),
          s.status === 'uploading' ? [el('dt', { text: 'Kurang' }), el('dd', { text: missingText(s) })] : null,
          s.status === 'uploading' && s.updatedAt ? [el('dt', { text: 'Berkas terakhir masuk' }), el('dd', { text: fmtDate(lastFileAt(s)) })] : null,
          el('dt', { text: 'Perangkat' }), el('dd', deviceNames[s.deviceId] ? { text: deviceNames[s.deviceId] } : { class: 'mono', text: s.deviceId || '–' })
        ),
        isStuck(s) ? el('p', { class: 'muted small', text: 'Foto yang kurang mungkin masih ada di kiosk itu. Periksa antreannya di menu Perangkat.' }) : null,
        el('div', { class: 'detail-print print-only' }, copies, printBtn),
        el('h3', { text: 'Link download tamu' }),
        qrBox,
        el('div', { class: 'row' }, copyBtn,
          el('a', { class: 'btn btn-outline', href: link, target: '_blank', rel: 'noopener', icon: 'arrow-square-out', text: 'Buka' })),
        el('div', { class: 'row' }, hideBtn, deleteBtn),
        halfDeleted ? el('p', { class: 'error-text', text: 'Link tamu sudah mati, tapi file di Drive belum semuanya dibuang.' }) : null,
        s.printJobs.length ? el('h3', { class: 'print-only', text: 'Riwayat cetak' }) : null,
        s.printJobs.length ? el('ul', { class: 'mini-list print-only' },
          s.printJobs.map(j => el('li', {}, `${fmtDate(j.createdAt)} · ${j.copies} lembar · ${(PRINT_STATUS[j.status] || [j.status])[0]}${j.error ? ' (' + j.error + ')' : ''}`))) : null
      )
    ),
    s.photos.length ? el('h3', { text: 'Foto satu per satu' }) : null,
    el('div', { class: 'detail-photos' },
      s.photos.map((p, i) => el('a', { href: p.download, target: '_blank', rel: 'noopener', title: `Download foto ${i + 1}` },
        el('img', { src: p.thumb, alt: `Foto ${i + 1}`, loading: 'lazy', referrerpolicy: 'no-referrer' })))
    ),
    liveSection(s)
  )
}

// backend lama tidak mengirim videos
function liveSection(s) {
  const videos = (s.videos || []).map((file, i) => ({ file, i })).filter(v => v.file)
  if (!videos.length && !s.videosPending) return null
  return [
    el('h3', { text: 'Live photo' }),
    s.videosPending ? el('p', { class: 'muted small', text: `${s.videosPending} live photo belum diterima: masih di kiosk, atau gagal dikirim. Fotonya tidak terpengaruh.` }) : null,
    el('div', { class: 'detail-photos' }, videos.map(({ file, i }) => {
      const play = el('button', {
        class: 'btn btn-outline', type: 'button', icon: 'play', text: `Putar ${i + 1}`,
        onclick: async () => {
          play.disabled = true
          try {
            const video = await loadLiveVideo(s.downloadToken, i)
            play.replaceWith(video)
            video.play().catch(() => { video.controls = true })
          } catch (err) {
            toast('Live photo tidak bisa diputar di sini. Coba unduh videonya.', 'bad')
            play.disabled = false
          }
        }
      })
      return el('div', { class: 'live-tile' }, play,
        el('a', { class: 'btn btn-outline', href: file.download, target: '_blank', rel: 'noopener', icon: 'download-simple', text: `Unduh ${i + 1}` }))
    }))
  ]
}
