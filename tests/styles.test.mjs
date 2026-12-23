// Tes gaya siap pakai (kiosk/js/styles.js) dan pilihan frame per tema (kiosk/js/templates.js).
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const { STYLES, styleTemplate } = await import('../kiosk/js/styles.js')
const { isFilter } = await import('../kiosk/js/looks.js')
const { themeTemplates } = await import('../kiosk/js/templates.js')
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

const event = { name: 'Wisuda', tagline: '', date: '2026-12-23T03:00:00.000Z', accent: '#1d4ed8' }
for (const s of STYLES) {
  const { config, filter, id } = styleTemplate(s.id, event)
  const inside = config.slots.every(b => b.x >= 0 && b.y >= 0 && b.x + b.w <= config.width && b.y + b.h <= config.height)
  const apart = config.slots.every((a, i) => config.slots.every((b, j) => i >= j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y))
  // syarat createSession di backend: id huruf/angka/strip, paling banyak 10 foto
  check(`${s.name}: kotak foto di dalam kertas, tidak tumpang tindih, diterima backend`, inside && apart && isFilter(filter) && /^[A-Za-z0-9-]{1,64}$/.test(id) && config.slots.length <= 10)
}
check('gaya tidak dikenal diabaikan', styleTemplate('entah', event) === null && styleTemplate('constructor', event) === null)

const frames = [{ id: 'A' }, { id: 'B' }]
const theme = (templateIds, styles) => ({ name: 'Wisuda', tagline: '', colors: { accent: '#1d4ed8' }, templateIds, options: styles && { styles } })
const ids = t => themeTemplates(frames, t).map(x => x.id).join()
check('tanpa tema → semua frame', ids(null) === 'A,B')
check('tema lama tanpa pengaturan gaya → seperti sebelumnya', ids(theme([])) === 'A,B' && ids(theme(['B'])) === 'B')
check('hanya gaya yang dicentang → hanya gaya itu', ids(theme([], ['koran'])) === 'gaya-koran')
check('frame dan gaya → keduanya', ids(theme(['A'], ['struk', 'strip'])) === 'A,gaya-struk,gaya-strip')
check('frame terhapus dan gaya tidak dikenal → kiosk tidak kosong', ids(theme(['X'], ['entah'])) === 'A,B')

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (styles)`)
process.exit(fails.length ? 1 : 0)
