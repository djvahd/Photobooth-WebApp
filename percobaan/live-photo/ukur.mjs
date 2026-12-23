// Mengukur rekaman live photo di Chrome headless. Jalankan npm run dev dulu, lalu:
//   node percobaan/live-photo/ukur.mjs <kamera.mjpeg> <folder hasil>
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buka } from '../chrome.mjs'

const [kamera, folder] = process.argv.slice(2)
const hal = await buka('http://localhost:4173/percobaan/live-photo/index.html', ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${kamera}`])
try {
  for (let i = 0; i < 50 && !await hal.js('!!window.siap').catch(() => false); i++) await new Promise(r => setTimeout(r, 100))
  console.log(await hal.js('window.siap'))
  const baris = []
  for (const rate of [1, 6]) {
    await hal.cdp('Emulation.setCPUThrottlingRate', { rate })
    for (const lebar of [-1, 540, 720]) {
      for (let ulang = 0; ulang < 2; ulang++) {
        const r = await hal.js(`jepret(${lebar}).then(async r => ({ ...r.angka, data: ${ulang === 1 && rate === 1} && r.blob ? btoa(Array.from(new Uint8Array(await r.blob.arrayBuffer()), b => String.fromCharCode(b)).join('')) : null }))`)
        if (r.data) writeFileSync(join(folder, `live-${lebar}.mp4`), Buffer.from(r.data, 'base64'))
        delete r.data
        baris.push({ cpu: `1/${rate}`, ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === 'number' ? Math.round(v * 10) / 10 : v])) })
      }
    }
  }
  console.table(baris)
} finally {
  await hal.tutup()
}
