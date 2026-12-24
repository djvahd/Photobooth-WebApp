// Round 87: seberapa sering video menempel di tempat salah saat ada pantulan, dan apakah pemeriksaan kemiripan menahannya.
// npm run dev dan adegan.py dulu, lalu: node percobaan/ar-cetak/ukur-pantulan.mjs <folder adegan> <strip|satu> [jumlah]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buka } from '../chrome.mjs'

const [folder, nama, jumlah = '14'] = process.argv.slice(2)
const meta = JSON.parse(readFileSync(join(folder, 'meta.json')))[nama]
const url = f => `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(join(folder, f)).toString('base64')}`
const adegan = ['biasa', 'miring 40'].map(l => meta.find(m => m.label === l))
const hal = await buka('http://localhost:4173/percobaan/ar-cetak/index.html')
try {
  for (let i = 0; i < 100 && !await hal.js(`document.readyState === 'complete' && location.host !== ''`); i++) await new Promise(r => setTimeout(r, 50))
  const baris = await hal.js(`(async () => {
    const ar = await import('./ar.js')
    const muat = async src => { const i = new Image(); i.src = src; await i.decode(); return i }
    const foto = await muat(${JSON.stringify(url(`${nama}.jpg`))})
    const { buffer } = await ar.olahDiWorker(foto).selesai
    const mirip = ar.pembanding(foto)
    const c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
    const g = c.getContext('2d', { willReadFrequently: true })
    const kosong = () => { g.fillStyle = '#777'; g.fillRect(0, 0, 1280, 720) }
    kosong()
    let titik = null
    await ar.lacak(c, buffer, t => { titik = t })
    let benih = 7
    const acak = () => { benih = benih * 16807 % 2147483647; return benih / 2147483647 }
    const adegan = []
    for (const m of ${JSON.stringify(adegan.map(m => ({ label: m.label, sudut: m.sudut, src: url(m.file) })))}) adegan.push({ ...m, img: await muat(m.src) })
    const baris = []
    for (let n = 0; n < ${Number(jumlah)}; n++) {
      const { img, sudut, label } = adegan[n % adegan.length]
      const luas = Math.abs(sudut.reduce((s, [x, y], i) => { const [a, b] = sudut[(i + 1) % 4]; return s + x * b - a * y }, 0) / 2)
      const bagian = 0.2 + acak() * 0.25
      const r = Math.sqrt(luas * bagian / Math.PI)
      const [u, v] = [acak(), acak()]
      const di = k => (sudut[0][k] * (1 - u) + sudut[1][k] * u) * (1 - v) + (sudut[3][k] * (1 - u) + sudut[2][k] * u) * v
      const kilau = g.createRadialGradient(di(0), di(1), r * 0.6, di(0), di(1), r * 1.3)
      kilau.addColorStop(0, '#fff'); kilau.addColorStop(1, 'rgba(255,255,255,0)')
      // letak yang sengaja salah: digeser satu kotak foto, digeser sedikit, mengecil
      g.drawImage(img, 0, 0); g.fillStyle = kilau; g.fillRect(0, 0, 1280, 720)
      const benar = (x, y) => [0, 1].map(k => (sudut[0][k] * (1 - x) + sudut[1][k] * x) * (1 - y) + (sudut[3][k] * (1 - x) + sudut[2][k] * x) * y)
      const palsu = [[0, 0.2238, 1], [0, -0.2238, 1], [0.15, 0, 1], [0, 0.08, 1], [0.15, 0.15, 0.7]]
        .map(([dx, dy, s]) => Math.round(mirip(c, (x, y) => benar(x * s + dx, y * s + dy)) * 100) / 100)
      const contoh = []
      const t0 = performance.now()
      while (performance.now() - t0 < 1200) {
        g.drawImage(img, 0, 0); g.fillStyle = kilau; g.fillRect(0, 0, 1280, 720)
        await new Promise(r => setTimeout(r, 40))
        if (!titik) continue
        const s = [[0, 0], [1, 0], [1, 1], [0, 1]].map(p => titik(...p))
        contoh.push([Math.max(...s.map((q, i) => Math.hypot(q[0] - sudut[i][0], q[1] - sudut[i][1]))), mirip(c, titik)])
      }
      const tengah = k => contoh.length ? contoh.map(x => x[k]).sort((a, b) => a - b)[contoh.length >> 1] : null
      baris.push({ adegan: label, pantulan: Math.round(bagian * 100) + '%', melesetPx: tengah(0) === null ? null : Math.round(tengah(0)), mirip: tengah(1) === null ? null : Math.round(tengah(1) * 100) / 100, palsu, contoh: contoh.map(([p, m]) => [Math.round(p), Math.round(m * 100) / 100]) })
      for (let i = 0; titik && i < 60; i++) { kosong(); await new Promise(r => setTimeout(r, 40)) }
    }
    return baris
  })()`)
  const semua = baris.flatMap(b => b.contoh)
  console.log(nama)
  console.table(baris.map(({ contoh, palsu, ...b }) => ({ ...b, digeser: palsu.join(' ') })))
  for (const batas of [0.35, 0.4, 0.45, 0.5]) {
    const [baik, salah] = [semua.filter(([p]) => p <= 25), semua.filter(([p]) => p > 40)]
    console.log(`batas ${batas}: letak benar yang ditampilkan ${baik.filter(([, m]) => m >= batas).length}/${baik.length}, letak salah yang lolos ${salah.filter(([, m]) => m >= batas).length}/${salah.length}, letak buatan yang lolos ${baris.flatMap(b => b.palsu).filter(m => m >= batas).length}/${baris.length * 5}`)
  }
} finally {
  await hal.tutup()
}
