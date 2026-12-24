// Round 87: apakah membuat data pengenal mengganggu layar kiosk, dan seberapa cepat berhenti saat disentuh.
// npm run dev, lalu: node percobaan/ar-cetak/ukur-kiosk.mjs <foto.jpg> [perlambatan CPU]
import { readFileSync } from 'node:fs'
import { buka } from '../chrome.mjs'

const [foto, lambat = '1'] = process.argv.slice(2)
const src = `data:image/jpeg;base64,${readFileSync(foto).toString('base64')}`
const baris = []
for (const cara of ['tanpa', 'halaman', 'worker', 'dibatalkan']) {
  const hal = await buka('http://localhost:4173/percobaan/ar-cetak/index.html')
  try {
    for (let i = 0; i < 100 && !await hal.js(`document.readyState === 'complete' && location.host !== ''`); i++) await new Promise(r => setTimeout(r, 50))
    await hal.cdp('Emulation.setCPUThrottlingRate', { rate: Number(lambat) })
    baris.push(await hal.js(`(async () => {
      const ar = await import('./ar.js')
      const img = new Image(); img.src = ${JSON.stringify(src)}; await img.decode()
      const jeda = []; let akhir = performance.now(); let jalan = true
      const tick = t => { jeda.push(t - akhir); akhir = t; if (jalan) requestAnimationFrame(tick) }
      await new Promise(r => requestAnimationFrame(t => { akhir = t; requestAnimationFrame(tick); r() }))
      const mulai = performance.now()
      let hasil = {}
      const cara = '${cara}'
      if (cara === 'tanpa') await new Promise(r => setTimeout(r, 3000))
      if (cara === 'halaman') hasil = await ar.olahFoto(img)
      if (cara === 'worker') hasil = await ar.olahDiWorker(img).selesai
      if (cara === 'dibatalkan') {
        const kerja = ar.olahDiWorker(img)
        await new Promise(r => setTimeout(r, 1500))
        jeda.length = 0
        const t0 = performance.now(); kerja.batal()
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))
        hasil.batalMs = Math.round(performance.now() - t0)
        await new Promise(r => setTimeout(r, 2000)) // jeda setelah dibatalkan
      }
      jalan = false
      const u = jeda.slice().sort((a, b) => a - b)
      return { cara, detik: ((performance.now() - mulai) / 1000).toFixed(1), kb: hasil.buffer ? Math.round(hasil.buffer.byteLength / 1024) : '-', titik: hasil.titik ? hasil.titik.join('/') : '-',
        gambarPerDetik: Math.round(jeda.length / jeda.reduce((a, b) => a + b, 0) * 1000), jedaMaks: Math.round(u.at(-1)), jedaDiAtas100: jeda.filter(x => x > 100).length, batalMs: hasil.batalMs ?? '-' }
    })()`))
  } finally { await hal.tutup() }
}
console.log('CPU 1/' + lambat)
console.table(baris)
