// theme.js — mode terang/gelap halaman admin, disimpan per browser.
// Tema acara sengaja tidak dipakai di sini: warnanya hanya untuk kiosk dan halaman unduh.
import { adminApi } from './auth.js'
import { icon } from '../../shared/icon.js'
import { applyTheme } from '../../shared/theme.js'

const KEY = 'pb.admin.mode' // 'dark' | 'light'; belum dipilih = ikut perangkat
const DARK = { colors: { accent: '#f1f1f1', bg: '#17181a', ink: '' } }
const system = matchMedia('(prefers-color-scheme: dark)')
const logos = new Map() // logoId → data URL

export async function loadLogo(theme) {
  if (!theme || !theme.logoId) return null
  if (!logos.has(theme.logoId)) {
    const { logoId, dataUrl } = await adminApi('getThemeLogo', { themeId: theme.id }, { timeoutMs: 60000 })
    logos.set(logoId, dataUrl)
  }
  return logos.get(theme.logoId) || null
}

function isDark() {
  const saved = localStorage.getItem(KEY)
  return saved ? saved === 'dark' : system.matches
}

function render() {
  const dark = isDark()
  applyTheme(dark ? DARK : null)
  document.querySelectorAll('.mode-toggle').forEach(btn => {
    btn.replaceChildren(icon(dark ? 'sun' : 'moon'), dark ? 'Mode terang' : 'Mode gelap')
  })
}

export function startMode() {
  localStorage.removeItem('pb.admin.theme') // sisa versi lama yang mengikuti tema acara
  document.querySelectorAll('.mode-toggle').forEach(btn => btn.addEventListener('click', () => {
    localStorage.setItem(KEY, isDark() ? 'light' : 'dark')
    render()
  }))
  system.addEventListener('change', render)
  render()
}
