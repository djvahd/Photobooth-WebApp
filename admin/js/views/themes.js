// views/themes.js — tema acara: daftar, editor dengan pratinjau kiosk, aktif/nonaktif.
import { adminApi } from '../auth.js'
import { loadLogo } from '../theme.js'
import { applyTheme, themeLogo, autoInk, contrast, MIN_CONTRAST } from '../../../shared/theme.js'
import { composeImage } from '../../../kiosk/js/compose.js'
import { FILTERS, NO_FILTER } from '../../../kiosk/js/looks.js'
import { STYLES, styleTemplate, drawStyleFrame } from '../../../kiosk/js/styles.js'
import { loadFrameSrc } from './frames.js'
import { openEditor as openFrameEditor } from './frame-editor.js'
import { el, fill, toast, badge, openModal, emptyState, errorState, confirmDialog, saveUnlessChanged, skeletons } from '../ui.js'

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const LOGO_MAX_CHARS = 640 * 1024 // base64 dari ±480KB; batas backend 500KB
const PRESETS = [
  ['Netral polos', 'serbaguna, minimalis, formal', [
    ['Putih', '#2b2b2b', '#ffffff'],
    ['Beige', '#8a6a48', '#f6efe5'],
    ['Abu-abu', '#4b5563', '#f0f1f3'],
    ['Hitam', '#ffffff', '#121212']
  ]],
  ['Metallic', 'pernikahan, gala, pesta malam', [
    ['Emas', '#d4a72c', '#14161c'],
    ['Perak', '#c3c8d0', '#1b1e24'],
    ['Rose gold', '#c98088', '#fff6f4']
  ]],
  ['Bold & retro', 'vintage, editorial, brand', [
    ['Maroon', '#7f1d2d', '#fdf5ee'],
    ['Merah', '#c81e1e', '#fff8ef'],
    ['Biru', '#1d4ed8', '#f5f8ff'],
    ['Burgundy', '#f0c98b', '#4a0f1f']
  ]],
  ['Pastel', 'wisuda, ulang tahun', [
    ['Biru muda', '#86bfec', '#f3f9ff'],
    ['Pink lembut', '#ff78ae', '#ffffff'],
    ['Kuning pucat', '#f7d774', '#fffdf3']
  ]]
]
// sama dengan tampilan standar di tokens.css
const DEFAULT_COLORS = { accent: '#2b2b2b', bg: '#ffffff', ink: '' }

