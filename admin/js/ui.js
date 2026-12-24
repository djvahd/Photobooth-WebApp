// ui.js — helper kecil untuk membuat elemen, toast, dialog, dan format waktu.

import { icon } from '../../shared/icon.js'

const PROPS = ['value', 'checked', 'disabled', 'hidden', 'selected', 'type', 'min', 'max', 'step']

/**
 * el('button', { class: 'btn', onclick: fn, text: 'Simpan' }, child1, child2)
 * `icon` = nama ikon di shared/icons.svg, tampil sebelum teks.
 * Teks selalu dimasukkan sebagai teks biasa (bukan HTML) → aman dari XSS.
 */
export function el(tag, props, ...children) {
  const node = document.createElement(tag)
  for (const [key, value] of Object.entries(props || {})) {
    if (value === null || value === undefined || value === false) continue
    if (key === 'icon') continue
    if (key === 'class') node.className = value
    else if (key === 'text') node.textContent = value
    else if (key === 'dataset') Object.assign(node.dataset, value)
    else if (key === 'style' && typeof value === 'object') Object.assign(node.style, value)
    else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2), value)
    else if (PROPS.includes(key)) node[key] = value
    else node.setAttribute(key, value === true ? '' : value)
  }
  if (props && props.icon) node.prepend(icon(props.icon), node.textContent ? ' ' : '')
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue
    node.append(child instanceof Node ? child : String(child))
  }
  return node
}

// ganti isi elemen; null/false dilewati (replaceChildren biasa menulisnya jadi teks "null")
export function fill(node, ...children) {
  node.replaceChildren(...children.flat().filter(c => c !== null && c !== undefined && c !== false))
}

/* =========================
   TOAST
========================= */

export function toast(message, type = 'info') {
  let box = document.getElementById('toasts')
  if (!box) {
    box = el('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite', popover: 'manual' })
    document.body.append(box)
  }
  const item = el('div', { class: `toast toast-${type}`, text: message })
  box.append(item)
  // dibuka ulang supaya selalu berada di atas dialog yang sedang tampil
  if (box.showPopover) {
    if (box.matches(':popover-open')) box.hidePopover()
    box.showPopover()
  }
  setTimeout(() => item.classList.add('is-leaving'), 3500)
  setTimeout(() => item.remove(), 4000)
}

/* =========================
   DIALOG
========================= */

const suspended = [] // editor berisi perubahan yang disembunyikan selama login ulang

// openModal({ title, body: Node, actions: [Node], wide }) → { dialog, close, tryClose, settled }
// isDirty: ada perubahan yang belum disimpan → ditanya sebelum ditutup, dan bertahan saat sesi admin berakhir
export function openModal({ title, body, actions = [], wide = false, onClose, isDirty, discardText, discardOk = 'Tutup tanpa menyimpan' }) {
  const dialog = el('dialog', { class: `modal${wide ? ' modal-wide' : ''}` },
    el('div', { class: 'modal-head' },
      el('h2', { text: title }),
      el('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Tutup', icon: 'x', onclick: () => tryClose() })
    ),
    el('div', { class: 'modal-body' }, body),
    actions.length ? el('div', { class: 'modal-actions' }, actions) : null
  )

  function close() {
    if (dialog.open) return dialog.close()
    // selesai saat disembunyikan (mis. penyimpanannya ternyata berhasil): jangan dibuka lagi
    const i = suspended.indexOf(dialog)
    if (i !== -1) {
      suspended.splice(i, 1)
      finish()
    }
  }

  // tombol tutup & Esc
  let asking = null
  async function tryClose() {
    asking = new AbortController()
    if (!isDirty || !isDirty() || await confirmDialog(discardText, { okText: discardOk, danger: true, signal: asking.signal })) close()
  }
  // pekerjaannya selesai selagi ditanya: pertanyaannya tidak berlaku lagi, hasilnya tetap terlihat
  const settled = () => { if (asking) asking.abort() }
  dialog.isDirty = isDirty

  // Chrome hanya mengizinkan "cancel" ditahan sekali per interaksi, jadi Esc ditangkap lebih awal
  const onKey = e => {
    if (e.key !== 'Escape' || [...document.querySelectorAll('dialog[open]')].pop() !== dialog) return
    e.preventDefault()
    e.stopImmediatePropagation() // dialog di bawahnya tidak ikut menanggapi Esc yang sama
    if (!e.repeat) tryClose()
  }
  document.addEventListener('keydown', onKey)
  dialog.addEventListener('cancel', e => {
    e.preventDefault()
    tryClose()
  })

  function finish() {
    document.removeEventListener('keydown', onKey)
    dialog.remove()
    if (onClose) onClose()
    if (dialog.onResumedClose) dialog.onResumedClose()
  }
  // event ini menyusul setelah close(), jadi bisa baru tiba saat editornya sudah dibuka lagi
  dialog.addEventListener('close', () => { if (!dialog.open && !suspended.includes(dialog)) finish() })
  document.body.append(dialog)
  dialog.showModal()
  return { dialog, close, tryClose, settled }
}

