// Mengukur pengenalan foto cetak di Chrome headless, dengan sudut foto yang sudah diketahui.
// Jalankan npm run dev dan adegan.py dulu, lalu: node percobaan/ar-cetak/ukur.mjs <folder adegan> <strip|satu> [perlambatan CPU] [sisi terpendek px]
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { buka } from '../chrome.mjs'

const [folder, nama, lambat = '1', sisi = '400'] = process.argv.slice(2)
const meta = JSON.parse(readFileSync(join(folder, 'meta.json')))[nama]
const url = f => `data:image/${f.endsWith('png') ? 'png' : 'jpeg'};base64,${readFileSync(join(folder, f)).toString('base64')}`
const hal = await buka('http://localhost:4173/percobaan/ar-cetak/index.html')
try {
  await new Promise(r => setTimeout(r, 1000))
  await hal.cdp('Emulation.setCPUThrottlingRate', { rate: Number(lambat) })
  console.log(nama, 'CPU 1/' + lambat, await hal.js(`(async () => {
    window.ar = await import('./ar.js')
    window.muat = async src => { const i = new Image(); i.src = src; await i.decode(); return i }
    const gl = document.createElement('canvas').getContext('webgl')
    const e = gl.getExtension('WEBGL_debug_renderer_info')
    window.data = await ar.olahFoto(await muat(${JSON.stringify(url(`${nama}.jpg`))}), ${Number(sisi)})
    return JSON.stringify({ gpu: e && gl.getParameter(e.UNMASKED_RENDERER_WEBGL), olahMs: Math.round(data.ms), kb: Math.round(data.buffer.byteLength / 1024), ukuran: data.ukuran, titik: data.titik })
  })()`))
  await hal.js(`(async () => {
    window.c = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
    window.g = c.getContext('2d', { willReadFrequently: true })
    g.fillStyle = '#777'; g.fillRect(0, 0, 1280, 720)
    window.titik = null; window.proses = 0
    const f = t => { titik = t; if (t && window.muncul === null) muncul = performance.now() }
    f.selesai = () => { proses++ }
    const t0 = performance.now()
    await ar.lacak(c, data.buffer, f)
    window.siapMs = performance.now() - t0
  })()`)
  console.log('pelacak siap', Math.round(await hal.js('siapMs')), 'ms')
  const baris = []
  for (const m of meta) {
    baris.push(await hal.js(`(async () => {
      const img = await muat(${JSON.stringify(url(m.file))})
      // empat gambar ber-noise disiapkan dulu, supaya hitungannya tidak ikut terukur
      const bingkai = [0, 1, 2, 3].map(() => {
        const b = Object.assign(document.createElement('canvas'), { width: 1280, height: 720 })
        const bg = b.getContext('2d', { willReadFrequently: true })
        bg.drawImage(img, 0, 0)
        const d = bg.getImageData(0, 0, 1280, 720)
        for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() + Math.random() - 1) * ${m.noise * 2}; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n }
        bg.putImageData(d, 0, 0)
        return b
      })
      let ke = 0
      window.muncul = null
      const t0 = performance.now(); const p0 = proses
      const galat = []; let tampil = 0, total = 0
      while (performance.now() - t0 < 1300) {
        g.drawImage(bingkai[ke++ % 4], 0, 0)
        await new Promise(r => setTimeout(r, 30))
        if (muncul === null) continue
        total++
        if (!titik) continue
        tampil++
        const benar = ${JSON.stringify(m.sudut)}
        const s = [[0, 0], [1, 0], [1, 1], [0, 1]].map(p => titik(...p))
        galat.push(Math.max(...s.map((q, i) => Math.hypot(q[0] - benar[i][0], q[1] - benar[i][1]))))
      }
      const fps = (proses - p0) / (performance.now() - t0) * 1000
      const u = galat.sort((a, b) => a - b)
      // layar kosong sampai pelacak melepas foto ini
      while (titik) { g.fillStyle = '#777'; g.fillRect(0, 0, 1280, 720); await new Promise(r => setTimeout(r, 50)) }
      return { kondisi: ${JSON.stringify(m.label)}, dikenaliMs: muncul && Math.round(muncul - t0), tampil: total ? Math.round(tampil / total * 100) + '%' : '-', fps: Math.round(fps), galatPx: u.length ? Math.round(u[u.length >> 1] * 10) / 10 : null, galatMaks: u.length ? Math.round(u.at(-1) * 10) / 10 : null }
    })()`))
  }
  console.table(baris)
} finally {
  await hal.tutup()
}
