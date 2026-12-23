/**
 * Themes.js — tema acara: nama, tagline, logo, warna, dan pilihan frame.
 *
 * Paling banyak satu tema aktif (Script Property ACTIVE_THEME). Tanpa tema aktif,
 * semua halaman memakai tampilan standar.
 *
 * Warna: { accent, bg, ink } dalam #rrggbb; ink '' = otomatis dari kontras (dihitung di frontend).
 * templateIds kosong = semua frame aktif (atau hanya gaya siap pakai, kalau ada yang dicentang).
 * options: { filters, styles, fisheye, stickers } = yang boleh dipilih tamu. Nama filter dan gaya ada di
 * kiosk/js/looks.js dan kiosk/js/styles.js; di sini hanya bentuknya yang diperiksa, jadi menambah
 * filter tidak perlu rilis backend, dan kiosk mengabaikan nama yang tidak dikenalnya.
 *
 * File logo lama sengaja TIDAK dibuang saat logo diganti atau tema dihapus:
 * halaman unduh sesi lama masih menampilkannya.
 */

const MAX_LOGO_BYTES = 500 * 1024
const NO_OPTIONS = { filters: [], styles: [], fisheye: false, stickers: false }
const COLOR_PATTERN = /^#[0-9a-f]{6}$/i
const LOGO_SIGNATURES = {
  'image/png': hex => hex.indexOf('89504e470d0a1a0a') === 0,
  'image/jpeg': hex => hex.indexOf('ffd8ff') === 0,
  'image/webp': hex => hex.indexOf('52494646') === 0 && hex.slice(16, 24) === '57454250'
}

// sheet dibuat (atau ditambah kolomnya) saat tema disimpan, jadi setup() tidak perlu dijalankan ulang
function themesTable_() {
  const ss = spreadsheet_()
  const sheet = ss.getSheetByName('Themes')
  if (!sheet || sheet.getLastColumn() < SHEETS.Themes.length) ensureSheet_(ss, 'Themes', SHEETS.Themes)
  return table_('Themes')
}

function allThemes_() {
  return spreadsheet_().getSheetByName('Themes') ? table_('Themes').all() : []
}

function activeTheme_() {
  const id = prop_('ACTIVE_THEME')
  if (!id) return null
  const row = allThemes_().filter(t => t.id === id)[0]
  return row ? themeOut_(row) : null
}

function themeOut_(row) {
  return {
    id: row.id,
    version: row.updatedAt,
    name: row.name,
    tagline: row.tagline,
    logoId: row.logoFileId,
    colors: row.colors,
    templateIds: row.templateIds || [],
    options: row.options || NO_OPTIONS
  }
}

function listThemes_() {
  return { activeId: prop_('ACTIVE_THEME') || '', items: allThemes_().map(themeOut_) }
}

// logo sebagai data URL: kiosk dan admin menyimpannya di cache supaya tampil saat offline
function getThemeLogo_(body) {
  const id = str_(body.themeId, 'themeId', { max: 40 })
  const row = allThemes_().filter(t => t.id === id)[0]
  if (!row || !row.logoFileId) throw new AppError('not_found', 'Logo tidak ditemukan')

  const blob = DriveApp.getFileById(row.logoFileId).getBlob()
  return { logoId: row.logoFileId, dataUrl: `data:${blob.getContentType()};base64,${Utilities.base64Encode(blob.getBytes())}` }
}

function saveTheme_(body) {
  const id = str_(body.id, 'id', { optional: true, max: 40 })
  const name = str_(body.name, 'Nama acara', { max: 60 })
  const tagline = str_(body.tagline, 'Tagline', { optional: true, max: 120 })
  const colors = themeColors_(body.colors)
  const templateIds = (Array.isArray(body.templateIds) ? body.templateIds : []).slice(0, 100)
    .map(t => str_(t, 'Frame', { pattern: /^[A-Za-z0-9-]{2,64}$/ }))
  const options = body.options === undefined ? null : themeOptions_(body.options)
  const baseVersion = str_(body.baseVersion, 'baseVersion', { optional: true, max: 40 })
  const logo = body.logoData ? decodeLogo_(body.logoData) : null

  return withLock_(() => {
    const themes = themesTable_()
    const existing = id ? themes.findBy('id', id) : null
    if (id && !existing) throw new AppError('not_found', 'Tema tidak ditemukan')
    if (existing) requireVersion_(existing, baseVersion)

    const themeId = existing ? existing.id : 'tema-' + randomHex_().slice(0, 8)
    let logoFileId = existing && !body.removeLogo ? existing.logoFileId : ''
    if (logo) {
      const root = DriveApp.getFolderById(requireProp_('ROOT_FOLDER_ID'))
      const file = childFolder_(root, 'Logos').createFile(Utilities.newBlob(logo.bytes, logo.mimeType, themeId))
      file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)
      logoFileId = file.getId()
    }

    const data = {
      id: themeId, name, tagline, logoFileId, colors, templateIds, updatedAt: nowIso_(),
      // admin versi lama tidak mengirim options: pengaturan yang tersimpan jangan terhapus
      options: options || (existing && existing.options) || NO_OPTIONS
    }
    return themeOut_(existing ? themes.update(existing, data) : themes.insert(data))
  })
}

