// Tes Story Instagram (download/story.js) dan pengambilan isi foto (shared/photo-data.js).
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const { storyLayout } = await import('../download/story.js')
const { photoBlob } = await import('../shared/photo-data.js')

const bad = []
for (let count = 1; count <= 8; count++) {
  for (const aspect of [1.5, 4 / 3, 1, 0.75, 9 / 16]) {
    const { card, cells } = storyLayout(count, aspect)
    const inside = c => c.x >= card.x && c.y >= card.y && c.x + c.w <= card.x + card.w + 0.01 && c.y + c.h <= card.y + card.h + 0.01
    const apart = (a, b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y
    const ok = cells.length === count && cells.every(inside) && cells.every((a, i) => cells.slice(i + 1).every(b => apart(a, b)))
      && cells.every(c => Math.abs(c.w / c.h - aspect) < 0.001 && c.w > 100)
      && card.x >= 0 && card.x + card.w <= 1080 && card.y >= 250 && card.y + card.h <= 1920 - 340
    if (!ok) bad.push(`${count} foto rasio ${aspect.toFixed(2)}`)
  }
}
check('1-8 foto: tidak bertumpuk, rasio tetap, di luar bagian yang ditutup Instagram', !bad.length, bad.join(', '))
const three = storyLayout(3, 1.5).cells
check('baris yang tidak penuh ditaruh di tengah', Math.abs(three.at(-1).x + three.at(-1).w / 2 - 540) < 0.01)

const calls = []
let drive
globalThis.fetch = async (url, options) => {
  calls.push(options && options.body ? JSON.parse(options.body) : String(url))
  if (String(url).startsWith('https://lh3.')) return drive()
  return new Response(JSON.stringify({ ok: true, data: { dataUrl: 'data:image/png;base64,' + btoa('isi') } }))
}
const file = { id: 'abc' }
drive = () => new Response('foto', { headers: { 'content-type': 'image/jpeg' } })
check('foto dibaca langsung dari Drive', (await photoBlob('t', file, 1)).type === 'image/jpeg' && calls.length === 1)
for (const [name, answer] of [
  ['halaman login', () => new Response('<html>', { headers: { 'content-type': 'text/html' } })],
  ['ditolak', () => new Response('', { status: 403, headers: { 'content-type': 'image/jpeg' } })],
  ['jaringan', () => { throw new TypeError('gagal') }]
]) {
  drive = answer
  calls.length = 0
  const blob = await photoBlob('t', file, 1)
  check(`Drive gagal (${name}) → lewat backend`, blob.type === 'image/png' && await blob.text() === 'isi' && calls[1].action === 'getPhoto' && calls[1].token === 't' && calls[1].index === 1)
}

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (story)`)
process.exit(fails.length ? 1 : 0)