// Sesi admin berakhir: dialog ditutup supaya form login bisa dipakai. Editor yang berisi perubahan,
// beserta dialog di bawahnya, hanya disembunyikan. → true kalau ada yang disimpan
export function suspendModals() {
  const open = [...document.querySelectorAll('dialog[open]')] // urutan di halaman = urutan dibuka
  const lastDirty = open.findLastIndex(d => d.isDirty && d.isDirty())
  suspended.push(...open.slice(0, lastDirty + 1))
  open.forEach(d => d.close())
  return suspended.length > 0
}

// setelah login lagi; onDone dipanggil setiap kali editor yang dibuka lagi ditutup
export function resumeModals(onDone) {
  for (const dialog of suspended.splice(0)) {
    dialog.onResumedClose = onDone
    dialog.showModal()
  }
  window.dispatchEvent(new Event('resize')) // ukuran jendela bisa berubah selagi editor disembunyikan
}

export function confirmDialog(message, { okText = 'Ya', danger = false, signal } = {}) {
  return new Promise(resolve => {
    let answered = false
    const finish = value => {
      answered = true
      resolve(value)
      modal.close()
    }
    const modal = openModal({
      title: 'Konfirmasi',
      body: el('p', { text: message }),
      actions: [
        el('button', { class: 'btn btn-outline', type: 'button', text: 'Tidak jadi', onclick: () => finish(false) }),
        el('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', text: okText, onclick: () => finish(true) })
      ],
      onClose: () => { if (!answered) resolve(false) }
    })
    if (signal) signal.addEventListener('abort', () => modal.close())
  })
}

// Menyimpan data yang mungkin sudah diubah admin lain. send(true) = pastikan versinya masih sama,
// send(false) = timpa. → hasil simpan, atau null kalau pengguna batal menimpa
export async function saveUnlessChanged(what, send) {
  try {
    return await send(true)
  } catch (err) {
    if (err.code !== 'conflict') throw err
    const overwrite = await confirmDialog(`${what} ini sudah diubah sejak kamu membukanya, mungkin oleh admin lain. Kalau ditimpa, perubahan itu hilang dan diganti dengan milikmu.`, { okText: 'Timpa', danger: true })
    return overwrite ? send(false) : null
  }
}

/* =========================
   FORMAT
========================= */

export function fmtDate(iso) {
  if (!iso) return '–'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return '–'
  return d.toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
}

export function timeAgo(iso) {
  if (!iso) return 'belum pernah'
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 45) return 'baru saja'
  if (seconds < 3600) return `${Math.round(seconds / 60)} menit lalu`
  if (seconds < 86400) return `${Math.round(seconds / 3600)} jam lalu`
  return fmtDate(iso)
}

export function badge(text, kind = 'neutral') {
  return el('span', { class: `badge badge-${kind}`, text })
}

// Bentuk kosong selama data dimuat; wadahnya diberi kelas fade-swap supaya isinya muncul halus.
export function skeletons(count, { media = 0, lines = 2 } = {}) {
  return [
    el('p', { class: 'sr-only', role: 'status', text: 'Memuat…' }),
    ...Array.from({ length: count }, () => el('div', { class: 'skeleton-card', 'aria-hidden': 'true' },
      media ? el('div', { class: 'skeleton', style: { height: media + 'px' } }) : null,
      Array.from({ length: lines }, () => el('div', { class: 'skeleton skeleton-line' }))))
  ]
}

// Gambar dari Drive: wadahnya bentuk kosong sampai gambar pertama termuat atau gagal
export function shimmer(box) {
  box.classList.add('is-waiting')
  const done = () => box.classList.remove('is-waiting')
  box.addEventListener('load', done, true)
  box.addEventListener('error', done, true)
  return box
}

export function emptyState(text) {
  return el('div', { class: 'empty', text })
}

export function errorState(err, onRetry) {
  return el('div', { class: 'empty empty-error' },
    el('p', { text: err && err.message ? err.message : 'Gagal memuat data' }),
    onRetry ? el('button', { class: 'btn btn-outline', type: 'button', icon: 'arrow-clockwise', text: 'Coba lagi', onclick: onRetry }) : null
  )
}
