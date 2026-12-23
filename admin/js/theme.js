// theme.js — tema acara yang sedang aktif, diterapkan ke halaman admin.
// Disimpan di browser ini supaya halaman login sudah bertema sebelum masuk.
import { adminApi } from './auth.js'
import { applyTheme, themeLogo } from '../../shared/theme.js'
import { BRAND } from '../../shared/brand.js'

const KEY = 'pb.admin.theme' // { theme, logo }
const $ = id => document.getElementById(id)
const logos = new Map() // logoId → data URL

function readCache() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) || {}
  } catch (err) {
    return {}
  }
}

export async function loadLogo(theme) {
  if (!theme || !theme.logoId) return null
  if (!logos.has(theme.logoId)) {
    const { logoId, dataUrl } = await adminApi('getThemeLogo', { themeId: theme.id }, { timeoutMs: 60000 })
    logos.set(logoId, dataUrl)
  }
  return logos.get(theme.logoId) || null
}

function render(theme, logo) {
  applyTheme(theme)
  const name = theme ? theme.name : BRAND.EVENT_NAME
  $('brand-name').textContent = name
  $('login-brand').textContent = name
  document.title = `Admin · ${name}`
  const src = theme ? themeLogo(theme, logo) : BRAND.EVENT_LOGO
  for (const img of [$('brand-mark'), $('login-logo')]) {
    img.hidden = theme ? !src : img.id === 'login-logo'
    if (src) img.src = src
  }
  $('theme-reset').hidden = !theme
  $('login-theme-reset').hidden = !theme
}

export function showCachedTheme() {
  const { theme, logo } = readCache()
  if (theme && logo) logos.set(theme.logoId, logo)
  try {
    render(theme || null, logo)
  } catch (err) {
    clearTheme() // cache rusak
  }
}

// tampilan standar di browser ini saja
export function clearTheme() {
  localStorage.removeItem(KEY)
  render(null)
}

let shown = 0

// dipanggil dengan tema aktif dari server; null = tampilan standar
export async function setTheme(theme) {
  const mine = ++shown
  if (!theme) return clearTheme()
  const cached = readCache()
  if (cached.theme && cached.theme.id === theme.id && cached.theme.version === theme.version && (cached.logo || !theme.logoId)) return

  const logo = await loadLogo(theme).catch(() => null) // tanpa logo pun warnanya tetap dipakai
  if (mine !== shown) return
  render(theme, logo)
  try {
    localStorage.setItem(KEY, JSON.stringify({ theme, logo }))
  } catch (err) {
    // penyimpanan penuh: tema tetap tampil sampai halaman ditutup
  }
}