export function mount(root) {
  const grid = el('div', { class: 'frame-grid fade-swap' }, skeletons(3, { media: 180 }))
  root.append(
    el('header', { class: 'view-head' },
      el('div', {},
        el('h1', { text: 'Tema acara' }),
        el('p', { class: 'muted', text: 'Tema aktif mengatur nama, logo, warna, dan frame di kiosk dan halaman unduh tamu. Kiosk berganti tema dalam satu menit, saat berada di layar awal.' })
      ),
      el('button', { class: 'btn btn-primary', type: 'button', icon: 'plus', text: 'Buat tema', onclick: () => openThemeEditor(null, load) })
    ),
    grid
  )

  async function load() {
    let result
    try {
      result = await adminApi('listThemes')
    } catch (err) {
      if (err.code === 'unknown_action') return grid.replaceChildren(emptyState('Tema acara perlu backend versi baru. Rilis backend lebih dulu.'))
      if (err.code !== 'unauthorized') grid.replaceChildren(errorState(err, load))
      return
    }
    grid.replaceChildren(...(result.items.length
      ? result.items.map(t => card(t, t.id === result.activeId))
      : [emptyState('Belum ada tema. Kiosk dan halaman unduh memakai tampilan standar.')]))
  }

  function card(theme, active) {
    const preview = kioskPreview()
    preview.update(theme, null)
    loadLogo(theme).then(logo => preview.update(theme, logo)).catch(() => {})

    return el('article', { class: 'card frame-card' },
      preview.node,
      el('div', { class: 'frame-info' },
        el('h3', { text: theme.name }),
        el('div', { class: 'badges' },
          active ? badge('Aktif', 'ok') : badge('Tidak dipakai', 'neutral'),
          badge(contents(theme), 'neutral'))
      ),
      el('div', { class: 'row' },
        el('button', { class: `btn btn-sm ${active ? 'btn-outline' : 'btn-primary'}`, type: 'button', text: active ? 'Nonaktifkan' : 'Aktifkan', onclick: () => activate(active ? '' : theme.id) }),
        el('button', { class: 'btn btn-sm btn-outline', type: 'button', icon: 'pencil-simple', text: 'Edit', onclick: () => openThemeEditor(theme, load) }),
        el('a', { class: 'btn btn-sm btn-outline', href: `../kiosk/?pratinjau=${encodeURIComponent(theme.id)}`, target: '_blank', rel: 'noopener', icon: 'eye', text: 'Coba di layar kiosk' }),
        el('button', { class: 'btn btn-sm btn-outline', type: 'button', icon: 'copy', text: 'Salin', onclick: e => copy(theme, e.currentTarget) }),
        el('button', { class: 'btn btn-sm btn-ghost', type: 'button', icon: 'trash', text: 'Hapus', onclick: () => remove(theme, active) })
      )
    )
  }

  function contents({ templateIds, options }) {
    const styles = options ? options.styles.length : 0
    const only = options && options.filters.length === 1 && FILTERS.find(f => f.id === options.filters[0])
    const parts = [
      templateIds.length ? `${templateIds.length} frame` : '',
      styles ? `${styles} gaya` : '',
      options && options.filters.length > 1 ? `${options.filters.length} filter` : '',
      only && only.id !== NO_FILTER ? `Filter ${only.name}` : '', // terpasang di semua foto tanpa ditanyakan
      options && options.fisheye ? 'Fish eye' : '',
      options && options.stickers ? 'Stiker' : ''
    ].filter(Boolean)
    if (!templateIds.length && !styles) parts.unshift('Semua frame')
    return parts.join(' · ')
  }

  // salinannya baru tersimpan setelah admin menekan Simpan di editor
  async function copy(theme, button) {
    button.disabled = true
    try {
      const logo = await loadLogo(theme)
      openThemeEditor(null, load, { ...structuredClone(theme), id: undefined, logoId: '', name: `${theme.name.slice(0, 50)} (salinan)`, logo })
    } catch (err) {
      if (err.code !== 'unauthorized') toast(`Logo tema ini belum bisa disalin: ${err.message}`, 'bad')
    } finally {
      button.disabled = false
    }
  }

  async function activate(themeId) {
    try {
      await adminApi('activateTheme', { themeId })
      toast(themeId ? 'Tema diaktifkan' : 'Kembali ke tampilan standar', 'ok')
      load()
    } catch (err) {
      toast(err.message, 'bad')
    }
  }

  async function remove(theme, active) {
    const effect = active ? ' Kiosk dan halaman unduh kembali ke tampilan standar.' : ''
    if (!await confirmDialog(`Hapus tema "${theme.name}"?${effect} QR sesi lama tetap memakai tema ini.`, { okText: 'Hapus', danger: true })) return
    try {
      await adminApi('deleteTheme', { themeId: theme.id })
      toast('Tema dihapus', 'ok')
      load()
    } catch (err) {
      toast(err.message, 'bad')
    }
  }

  load()
  return { destroy() {}, reload: load }
}

/* =========================
   PRATINJAU LAYAR AWAL KIOSK
========================= */

function kioskPreview() {
  const logo = el('img', { class: 'theme-preview-logo', alt: '', hidden: true })
  const name = el('strong', { class: 'theme-preview-name' })
  const tagline = el('span', { class: 'theme-preview-tagline' })
  const node = el('div', { class: 'theme-preview', role: 'img', 'aria-label': 'Pratinjau layar awal kiosk' },
    logo, name, tagline,
    el('span', { class: 'theme-preview-btn', text: 'Mulai' }),
    el('span', { class: 'theme-preview-hint', text: 'Ketuk untuk memulai sesi foto' }))

  return {
    node,
    update(theme, logoSrc) {
      applyTheme(theme, node)
      name.textContent = theme.name || 'Nama acara'
      tagline.textContent = theme.tagline
      const src = themeLogo(theme, logoSrc)
      logo.hidden = !src
      if (src) logo.src = src
    }
  }
}

/* =========================
   LOGO
========================= */

// dikecilkan di browser: sisi terpanjang 512px, lalu diperkecil lagi sampai muat
async function readLogo(file) {
  if (!LOGO_TYPES.includes(file.type)) throw new Error('Logo harus PNG, JPG, atau WebP')
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch (err) {
    throw new Error('Gambar tidak bisa dibaca. Coba file lain.')
  }
  for (let size = 512; size >= 128; size /= 2) {
    const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const dataUrl = canvas.toDataURL('image/webp', 0.9) // Safari tidak bisa WebP dan otomatis memberi PNG
    if (dataUrl.length <= LOGO_MAX_CHARS) return dataUrl
  }
  throw new Error('Logo terlalu besar. Coba gambar yang lebih sederhana.')
}

