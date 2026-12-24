// Tes thumbnail bergantian di admin (shared/slideshow.js): semua kartu berganti foto bersamaan.
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

const observers = []
globalThis.window = {}
globalThis.IntersectionObserver = class {
  constructor(fn) { this.see = isIntersecting => fn([{ isIntersecting }]); observers.push(this) }
  observe() {}
}
globalThis.document = {
  createElement: () => {
    const classes = new Set()
    const node = { children: [], complete: true, naturalWidth: 400, append(...n) { this.children.push(...n) } }
    node.classList = { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c) }
    return node
  }
}
const timers = new Set()
globalThis.setInterval = fn => { timers.add(fn); return fn }
globalThis.clearInterval = fn => timers.delete(fn)
const tick = () => timers.forEach(fn => fn())

const { slideshow } = await import('../shared/slideshow.js')
const active = box => box.children.map((img, i) => (img.classList.contains('is-active') ? i : '')).join('')

const a = slideshow(['a0', 'a1', 'a2'])
const b = slideshow(['b0', 'b1', 'b2'])
check('hanya foto pertama yang dimuat sebelum terlihat', a.children.length === 1 && timers.size === 0)
observers[0].see(true)
tick()
observers[1].see(true)
check('kartu yang terlihat belakangan langsung menyamakan diri', active(a) === '1' && active(b) === '1', active(a) + active(b))
const seen = []
for (let i = 0; i < 4; i++) { tick(); seen.push(active(a) + active(b)) }
check('satu ketukan untuk semua kartu', timers.size === 1 && seen.join() === '22,00,11,22', seen.join())

b.children[0].naturalWidth = 0 // gagal dimuat
tick()
check('foto yang gagal dimuat dilewati, kartu tidak kosong', active(a) === '0' && active(b) === '2')
tick()
check('setelah itu kembali serempak', active(a) === '1' && active(b) === '1')

observers[0].see(false)
check('kartu di luar layar berhenti, yang lain jalan terus', timers.size === 1 && (tick(), active(a) === '1' && active(b) === '2'))
observers[1].see(false)
check('tidak ada kartu terlihat → ketukan berhenti', timers.size === 0)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (slideshow)`)
process.exit(fails.length ? 1 : 0)
