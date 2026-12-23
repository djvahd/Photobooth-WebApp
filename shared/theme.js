// Tema acara: dari 3 warna pilihan operator menjadi semua token di tokens.css.
// Dipakai kiosk, admin, dan halaman unduh. Tanpa tema, tokens.css berlaku apa adanya.
export const MIN_CONTRAST = 4.5 // WCAG AA untuk teks biasa

const DARK = '#1a1a1a'
const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16))
const toHex = values => '#' + values.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')

// t = 0 → a, t = 1 → b
export function mix(a, b, t) {
  const to = rgb(b)
  return toHex(rgb(a).map((v, i) => v + (to[i] - v) * t))
}

function luminance(hex) {
  const [r, g, b] = rgb(hex).map(v => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// warna teks yang pasti terbaca di atas warna ini (hitam murni hanya kalau dua lainnya kurang)
export function autoInk(bg) {
  return [DARK, '#ffffff'].find(ink => contrast(ink, bg) >= MIN_CONTRAST) || '#000000'
}

// campuran terkuat yang masih bisa dibaca bersama `against`
function readableMix(from, to, strongest, against, min) {
  for (let t = strongest; t > 0.001; t -= strongest / 20) {
    const color = mix(from, to, t)
    if (contrast(color, against) >= min) return color
  }
  return from
}

export function themeVars({ accent, bg, ink: chosen }) {
  const ink = chosen || autoInk(bg)
  // teks pilihan manual boleh kurang kontras; turunannya jangan memperburuk
  const min = Math.min(MIN_CONTRAST, contrast(ink, bg))
  const accentInk = autoInk(accent)
  const surface = readableMix(bg, ink, 0.03, ink, min)
  const surface2 = readableMix(bg, ink, 0.06, ink, min)
  const muted = [0.35, 0.28, 0.2, 0.12, 0.06].map(t => mix(ink, bg, t))
    .find(c => [bg, surface, surface2].every(on => contrast(c, on) >= min)) || ink

  return {
    '--bg': bg,
    '--surface': surface,
    '--surface-2': surface2,
    '--ink': ink,
    '--muted': muted,
    '--eyebrow': muted,
    '--line': mix(bg, ink, 0.15),
    '--accent': accent,
    '--accent-rgb': rgb(accent).join(', '),
    '--accent-hover': readableMix(accent, '#000000', 0.1, accentInk, MIN_CONTRAST),
    '--accent-ink': accentInk,
    '--accent-tint': readableMix(bg, accent, 0.18, ink, min)
  }
}

// logo bawaan (bentuknya sama dengan logo.svg) dengan warna tema
export function logoSvg(accent) {
  const body = autoInk(accent)
  const lens = body === '#ffffff' ? DARK : '#ffffff'
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128" width="128" height="128" role="img" aria-label="Photobooth">
  <!-- logo buatan sendiri: kamera dengan lensa, di atas ubin merah muda -->
  <rect width="128" height="128" rx="30" fill="${accent}"/>
  <rect x="42" y="24" width="36" height="22" rx="9" fill="${body}"/>
  <rect x="16" y="36" width="96" height="70" rx="18" fill="${body}"/>
  <circle cx="64" cy="71" r="26" fill="${lens}"/>
  <circle cx="64" cy="71" r="19" fill="${body}"/>
  <circle cx="64" cy="71" r="10" fill="${accent}"/>
  <circle cx="58" cy="65" r="3.5" fill="${lens}"/>
  <circle cx="97" cy="52" r="4.5" fill="${accent}"/>
</svg>
`
}

// logo unggahan operator didahulukan; kalau ada tapi belum termuat → null, jangan tampilkan logo lain dulu
export function themeLogo(theme, uploaded) {
  if (uploaded) return uploaded
  if (theme.logoId || theme.logo) return null
  return logoUrl(theme.colors.accent)
}

const logoUrl = accent => 'data:image/svg+xml,' + encodeURIComponent(logoSvg(accent))

// ikon tab memakai kamera bawaan: logo unggahan sering terlalu lebar untuk ukuran sekecil itu
function setTabIcon(root, accent) {
  if (root !== globalThis.document?.documentElement) return // pratinjau di admin
  const link = document.querySelector('link[rel="icon"]')
  if (link) link.href = accent ? logoUrl(accent) : new URL('./logo.svg', import.meta.url).href
}

const NAMES = Object.keys(themeVars({ accent: '#000000', bg: '#ffffff' }))

// theme null = tampilan standar
export function applyTheme(theme, root = document.documentElement) {
  if (!theme) {
    NAMES.forEach(name => root.style.removeProperty(name))
    root.style.colorScheme = ''
    delete root.dataset.theme
    setTabIcon(root)
    return
  }
  const vars = themeVars(theme.colors)
  NAMES.forEach(name => root.style.setProperty(name, vars[name]))
  root.style.colorScheme = autoInk(vars['--bg']) === DARK ? 'light' : 'dark'
  root.dataset.theme = 'custom'
  setTabIcon(root, theme.colors.accent)
}
