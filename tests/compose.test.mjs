// Tes penyusunan hasil akhir (kiosk/js/compose.js): filter atau hiasan yang gagal tidak boleh menghilangkan foto.
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

let broken = () => false // (nama fungsi canvas, canvas) → true = gagal, mis. memori habis
let calls = []
function fakeCanvas() {
  const canvas = { width: 0, height: 0, toDataURL: () => (broken('toDataURL', canvas) ? 'data:,' : 'data:hasil') } // browser memberi 'data:,' tanpa error
  const ctx = new Proxy({ canvas }, {
    get: (t, key) => key in t ? t[key] : (...args) => {
      if (broken(key, canvas)) throw new Error(`${String(key)} gagal`)
      calls.push(key)
      if (key === 'getImageData') return { data: new Uint8ClampedArray(args[2] * args[3] * 4) }
    },
    set: (t, key, value) => { t[key] = value; return true }
  })
  canvas.getContext = () => ctx
  return canvas
}
globalThis.document = { createElement: fakeCanvas }
globalThis.Image = class { set src(v) { this.width = 60; this.height = 40; setTimeout(() => (v === 'rusak' ? this.onerror() : this.onload())) } }
const { composeImage } = await import('../kiosk/js/compose.js')

const template = { config: { width: 100, height: 100, slots: [{ x: 0, y: 0, w: 60, h: 40 }] } }
const decor = [{ type: 'sticker', id: 'hati', x: 0.5, y: 0.5, size: 0.2, turn: 0 }]
async function run(opts, fail = () => false) {
  const problems = []
  calls = []
  broken = fail
  const out = await composeImage(template, ['foto'], null, Object.assign({ onProblem: (err, what) => problems.push(what) }, opts)).catch(err => 'GAGAL: ' + err.message)
  return `${out} ${problems.join()}`.trim()
}

check('foto, filter, dan hiasan', await run({ look: { filter: 'bw' }, decor }) === 'data:hasil')
check('filter gagal → foto tetap jadi', await run({ look: { filter: 'bw' } }, key => key === 'getImageData') === 'data:hasil Filter')
const noMemory = await run({ decor }, key => key === 'getImageData')
check('memori habis saat menghias → foto tetap jadi', noMemory.startsWith('data:hasil'), noMemory)
const badSticker = await run({ decor }, key => key === 'rotate')
check('stiker gagal digambar → foto bersih tanpa hiasan setengah jadi', badSticker === 'data:hasil Hiasan' && calls.includes('putImageData'), badSticker)
check('hiasan gagal → keadaan canvas dipulihkan', calls.filter(c => c === 'save').length === calls.filter(c => c === 'restore').length)

const blank = await run({}, key => key === 'toDataURL')
check('kanvas gagal menjadi gambar → dilaporkan, bukan hasil kosong', blank.startsWith('GAGAL'), blank)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (compose)`)
process.exit(fails.length ? 1 : 0)