function deleteTheme_(body) {
  const id = str_(body.themeId, 'themeId', { max: 40 })
  return withLock_(() => {
    const themes = themesTable_()
    const row = themes.findBy('id', id)
    if (!row) throw new AppError('not_found', 'Tema tidak ditemukan')
    themes.remove(row)
    if (prop_('ACTIVE_THEME') === id) setProp_('ACTIVE_THEME', '')
    return { id, deleted: true }
  })
}

// themeId kosong = kembali ke tampilan standar
function activateTheme_(body) {
  const id = str_(body.themeId, 'themeId', { optional: true, max: 40 })
  return withLock_(() => {
    if (id && !themesTable_().findBy('id', id)) throw new AppError('not_found', 'Tema tidak ditemukan')
    setProp_('ACTIVE_THEME', id)
    return { activeId: id }
  })
}

/* =========================
   FRAME IKUT TEMA
========================= */

// frame untuk kiosk; pilihan tema yang semuanya terhapus/nonaktif → semua frame aktif, supaya kiosk tidak kosong
function themeTemplates_(activeRows, theme) {
  const chosen = theme && theme.templateIds.length ? activeRows.filter(t => theme.templateIds.indexOf(t.id) !== -1) : activeRows
  return chosen.length ? chosen : activeRows
}

// true = tema punya pilihan frame, tapi tidak ada satu pun yang bisa dipakai (operator perlu tahu)
function themeFramesMissing_(theme) {
  if (!theme || !theme.templateIds.length || theme.options.styles.length) return false
  return !table_('Templates').all().some(t => t.active && theme.templateIds.indexOf(t.id) !== -1)
}

/* =========================
   TEMA MILIK SESI
========================= */

// Disalin ke sesi, supaya QR acara lama tidak berubah setelah tema diganti, diubah, atau dihapus.
// Kiosk mengirim tema yang tampil saat tamu berfoto (sesinya bisa baru terkirim keesokan harinya).
function sessionTheme_(sent) {
  if (sent === null) return null
  try {
    if (sent !== undefined) {
      return {
        name: str_(sent.name, 'Nama acara', { max: 60 }),
        tagline: str_(sent.tagline, 'Tagline', { optional: true, max: 120 }),
        logoId: str_(sent.logoId, 'Logo', { optional: true, pattern: /^[A-Za-z0-9_-]{1,100}$/ }),
        colors: themeColors_(sent.colors)
      }
    }
  } catch (err) {
    // tema yang rusak tidak boleh menahan foto tamu
  }
  // kiosk versi lama tidak mengirim tema
  const active = activeTheme_()
  return active && { name: active.name, tagline: active.tagline, logoId: active.logoId, colors: active.colors }
}

/* =========================
   VALIDASI
========================= */

function themeColors_(input) {
  const c = input || {}
  return {
    accent: str_(c.accent, 'Warna utama', { pattern: COLOR_PATTERN }).toLowerCase(),
    bg: str_(c.bg, 'Warna latar', { pattern: COLOR_PATTERN }).toLowerCase(),
    ink: str_(c.ink, 'Warna teks', { optional: true, pattern: COLOR_PATTERN }).toLowerCase()
  }
}

function themeOptions_(input) {
  const o = input || {}
  const ids = (list, name) => (Array.isArray(list) ? list : []).slice(0, 30)
    .map(id => str_(id, name, { pattern: /^[a-z0-9-]{1,30}$/ }))
  return { filters: ids(o.filters, 'Filter'), styles: ids(o.styles, 'Gaya'), fisheye: o.fisheye === true, stickers: o.stickers === true }
}

function decodeLogo_(data) {
  const logo = decodeBase64_(data, Object.keys(LOGO_SIGNATURES), MAX_LOGO_BYTES)
  const head = logo.bytes.slice(0, 12).map(b => ((b + 256) % 256).toString(16).padStart(2, '0')).join('')
  // jenis dari browser tidak dipercaya begitu saja: isi filenya harus cocok
  if (!logo.mimeType || !LOGO_SIGNATURES[logo.mimeType](head)) {
    throw new AppError('invalid_input', 'Logo harus berupa gambar PNG, JPG, atau WebP')
  }
  return logo
}
