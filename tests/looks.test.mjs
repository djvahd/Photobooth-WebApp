// Tes filter foto (kiosk/js/looks.js): pratinjau kecil dan hasil besar harus terlihat sama.
import { FILTERS, NO_FILTER, applyPixels, hasLook, isFilter, lookOptions, stampText } from '../kiosk/js/looks.js'
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

// adegan halus: gradasi warna dengan lingkaran terang di tengah
function scene(w, h) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w
      const v = (y + 0.5) / h
      const light = Math.exp(-((u - 0.5) ** 2 + (v - 0.5) ** 2) * 20) * 120
      d.set([60 + u * 120 + light, 50 + v * 110 + light, 150 - u * 90 + light, 255], (y * w + x) * 4)
    }
  }
  return d
}
const run = (w, h, look) => { const d = scene(w, h); applyPixels(d, w, h, look); return d }
const at = (d, w, h, u, v) => { const i = (Math.floor(v * h) * w + Math.floor(u * w)) * 4; return [d[i], d[i + 1], d[i + 2]] }
const POINTS = [[0.05, 0.05], [0.5, 0.5], [0.3, 0.7], [0.95, 0.5], [0.95, 0.95]]

check('Asli tidak mengubah satu piksel pun', run(60, 40, { filter: NO_FILTER }).every((v, i) => v === scene(60, 40)[i]))
check('nama filter unik dan dikenal', new Set(FILTERS.map(f => f.id)).size === FILTERS.length && FILTERS.every(f => isFilter(f.id)))
check('filter tidak dikenal → foto apa adanya', !hasLook({ filter: 'constructor' }) && !isFilter('entah') && run(6, 4, { filter: 'entah' }).every((v, i) => v === scene(6, 4)[i]))
check('tanpa pilihan → tidak diproses', !hasLook(null) && !hasLook({ filter: NO_FILTER }))

for (const { id, name } of FILTERS.filter(f => f.id !== NO_FILTER)) {
  const small = run(300, 200, { filter: id })
  const large = run(1500, 1000, { filter: id })
  const worst = Math.max(...POINTS.flatMap(([u, v]) => {
    const a = at(small, 300, 200, u, v)
    const b = at(large, 1500, 1000, u, v)
    return a.map((n, c) => Math.abs(n - b[c]))
  }))
  check(`${name}: pratinjau = hasil akhir`, worst <= 5, `selisih terbesar ${worst} dari 255`)
  check(`${name}: benar-benar mengubah foto, tetap tidak transparan`, small.some((v, i) => Math.abs(v - scene(300, 200)[i]) > 8) && small.every((v, i) => i % 4 !== 3 || v === 255))
}

const bw = run(60, 40, { filter: 'bw' })
check('hitam putih: tidak ada warna tersisa', bw.every((v, i) => i % 4 === 3 || v === bw[i - i % 4]))
const [r, , b] = at(run(60, 40, { filter: 'sepia' }), 60, 40, 0.5, 0.5)
check('sepia: condong ke cokelat', r > b + 20)

// fish eye: foto berisi koordinat (merah = x, hijau = y), jadi asal tiap piksel terbaca
for (const [w, h] of [[300, 200], [200, 300]]) {
  const d = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) d.set([x / w * 255, y / h * 255, 255, 255], (y * w + x) * 4)
  applyPixels(d, w, h, { filter: NO_FILTER, fisheye: true })
  // vignette menggelapkan semua kanal sama rata: dinormalkan dengan kanal biru
  const from = (u, v) => { const [x, y, one] = at(d, w, h, u, v); return [x / one, y / one] }
  const near = (p, q) => Math.abs(p[0] - q[0]) < 0.02 && Math.abs(p[1] - q[1]) < 0.02
  const [cx] = from(0.6, 0.5)
  check(`fish eye ${w}x${h}: tengah membesar, sudut tetap di sudut`, near(from(0.5, 0.5), [0.5, 0.5]) && cx > 0.545 && cx < 0.56
    && near(from(0, 0), [0, 0]) && near(from(0.999, 0.999), [1, 1]), cx.toFixed(3))
}
check('fish eye bisa tanpa filter', hasLook({ filter: NO_FILTER, fisheye: true }))
const a = run(300, 200, { filter: 'film', fisheye: true })
const z = run(1500, 1000, { filter: 'film', fisheye: true })
check('fish eye + filter: pratinjau = hasil akhir', POINTS.every(([u, v]) => at(a, 300, 200, u, v).every((n, c) => Math.abs(n - at(z, 1500, 1000, u, v)[c]) <= 5)))

const opt = (filters, own, extra) => { const o = lookOptions(filters && { options: Object.assign({ filters }, extra) }, { filter: own }); return `${o.filters.join()}>${o.filter}` }
check('tanpa tema, atau tema lama → foto asli, tidak ditanya', opt(null) === 'asli>asli' && lookOptions({ name: 'x' }, {}).filters.length === 1 && !lookOptions(null, {}).fisheye)
check('satu filter dicentang → langsung dipakai', opt(['sepia']) === 'sepia>sepia' && opt(['sepia'], 'asli') === 'sepia>sepia')
check('beberapa filter → mulai dari Asli kalau ada', opt(['asli', 'bw']) === 'asli,bw>asli' && opt(['bw', 'film']) === 'bw,film>bw')
check('gaya memakai filternya sendiri', opt([], 'bw') === 'bw>bw' && opt(['sepia'], 'bw') === 'bw>bw' && opt(['asli', 'bw'], 'bw') === 'asli,bw>bw' && opt(['asli', 'film'], 'bw') === 'bw,asli,film>bw')
check('filter dari versi lebih baru diabaikan', opt(['asli', 'masa-depan']) === 'asli>asli')

check('cap tanggal', stampText(new Date(2026, 11, 3)) === "03 12 '26" && stampText('bukan tanggal') === '')

const t = performance.now()
run(932, 621, { filter: 'glow' })
check('satu foto ukuran cetak selesai di bawah 1 detik', performance.now() - t < 1000, `${Math.round(performance.now() - t)} ms`)

console.log(results.join('\n'))
const fails = results.filter(x => x.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (looks)`)
process.exit(fails.length ? 1 : 0)
