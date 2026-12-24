// views/expired.js — batas simpan foto: pilihannya di Pengaturan, dan daftar sesi yang sudah lewat batas.
// Foto hanya dibuang dari sini, setelah admin melihat daftarnya.
import { adminApi } from '../auth.js'
import { el, fill, toast, openModal, confirmDialog, fmtDate, errorState, skeletons } from '../ui.js'
import { eventLabel } from './events.js'

const CHOICES = [30, 60, 90, 180, 365]

export function retentionCard(settings, onSaved) {
  const current = settings.retentionDays
  const options = [0, ...new Set([...CHOICES, ...(current ? [current] : [])])].sort((a, b) => a - b)
  const select = el('select', { class: 'input', 'aria-label': 'Batas simpan foto' },
    options.map(n => el('option', { value: String(n), text: n ? `${n} hari` : 'Tidak dibatasi', selected: n === current })))
  const save = el('button', {
    class: 'btn btn-primary', type: 'button', text: 'Simpan',
    onclick: async () => {
      const days = Number(select.value)
      if (days === current) return toast('Batasnya tidak berubah')
      if (days && !await confirmDialog(`Batasi penyimpanan foto ${days} hari? Halaman unduh dan layar QR langsung memberi tahu tamu. Untuk sesi yang sudah ada, ${days} hari dihitung mulai hari ini. Belum ada yang dihapus: kamu sendiri yang membuangnya nanti, dari daftar.`, { okText: 'Pasang batas' })) return
      save.disabled = true
      try {
        const saved = await adminApi('saveSettings', { settings: { retentionDays: days } })
        toast(days ? 'Batas simpan foto dipasang' : 'Foto disimpan tanpa batas', 'ok')
        onSaved(saved)
      } catch (err) {
        toast(err.message, 'bad')
        save.disabled = false
      }
    }
  })
  return [
    el('h2', { text: 'Batas simpan foto' }),
    el('p', { class: 'muted', text: current
      ? `Tamu diberi tahu fotonya bisa dihapus setelah ${current} hari. Tidak ada yang terhapus sendiri: buka daftarnya, periksa, lalu buang dari sana.`
      : 'Foto tamu disimpan terus. Kalau dibatasi, tamu diberi tahu tanggalnya, dan kamu yang membuang foto lama dari daftar.' }),
    el('div', { class: 'row' }, select, save),
    current ? el('div', { class: 'row' }, el('button', { class: 'btn btn-outline', type: 'button', icon: 'images', text: 'Lihat foto yang lewat batas', onclick: openExpired })) : null
  ]
}

function openExpired() {
  let open = true
  let running = false
  const body = el('div', { class: 'day-folder fade-swap' }, skeletons(3, { lines: 1 }))
  const modal = openModal({
    title: 'Foto yang lewat batas',
    body,
    wide: true,
    isDirty: () => running,
    discardText: 'Penghapusan masih berjalan. Kalau ditutup, sisanya tidak jadi dibuang.',
    onClose: () => { open = false }
  })

  async function load(message) {
    try {
      const list = await adminApi('listExpired')
      if (open) render(list, message)
    } catch (err) {
      if (open) body.replaceChildren(errorState(err, () => load(message)))
    }
  }

  function render({ total, items, nextAt }, message) {
    fill(body,
      message ? el('p', { class: 'error-text', text: message }) : null,
      el('p', { text: total ? `${total} sesi sudah lewat batas${total > items.length ? `. Yang tampil ${items.length} sesi terlama` : ''}.` : 'Belum ada sesi yang lewat batas.' }),
      nextAt ? el('p', { class: 'muted', text: `Sesi berikutnya lewat batas ${fmtDate(nextAt)}.` }) : null,
      items.length ? el('ul', { class: 'expired-list' }, items.map(s => el('li', {},
        s.thumb ? el('img', { src: s.thumb.small, alt: '', loading: 'lazy', referrerpolicy: 'no-referrer' }) : null,
        el('span', {}, el('strong', { text: eventLabel(s.event) }), el('br'), el('span', { class: 'muted small', text: `${fmtDate(s.createdAt)} · ${s.photoCount} foto · ${s.id}` }))))) : null,
      items.length ? el('p', { class: 'muted', text: 'Yang dibuang masuk sampah Google Drive dan terhapus permanen setelah 30 hari. Link dan QR tamunya langsung mati.' }) : null,
      items.length ? el('div', { class: 'row' }, el('button', { class: 'btn btn-danger', type: 'button', icon: 'trash', text: `Buang ${items.length} sesi ini`, onclick: () => dispose(items) })) : null)
  }

  async function dispose(items) {
    if (!await confirmDialog(`Buang ${items.length} sesi ke sampah Google Drive? Tamu tidak bisa membukanya lagi.`, { okText: 'Buang', danger: true })) return
    running = true
    const progress = el('p', { text: 'Memeriksa daftarnya lagi…' })
    body.replaceChildren(progress)
    let failed = 0
    try {
      // batasnya bisa berubah selagi daftar ini terbuka: hanya yang masih lewat batas yang dibuang
      const still = new Set((await adminApi('listExpired')).items.map(s => s.id))
      const targets = items.filter(s => still.has(s.id))
      for (const [i, s] of targets.entries()) {
        if (!open) return
        progress.textContent = `Membuang ${i + 1} dari ${targets.length}…`
        try {
          await adminApi('deleteSession', { sessionId: s.id }, { timeoutMs: 120000 })
        } catch (err) {
          if (err.code === 'unauthorized') return body.replaceChildren(errorState(new Error('Sesi admin berakhir sebelum semuanya dibuang. Muat lagi daftarnya untuk melanjutkan.'), () => load()))
          failed++
        }
      }
      toast(`${targets.length - failed} sesi dibuang`, failed ? 'bad' : 'ok')
    } catch (err) {
      return load('Daftarnya tidak bisa diperiksa, jadi belum ada yang dibuang.')
    } finally {
      running = false
      modal.settled()
    }
    load(failed ? `${failed} sesi gagal dibuang. Coba lagi dari daftar ini, atau dari Sesi foto kalau tertulis "Belum tuntas dihapus".` : '')
  }

  load()
}
