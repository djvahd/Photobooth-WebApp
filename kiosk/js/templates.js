// Daftar template frame: diambil dari backend, disimpan di cache supaya kiosk
// tetap bisa dipakai saat offline. Kalau admin belum membuat template sama
// sekali, kiosk memakai frame bawaan (assets/frame.png).
import { kioskApi } from './device.js'
import { kv } from './db.js'
import { styleTemplate, drawStyleFrame } from './styles.js'

export const BUILTIN_TEMPLATE = {
  id: '',
  builtin: true,
  name: 'Strip 3 Foto',
  frameUrl: 'assets/frame.png',
  version: 'builtin-1',
  config: {
    width: 1081,
    height: 3201,
    outputWidth: 1081,
    frameLayer: 'above',
    background: '#ffffff',
    // diukur otomatis dari lubang transparan frame.png (+2px supaya tidak ada celah)
    slots: [
      { x: 74, y: 573, w: 932, h: 621 },
      { x: 74, y: 1289, w: 932, h: 622 },
      { x: 74, y: 2007, w: 932, h: 622 }
    ],
    texts: []
  }
}

// salinan untuk saat offline; penyimpanan penuh tidak boleh menghalangi frame yang sudah diterima
const keep = (key, value) => kv.set(key, value).catch(err => console.warn('Frame tidak tersimpan untuk offline:', err))

// semua frame aktif, langsung dari server
export async function fetchTemplates(opts) {
  const list = await kioskApi('listTemplates', { allActive: true }, opts)
  await keep('templates', list)
  return list.length ? list : [BUILTIN_TEMPLATE]
}

// frame dan gaya pilihan tema; kalau tidak ada yang bisa dipakai, semua frame aktif (admin diberi peringatan)
export function themeTemplates(list, theme) {
  const ids = (theme && theme.templateIds) || []
  const styles = (theme && theme.options && theme.options.styles) || []
  const event = styles.length && { name: theme.name, tagline: theme.tagline, date: new Date().toISOString(), accent: theme.colors.accent }
  const chosen = list.filter(t => ids.includes(t.id))
    .concat(styles.map(id => styleTemplate(id, event)).filter(Boolean))
  return chosen.length ? chosen : list
}

export async function loadTemplates() {
  const cached = await kv.get('templates').catch(() => null)
  try {
    // internet tersendat: jangan menahan tamu semenit kalau daftar tersimpan sudah ada
    return await fetchTemplates({ timeoutMs: cached && cached.length ? 15000 : 60000 })
  } catch (err) {
    if (err.code === 'unauthorized') throw err
    // dibaca ulang: permintaan lain bisa sudah menyimpan daftar yang lebih baru
    const latest = await kv.get('templates').catch(() => cached)
    return latest && latest.length ? latest : [BUILTIN_TEMPLATE]
  }
}

// gambar frame sebagai data URL (aman dipakai di canvas)
export async function getFrameSrc(template) {
  if (template.builtin) return template.frameUrl
  if (template.style) return drawStyleFrame(template)
  if (!template.hasFrame) return null

  const key = 'frame:' + template.id
  const cached = await kv.get(key).catch(() => null)
  if (cached && cached.version === template.version) return cached.dataUrl

  try {
    const frame = await kioskApi('getFrame', { templateId: template.id }, { timeoutMs: 120000 })
    await keep(key, { version: frame.version, dataUrl: frame.dataUrl })
    return frame.dataUrl
  } catch (err) {
    // offline: pakai versi lama kalau ada
    if (cached) return cached.dataUrl
    throw err
  }
}

// unduh semua frame di belakang layar supaya siap dipakai saat offline
export async function preloadFrames(list) {
  for (const t of list) {
    if (t.style) continue // digambar di tempat, tidak ada yang diunduh
    try {
      await getFrameSrc(t)
    } catch (err) {
      // diabaikan: akan dicoba lagi saat template dipilih
    }
  }
}