/* =========================
   EDITOR
========================= */

// theme: tema yang diedit, atau null = tema baru; from: isi awal tema baru (Salin), { …tema, logo }
function openThemeEditor(theme, onSaved, from = theme) {
  const state = {
    name: from ? from.name : '',
    tagline: from ? from.tagline : '',
    colors: from ? { ...from.colors } : { ...DEFAULT_COLORS },
    templateIds: from ? from.templateIds.slice() : [],
    options: Object.assign({ filters: [], styles: [], fisheye: false, stickers: false }, from && structuredClone(from.options)),
    newLogo: (from && from.logo) || null, // logo salinan disimpan sebagai file sendiri
    removeLogo: false
  }
  let logo = state.newLogo // yang sedang tampil di pratinjau
  let templates = null

  const snapshot = () => JSON.stringify([state.name, state.tagline, state.colors, state.templateIds, state.options, state.newLogo && state.newLogo.length, state.removeLogo])
  const saved = snapshot()

  const preview = kioskPreview()
  const text = (key, maxlength, placeholder) => el('input', {
    class: 'input', value: state[key], maxlength: String(maxlength), placeholder, 'aria-label': placeholder,
    oninput: e => { state[key] = e.target.value; render() }
  })
  const color = (key, label) => el('input', { type: 'color', 'aria-label': label, oninput: e => { state.colors[key] = e.target.value; render() } })

  const nameInput = text('name', 60, 'Nama acara')
  const taglineInput = text('tagline', 120, 'Tagline (boleh kosong)')
  const accentInput = color('accent', 'Warna utama')
  const bgInput = color('bg', 'Warna latar')
  const inkInput = color('ink', 'Warna teks')
  const inkAuto = el('input', { type: 'checkbox', onchange: e => { state.colors.ink = e.target.checked ? '' : autoInk(state.colors.bg); render() } })
  const inkWarning = el('div', { class: 'theme-warning', role: 'status' })
  const frameBox = el('div', { class: 'theme-frames fade-swap' }, skeletons(2, { lines: 1 }))
  const removeLogoBtn = el('button', {
    class: 'btn btn-sm btn-ghost', type: 'button', icon: 'trash', text: 'Hapus logo',
    onclick: () => { state.newLogo = null; state.removeLogo = true; logo = null; render() }
  })
  const fileInput = el('input', {
    type: 'file', accept: LOGO_TYPES.join(), hidden: true,
    onchange: async e => {
      const file = e.target.files[0]
      e.target.value = ''
      if (!file) return
      try {
        logo = state.newLogo = await readLogo(file)
        state.removeLogo = false
        render()
      } catch (err) {
        toast(err.message, 'bad')
      }
    }
  })

  // urutannya mengikuti daftar di kiosk, bukan urutan mencentang
  const toggle = (key, all, id, on) => {
    state.options[key] = all.map(x => x.id).filter(x => (x === id ? on : state.options[key].includes(x)))
  }
  const filterBox = el('div', { class: 'theme-checks' }, FILTERS.map(f => el('label', { class: 'switch' },
    el('input', { type: 'checkbox', checked: state.options.filters.includes(f.id), onchange: e => toggle('filters', FILTERS, f.id, e.target.checked) }),
    el('span', { text: f.name }))))
  const styleBox = el('div', { class: 'theme-frames theme-styles' }, STYLES.map(s => {
    const img = el('img', { alt: '' })
    const sample = styleTemplate(s.id, { name: state.name || 'Nama acara', tagline: state.tagline, date: new Date().toISOString(), accent: state.colors.accent })
    composeImage(sample, [], drawStyleFrame(sample), { width: 120, placeholders: true, type: 'image/png' })
      .then(dataUrl => { img.src = dataUrl })
      .catch(() => {})
    const count = `${s.slots.length} foto`
    const filter = s.filter === NO_FILTER ? '' : ` · ${FILTERS.find(f => f.id === s.filter).name}`
    return el('label', { class: 'theme-frame' },
      el('input', { type: 'checkbox', checked: state.options.styles.includes(s.id), onchange: e => toggle('styles', STYLES, s.id, e.target.checked) }),
      img, el('span', {}, s.name, el('span', { class: 'muted small', text: ` ${count}${filter}` })))
  }))

  const saveBtn = el('button', { class: 'btn btn-outline', type: 'button', text: 'Simpan', onclick: () => save(false) })
  const saveActiveBtn = el('button', { class: 'btn btn-primary', type: 'button', text: 'Simpan & aktifkan', onclick: () => save(true) })

  const form = el('div', { class: 'editor-form' },
    el('div', { class: 'field' }, el('label', { text: 'Nama acara' }), nameInput),
    el('div', { class: 'field' }, el('label', { text: 'Tagline' }), taglineInput),
    el('div', { class: 'field' }, el('label', { text: 'Logo' }), fileInput,
      el('div', { class: 'row' },
        el('button', { class: 'btn btn-sm btn-outline', type: 'button', icon: 'upload-simple', text: 'Pilih logo…', onclick: () => fileInput.click() }), removeLogoBtn),
      el('span', { class: 'muted small', text: 'PNG, JPG, atau WebP. Ukuran disesuaikan otomatis. Tanpa logo sendiri, logo kamera bawaan tampil dengan warna tema.' })),
    el('div', { class: 'field' }, el('label', { text: 'Paket warna' }),
      PRESETS.map(([group, use, colors]) => el('div', { class: 'theme-presets' },
        el('span', { class: 'small' }, el('b', { text: group }), ` · ${use}`),
        el('div', { class: 'row' }, colors.map(([label, accent, bg]) => el('button', {
          class: 'theme-preset', type: 'button', 'aria-label': `Paket warna ${label}`,
          onclick: () => { state.colors = { accent, bg, ink: '' }; render() }
        }, el('span', { class: 'theme-swatch', style: { background: `linear-gradient(135deg, ${bg} 50%, ${accent} 50%)` } }), label)))))),
    el('label', { class: 'theme-color' }, accentInput, 'Warna utama (tombol)'),
    el('label', { class: 'theme-color' }, bgInput, 'Warna latar'),
    el('label', { class: 'theme-color' }, inkInput, 'Warna teks'),
    el('label', { class: 'switch' }, inkAuto, el('span', { text: 'Warna teks otomatis' })),
    inkWarning,
    el('div', { class: 'field' }, el('label', { text: 'Frame untuk tema ini' }),
      el('span', { class: 'muted small', text: 'Tidak ada frame maupun gaya yang dicentang = semua frame aktif dipakai.' }),
      frameBox,
      el('div', { class: 'row' }, el('button', {
        class: 'btn btn-sm btn-outline', type: 'button', icon: 'upload-simple', text: 'Unggah frame baru', disabled: false,
        onclick: () => openFrameEditor(null, null, created => {
          templates = (templates || []).concat(created)
          state.templateIds.push(created.id)
          renderFrames()
        })
      }))),
    el('div', { class: 'field' }, el('label', { text: 'Gaya siap pakai' }),
      el('span', { class: 'muted small', text: 'Bingkai dan filternya sudah jadi satu. Teksnya memakai nama acara dan tanggal hari itu.' }),
      styleBox),
    el('div', { class: 'field' }, el('label', { text: 'Filter yang boleh dipilih tamu' }),
      el('span', { class: 'muted small', text: 'Satu yang dicentang = langsung dipakai tanpa bertanya. Tidak ada = foto asli. Foto tanpa filter selalu ikut disimpan.' }),
      filterBox),
    el('label', { class: 'switch' },
      el('input', { type: 'checkbox', checked: state.options.fisheye, onchange: e => { state.options.fisheye = e.target.checked } }),
      el('span', { text: 'Tamu boleh memakai efek fish eye' })),
    el('label', { class: 'switch' },
      el('input', { type: 'checkbox', checked: state.options.stickers, onchange: e => { state.options.stickers = e.target.checked } }),
      el('span', { text: 'Tamu boleh menghias foto (stiker dan coretan)' }))
  )

  const modal = openModal({
    title: theme ? `Edit tema: ${theme.name}` : from ? 'Salin tema' : 'Buat tema',
    wide: true,
    body: el('div', { class: 'editor' }, el('div', { class: 'editor-left theme-stage' }, preview.node), form),
    actions: [el('button', { class: 'btn btn-outline', type: 'button', text: 'Batal', onclick: () => modal.tryClose() }), saveBtn, saveActiveBtn],
    isDirty: () => snapshot() !== saved,
    discardText: 'Perubahan tema belum disimpan. Tutup tanpa menyimpan?'
  })

  function render() {
    const { accent, bg, ink } = state.colors
    preview.update({ ...state, logoId: theme && !state.removeLogo && theme.logoId }, logo)
    accentInput.value = accent
    bgInput.value = bg
    inkInput.value = ink || autoInk(bg)
    inkAuto.checked = !ink
    removeLogoBtn.hidden = !logo

    const ratio = ink ? contrast(ink, bg) : MIN_CONTRAST
    const weak = ratio < MIN_CONTRAST
    const faint = contrast(accent, bg) < 1.3
    inkWarning.hidden = !weak && !faint
    fill(inkWarning,
      weak ? el('p', { text: `Teks sulit dibaca di latar ini (kontras ${ratio.toFixed(1)}:1, sebaiknya minimal 4,5:1).` }) : null,
      weak ? el('button', { class: 'btn btn-sm btn-standard', type: 'button', text: 'Kembali ke otomatis', onclick: () => { state.colors.ink = ''; render() } }) : null,
      faint ? el('p', { text: 'Warna utama hampir sama dengan latar, jadi tombol sulit terlihat.' }) : null)
  }

  function renderFrames() {
    fill(frameBox, templates.length ? templates.map(t => {
      const img = el('img', { alt: '' })
      loadFrameSrc(t)
        .then(src => composeImage(t, [], src, { width: 90, placeholders: true, type: 'image/png' }))
        .then(dataUrl => { img.src = dataUrl })
        .catch(() => {})
      return el('label', { class: 'theme-frame' },
        el('input', {
          type: 'checkbox', checked: state.templateIds.includes(t.id),
          onchange: e => { state.templateIds = state.templateIds.filter(id => id !== t.id).concat(e.target.checked ? t.id : []) }
        }),
        img, el('span', { text: t.name + (t.active ? '' : ' (nonaktif)') }))
    }) : el('p', { class: 'muted small', text: 'Belum ada frame. Kiosk memakai frame bawaan.' }))
  }

  async function loadFrames() {
    try {
      const list = await adminApi('listTemplates')
      // frame yang diunggah selagi daftar dimuat jangan hilang
      templates = list.concat((templates || []).filter(t => !list.some(x => x.id === t.id)))
      renderFrames()
    } catch (err) {
      frameBox.replaceChildren(errorState(err, loadFrames)) // juga saat sesi admin berakhir: editor ini bisa dibuka lagi
    }
  }

  async function save(activate) {
    if (!state.name.trim()) return toast('Nama acara wajib diisi', 'bad')
    // acara dikenali dari nama temanya (gas/Events.js)
    if (theme && state.name.trim() !== theme.name && !await confirmDialog(
      `Ganti nama "${theme.name}" jadi "${state.name.trim()}"? Sesi yang sudah ada tetap di acara "${theme.name}": rekap dan ZIP-nya terpisah, dan fotonya tidak lagi tampil di galeri layar besar.`,
      { okText: 'Ganti nama' })) return
    const buttons = [saveBtn, saveActiveBtn]
    const enable = () => buttons.forEach(b => { b.disabled = false })
    buttons.forEach(b => { b.disabled = true })
    try {
      const result = await saveUnlessChanged('Tema', check => adminApi('saveTheme', {
        id: theme ? theme.id : undefined,
        name: state.name.trim(),
        tagline: state.tagline.trim(),
        colors: state.colors,
        // frame yang sudah dihapus tidak ikut disimpan lagi
        templateIds: templates ? state.templateIds.filter(id => templates.some(t => t.id === id)) : state.templateIds,
        options: state.options,
        // menimpa: logonya juga dikembalikan ke yang tampil di editor ini
        logoData: state.newLogo || (check ? undefined : logo || undefined),
        removeLogo: state.removeLogo || (!check && !(theme && theme.logoId)) || undefined,
        baseVersion: check && theme ? theme.version : undefined
      }, { timeoutMs: 120000 }))
      if (!result) return enable()
      theme = result // kalau aktivasi gagal, Simpan berikutnya mengubah tema ini, bukan membuat kembar
      if (activate) await adminApi('activateTheme', { themeId: result.id })
      const { filters, styles, fisheye, stickers } = state.options
      if (!result.options && (filters.length || styles.length || fisheye || stickers)) toast('Tema disimpan, tapi filter dan gaya belum: perlu backend versi baru.', 'bad')
      else toast(activate ? 'Tema disimpan dan diaktifkan' : 'Tema disimpan', 'ok')
      modal.close()
      onSaved()
    } catch (err) {
      toast(err.message, 'bad')
      enable()
    }
  }

  render()
  loadFrames()
  if (theme) loadLogo(theme).then(src => { if (!state.newLogo && !state.removeLogo) { logo = src; render() } }).catch(() => {})
}
