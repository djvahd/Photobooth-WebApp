// Tes warna tema (shared/theme.js): semua pasangan teks dan latar harus terbaca.
import { readFileSync } from 'node:fs'
import { autoInk, contrast, logoSvg, themeLogo, themeVars, MIN_CONTRAST } from '../shared/theme.js'
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

check('kontras hitam-putih 21:1', Math.round(contrast('#000000', '#ffffff')) === 21)
check('teks otomatis: gelap di latar terang, terang di latar gelap', autoInk('#ffffff') === '#1a1a1a' && autoInk('#0f172a') === '#ffffff')

const steps = ['00', '33', '66', '77', '80', '99', 'cc', 'ff']
const colors = steps.flatMap(r => steps.flatMap(g => steps.map(b => `#${r}${g}${b}`)))
const accents = ['#f5b800', '#1d4ed8', '#e11d48', '#777777', '#ffffff', '#000000']
const PAIRS = [
  ['--ink', '--bg'], ['--ink', '--surface'], ['--ink', '--surface-2'], ['--ink', '--accent-tint'],
  ['--muted', '--bg'], ['--muted', '--surface'], ['--muted', '--surface-2'], ['--accent-ink', '--accent'], ['--accent-ink', '--accent-hover']
]
const bad = []
for (const bg of colors) {
  for (const accent of accents) {
    const v = themeVars({ accent, bg, ink: '' })
    for (const [a, b] of PAIRS) if (contrast(v[a], v[b]) < MIN_CONTRAST) bad.push(`${bg} ${accent} ${a}/${b} ${contrast(v[a], v[b]).toFixed(2)}`)
  }
}
check(`teks otomatis selalu minimal ${MIN_CONTRAST}:1 (${colors.length * accents.length} kombinasi)`, !bad.length, bad.slice(0, 3).join(' | '))
const manual = themeVars({ accent: '#f5b800', bg: '#ffffff', ink: '#dddddd' })
check('warna teks manual dihormati walau kurang kontras', manual['--ink'] === '#dddddd' && manual['--accent-ink'] === '#1a1a1a')
check('warna status tidak ikut tema', !Object.keys(manual).some(k => /success|warning|danger|warn/.test(k)))

const file = readFileSync(new URL('../shared/logo.svg', import.meta.url), 'utf8').replace(/\r\n/g, '\n')
check('logo bertema sebentuk dengan logo.svg', logoSvg('#ff78ae') === file)
const t = { colors: { accent: '#7f1d2d' } }
check('tema tanpa logo → logo bawaan ikut warna tema', decodeURIComponent(themeLogo(t)).includes('#7f1d2d'))
check('logo unggahan didahulukan', themeLogo({ ...t, logoId: 'x' }, 'data:unggahan') === 'data:unggahan' && themeLogo({ ...t, logoId: 'x' }) === null)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (theme)`)
process.exit(fails.length ? 1 : 0)
