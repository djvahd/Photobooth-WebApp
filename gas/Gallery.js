/**
 * Gallery.js — galeri layar besar di lokasi acara. MATI secara bawaan.
 *
 * Yang tampil hanya hasil akhir sesi yang tamunya mencentang persetujuan di kiosk (kolom "gallery"),
 * dari acara yang sedang aktif, 24 jam terakhir. Dibuka dengan kunci acak di link-nya; menyalakan
 * galeri lagi setelah dimatikan membuat kunci baru, jadi link lama berhenti jalan.
 */

const GALLERY_MAX = 60
const GALLERY_WINDOW_MS = 24 * 60 * 60 * 1000
const GALLERY_CACHE_TTL = 20 // detik
const GALLERY_KEY_PATTERN = /^[0-9a-f]{32}$/

// nilai baru gallery dan galleryKey untuk saveSettings
function gallerySettings_(input, old) {
  const gallery = input.gallery === undefined ? old.gallery : !!input.gallery
  return { gallery, galleryKey: !gallery ? '' : old.gallery && old.galleryKey ? old.galleryKey : randomHex_() }
}

function getGallery_(body) {
  const key = str_(body.key, 'key', { pattern: GALLERY_KEY_PATTERN })
  const settings = readSettings_()
  if (!settings.gallery || key !== settings.galleryKey) throw new AppError('not_found', 'Galeri ini tidak aktif')

  const cache = CacheService.getScriptCache()
  const cached = cache.get('gallery')
  if (cached) return JSON.parse(cached)

  const theme = activeTheme_()
  const event = theme ? theme.name : ''
  const since = new Date(Date.now() - GALLERY_WINDOW_MS).toISOString()
  const sessions = table_('Sessions')
  const allowed = new Set(sessions.columns('theme', 'gallery').filter(r => r.gallery && eventOf_(r) === event).map(r => r._row))
  const recent = sessions.columns('id', 'status')
    .filter(r => allowed.has(r._row) && r.status === SESSION_STATUS.COMPLETE && r.createdAt > since)
    .sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
    .slice(0, GALLERY_MAX)
  const byRow = {}
  sessions.rows(recent.map(r => r._row)).forEach(r => { byRow[r._row] = r })

  const result = {
    theme,
    // hanya gambarnya: ID sesi dan token unduh tamu tidak ikut
    photos: recent.map(r => fileUrls_(byRow[r._row].finalFileId)).filter(Boolean).map(f => ({ id: f.id, url: f.medium }))
  }
  cache.put('gallery', JSON.stringify(result), GALLERY_CACHE_TTL)
  return result
}

// Tamu berubah pikiran, atau fotonya tidak pantas tampil. Fotonya sendiri tidak dihapus.
function hideFromGallery_(body) {
  const id = str_(body.sessionId, 'sessionId', { max: 64 })
  return withLock_(() => {
    table_('Sessions').update(requireSession_(id), { gallery: false })
    CacheService.getScriptCache().remove('gallery')
    return { id, gallery: false }
  })
}
