// Tema acara di kiosk: diterima lewat balasan heartbeat, disimpan di cache supaya tetap benar saat offline.
import { kioskApi } from './device.js'
import { kv } from './db.js'

const KEY = 'theme'
export const NO_THEME = { theme: null, logo: null }

export async function cachedTheme() {
  try {
    return (await kv.get(KEY)) || NO_THEME
  } catch (err) {
    return NO_THEME
  }
}

export const sameTheme = (a, b) => (a ? a.id + a.version : '') === (b ? b.id + b.version : '')

// → { theme, logo } yang baru, atau `current` kalau tidak ada yang berubah
export async function updateTheme(current, theme) {
  const logoDone = !theme || !theme.logoId || !!current.logo
  if (sameTheme(current.theme, theme) && logoDone) return current

  let logo = null
  if (theme && theme.logoId) {
    if (current.theme && current.theme.logoId === theme.logoId) logo = current.logo
    try {
      if (!logo) logo = (await kioskApi('getThemeLogo', { themeId: theme.id })).dataUrl
    } catch (err) {
      // tampil dulu tanpa logo; dicoba lagi di heartbeat berikutnya
      if (sameTheme(current.theme, theme)) return current
    }
  }
  return theme ? { theme, logo } : NO_THEME
}

export const storeTheme = current => kv.set(KEY, current).catch(() => {})
