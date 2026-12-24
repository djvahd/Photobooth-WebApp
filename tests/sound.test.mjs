// Tes suara kiosk (kiosk/js/sound.js) dan pratinjau cermin (kiosk/js/look-bar.js).
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const ls = new Map()
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) }

let started = 0
const node = () => ({ frequency: {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect: n => n, start() { started++ }, stop() {} })
class Audio {
  state = 'suspended'; currentTime = 0; sampleRate = 8000; destination = {}
  async resume() { this.state = 'running' }
  createGain = node; createOscillator = node; createBufferSource = node
  createBuffer = (_, n) => ({ getChannelData: () => new Float32Array(n) })
}
const count = fn => { started = 0; fn(); return started }
const { tick, shutter, unlockSound, setSound, soundOn } = await import('../kiosk/js/sound.js')

check('browser tanpa audio → sunyi, tanpa error', count(() => { unlockSound(); tick(); shutter() }) === 0)
let instance
globalThis.AudioContext = class extends Audio { constructor() { super(); instance = this } }
check('sebelum layar disentuh → sunyi', count(tick) === 0)
unlockSound()
await 0
check('menyala secara bawaan', soundOn() && count(tick) === 1 && count(shutter) === 2)
setSound(false)
check('dimatikan operator → sunyi', !soundOn() && count(tick) + count(shutter) === 0)
setSound(true)
instance.createOscillator = () => { throw new Error('rusak') }
check('audio rusak di tengah sesi tidak menghentikan foto', (() => { try { tick(); return true } catch (err) { return false } })())

/* ---------- cermin ---------- */
const log = []
const canvas = () => {
  const c = { width: 0, height: 0, hidden: false }
  let flipped = false
  const ctx = {
    canvas: c,
    setTransform(a) { flipped = a === -1 },
    drawImage() { log.push(flipped ? 'cermin' : 'biasa') },
    getImageData: (x, y, w, h) => { if (flipped) log.push('filter ikut terbalik'); return { data: new Uint8ClampedArray(w * h * 4) } },
    putImageData() {}
  }
  c.getContext = () => ctx
  return c
}
const element = tag => (tag === 'canvas' ? canvas() : { append() {}, addEventListener() {}, setAttribute() {}, replaceChildren() {}, offsetLeft: 0, offsetWidth: 0, clientWidth: 0 })
globalThis.document = { createElement: element }
let frame
globalThis.requestAnimationFrame = fn => { frame = fn; return 1 }
globalThis.cancelAnimationFrame = () => {}
const { renderFilterBar, startLivePreview } = await import('../kiosk/js/look-bar.js')
const { FILTERS, NO_FILTER } = await import('../kiosk/js/looks.js')
const other = FILTERS.find(f => f.id !== NO_FILTER).id
const drawThumbs = renderFilterBar(element('div'), { options: { filters: [NO_FILTER, other], fisheye: false }, look: { filter: other }, onChange() {} })
drawThumbs({}, 1280, 720)
check('thumbnail di layar review tidak dibalik', log.length === 2 && log.every(l => l === 'biasa'), log.join())
log.length = 0
startLivePreview({ videoWidth: 1280, videoHeight: 720 }, canvas(), () => ({ look: { filter: other }, aspect: 1.5, drawThumbs }))
frame(1000)
check('pratinjau filter seperti cermin, filternya sendiri tidak ikut terbalik', log.length === 3 && log.every(l => l === 'cermin'), log.join())

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos`)
process.exit(fails.length ? 1 : 0)
