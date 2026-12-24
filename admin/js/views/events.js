// views/events.js — rekap per acara dan unduhan semua fotonya. Acara = nama tema saat sesi dibuat.
import { adminApi } from '../auth.js'
import { el, fill, openModal, badge, fmtDate, emptyState, errorState, skeletons } from '../ui.js'
import { eventSessions, filesOf, zipFiles } from '../event-zip.js'

export const eventLabel = name => name || 'Tanpa tema'
export const sessionsHref = name => '#/sesi/acara=' + encodeURIComponent(name)

const number = n => n.toLocaleString('id-ID')
const clock = date => date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })

function busiestText({ at, sessions }) {
  const from = new Date(at)
  return `${from.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}, ${clock(from)}–${clock(new Date(from.getTime() + 3600e3))} (${number(sessions)} sesi)`
}

export function mount(root) {
  const list = el('div', { class: 'device-list fade-swap' }, skeletons(3, { lines: 4 }))
  root.append(
    el('header', { class: 'view-head' },
      el('div', {},
        el('h1', { text: 'Acara' }),
        el('p', { class: 'muted', text: 'Sesi dikelompokkan menurut nama tema yang aktif saat tamu berfoto. Dua acara dengan nama tema yang sama dihitung jadi satu.' }))),
    list)

  async function load() {
    try {
      const events = await adminApi('listEvents')
      list.replaceChildren(...(events.length ? events.map(card) : [emptyState('Belum ada sesi foto.')]))
    } catch (err) {
      if (err.code === 'unauthorized') return
      list.replaceChildren(err.code === 'unknown_action' ? emptyState('Rekap acara perlu backend versi baru.') : errorState(err, load))
    }
  }

  const fact = (label, value, cls = '') => [el('dt', { class: cls, text: label }), el('dd', { class: cls, text: value })]

  function card(e) {
    return el('article', { class: 'card device' },
      el('div', { class: 'device-head' },
        el('h3', { text: eventLabel(e.name) }),
        e.uploading ? badge(`${number(e.uploading)} belum lengkap`, 'warn') : null),
      el('dl', { class: 'facts' },
        fact('Sesi', number(e.sessions)),
        fact('Foto diambil', number(e.photos)),
        fact('Lembar dicetak', number(e.prints), 'print-only'),
        e.busiest ? fact('Jam tersibuk', busiestText(e.busiest)) : null,
        fact('Sesi pertama', fmtDate(e.firstAt)),
        fact('Sesi terakhir', fmtDate(e.lastAt))),
      el('div', { class: 'row' },
        el('a', { class: 'btn btn-sm btn-outline', href: sessionsHref(e.name), icon: 'images', text: 'Lihat sesi' }),
        el('button', { class: 'btn btn-sm btn-outline', type: 'button', icon: 'download-simple', text: 'Unduh semua foto', onclick: () => openDownload(e) })))
  }

  load()
  return {}
}

/* =========================
   UNDUH SEMUA FOTO
========================= */

const fileName = (name, part) => `${eventLabel(name).replace(/[^\p{L}\p{N} _-]+/gu, '').trim() || 'acara'} - bagian ${part}.zip`

function openDownload(event) {
  let open = true
  let running = false
  let parts = 0
  const urls = []
  const status = el('div', { 'aria-live': 'polite' })
  const partList = el('div', { class: 'row' })
  const start = el('button', { class: 'btn btn-primary', type: 'button', icon: 'download-simple', text: 'Mulai unduh', onclick: () => run(null) })

  const guard = e => { if (running) e.preventDefault() }
  window.addEventListener('beforeunload', guard)

  const modal = openModal({
    title: `Unduh foto ${eventLabel(event.name)}`,
    body: el('div', { class: 'day-folder' },
      el('p', { text: `${number(event.sessions)} sesi. Semua foto asli dan hasil berframe dikumpulkan jadi file ZIP, satu folder per sesi. Live photo tidak ikut.` }),
      el('p', { class: 'muted', text: 'Lakukan setelah acara selesai, karena unduhan ini memakai koneksi dan server yang sama dengan kiosk. Acara besar bisa butuh puluhan menit dan terbagi jadi beberapa file. Biarkan tab ini terbuka.' }),
      event.uploading ? el('p', { class: 'error-text', text: `${number(event.uploading)} sesi belum lengkap. Foto yang belum terkirim dari kiosk tidak ikut.` }) : null,
      start, status, partList),
    isDirty: () => running,
    discardText: 'Unduhan masih berjalan. Kalau ditutup, foto yang belum masuk file ZIP harus diunduh ulang.',
    discardOk: 'Hentikan unduhan',
    onClose: () => {
      open = false
      window.removeEventListener('beforeunload', guard)
      urls.forEach(url => URL.revokeObjectURL(url))
    }
  })

  function addPart(blob, part) {
    parts = part
    const url = URL.createObjectURL(blob)
    urls.push(url)
    const link = el('a', { class: 'btn btn-sm btn-outline', href: url, download: fileName(event.name, part), icon: 'download-simple', text: `Bagian ${part} (${Math.max(1, Math.round(blob.size / 1024 / 1024))} MB)` })
    partList.append(link)
    link.click() // browser bisa menahan unduhan otomatis berikutnya; tombolnya tetap ada
  }

  async function run(retryFiles) {
    running = true
    start.hidden = true
    const progress = el('p', { text: 'Mengambil daftar sesi…' })
    status.replaceChildren(progress)
    try {
      const files = retryFiles || filesOf(await eventSessions(event.name))
      if (!open) return
      progress.textContent = `0 dari ${number(files.length)} foto`
      const failed = await zipFiles(files, {
        alive: () => open,
        firstPart: parts + 1,
        onPart: addPart,
        onProgress: (done, total) => { progress.textContent = `${number(done)} dari ${number(total)} foto` }
      })
      if (!open) return
      fill(status,
        failed.length ? null : el('p', { text: parts ? 'Selesai. Kalau ada bagian yang tidak terunduh otomatis, tekan tombolnya di bawah.' : 'Tidak ada foto yang bisa diunduh.' }),
        failed.length ? el('p', { class: 'error-text', text: `${number(failed.length)} foto gagal diambil dan belum ada di file ZIP.` }) : null,
        failed.length ? el('button', { class: 'btn btn-primary', type: 'button', icon: 'arrow-clockwise', text: 'Ambil yang gagal', onclick: () => run(failed) }) : null)
    } catch (err) {
      if (open) status.replaceChildren(errorState(err, () => run(retryFiles)))
    } finally {
      running = false
      modal.settled()
    }
  }
}
