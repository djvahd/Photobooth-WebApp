// Tes stiker dan coretan (kiosk/js/decor.js): posisi relatif, jadi layar dan cetak harus sama.
import { STICKERS, STICKER_SIZE, drawDecor, stickerAt, resizeSticker } from '../kiosk/js/decor.js'
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

// canvas tiruan: mencatat panggilan beserta angkanya
function record(items, width) {
  const calls = []
  const ctx = new Proxy({}, {
    get: (t, key) => key in t ? t[key] : (...args) => calls.push([key, ...args]),
    set: (t, key, value) => { t[key] = value; calls.push(['=' + String(key), value]); return true }
  })
  drawDecor(ctx, items, width)
  return calls
}
const sticker = extra => Object.assign({ type: 'sticker', id: 'hati', x: 0.5, y: 0.25, size: 0.2, turn: 0 }, extra)

check('semua stiker bisa digambar', STICKERS.every(s => record([sticker({ id: s.id })], 100).length > 5))
const at = width => record([sticker()], width).filter(c => c[0] === 'translate' || c[0] === 'scale').slice(0, 2).flat()
check('stiker ikut ukuran hasil', at(100).join() === 'translate,50,25,scale,20,20' && at(1000).join() === 'translate,500,250,scale,200,200')
const pen = { type: 'stroke', color: '#fff', width: 0.01, points: [0.1, 0.1, 0.2, 0.2, 0.3, 0.1] }
const numbers = width => record([pen], width).flatMap(c => c.slice(1)).filter(n => typeof n === 'number').map(n => +(n / width).toFixed(6)).join()
check('coretan ikut ukuran hasil', numbers(100) === numbers(1000))
check('satu ketukan pena = satu titik', record([{ ...pen, points: [0.1, 0.1] }], 100).some(c => c[0] === 'lineTo'))
check('stiker dari versi lebih baru dilewati', !record([sticker({ id: 'entah' })], 100).some(c => c[0] === 'translate'))
check('keadaan canvas selalu dikembalikan', (c => c.filter(x => x[0] === 'save').length === c.filter(x => x[0] === 'restore').length)(record([sticker(), pen, sticker({ id: 'topi' })], 100)))

const items = [sticker(), pen, sticker({ x: 0.55 }), sticker({ x: 0.9, y: 0.9 })]
check('ketukan memilih stiker teratas, bukan coretan', stickerAt(items, 0.52, 0.25) === 2 && stickerAt(items, 0.41, 0.25) === 0 && stickerAt(items, 0.1, 0.1) === -1)
const s = sticker()
for (let i = 0; i < 50; i++) resizeSticker(s, 1.2)
const big = s.size
for (let i = 0; i < 50; i++) resizeSticker(s, 1 / 1.2)
check('ukuran stiker dibatasi', big === STICKER_SIZE.max && s.size === STICKER_SIZE.min)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (decor)`)
process.exit(fails.length ? 1 : 0)
