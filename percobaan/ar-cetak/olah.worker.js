// Percobaan round 87: membuat data pengenal di worker, supaya layar kiosk tetap lancar dan bisa
// dihentikan seketika dengan worker.terminate() begitu tamu menyentuh layar.
import { a as Compiler } from './vendor/controller-mGt1s8dJ.js'

Compiler.prototype.createProcessCanvas = img => new OffscreenCanvas(img.width, img.height) // aslinya butuh document

onmessage = async ({ data: gambar }) => {
  try {
    const compiler = new Compiler()
    const mulai = performance.now()
    const [data] = await compiler.compileImageTargets([gambar], () => {})
    const buffer = compiler.exportData()
    postMessage({ buffer, ms: performance.now() - mulai, titik: data.trackingData.map(t => t.points.length) })
  } catch (err) {
    postMessage({ galat: String(err && err.stack || err) })
  }
}
