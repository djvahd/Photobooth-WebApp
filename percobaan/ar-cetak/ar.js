// Percobaan round 78: mengenali foto cetak lewat kamera, lalu menaruh video di atasnya.
// MindAR 1.2.5 (MIT) tidak disimpan di repo. Mengambilnya: npm pack mind-ar@1.2.5, lalu salin
// mindar-image.prod.js, controller-mGt1s8dJ.js, dan ui-fBadYuor.js dari package/dist ke folder vendor/.
import { Compiler, Controller } from './vendor/mindar-image.prod.js'

// foto → data pengenal. Foto dikecilkan dulu: sisi terpendek `sisi` px
export async function olahFoto(img, sisi = 400) {
  const skala = Math.min(1, sisi / Math.min(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * skala)
  canvas.height = Math.round(img.naturalHeight * skala)
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height)
  const compiler = new Compiler()
  const mulai = performance.now()
  const [data] = await compiler.compileImageTargets([canvas], () => {})
  return {
    buffer: compiler.exportData(), ms: performance.now() - mulai, ukuran: [canvas.width, canvas.height],
    titik: data.trackingData.map(t => t.points.length)
  }
}

// input: <video> atau <canvas> dengan width/height terisi. onSudut(null | (x, y) → [px, px]) dengan x, y 0..1 dari kiri atas foto
export async function lacak(input, buffer, onSudut) {
  const [w, h] = [input.width, input.height]
  const c = new Controller({
    inputWidth: w, inputHeight: h, maxTrack: 1,
    onUpdate: e => {
      if (e.type === 'processDone') return onSudut.selesai && onSudut.selesai()
      if (!e.worldMatrix) return onSudut(null)
      const m = e.worldMatrix
      const p = c.getProjectionMatrix()
      onSudut((x, y) => {
        const v = [x * mw, (1 - y) * mh, 0, 1]
        const kali = (a, b) => [0, 1, 2, 3].map(i => a[i] * b[0] + a[i + 4] * b[1] + a[i + 8] * b[2] + a[i + 12] * b[3])
        const q = kali(p, kali(m, v))
        return [(q[0] / q[3] + 1) / 2 * w, (1 - q[1] / q[3]) / 2 * h]
      })
    }
  })
  const { dimensions: [[mw, mh]] } = await c.addImageTargetsFromBuffer(buffer)
  await c.dummyRun(input) // menyiapkan GPU; paling lama di awal
  c.processVideo(input)
  return c
}

// matrix3d yang memindahkan kotak w×h ke empat titik (kiri atas, kanan atas, kanan bawah, kiri bawah)
export function matriksCss(w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) {
  const [dx1, dx2, sx] = [x1 - x2, x3 - x2, x0 - x1 + x2 - x3]
  const [dy1, dy2, sy] = [y1 - y2, y3 - y2, y0 - y1 + y2 - y3]
  const d = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / d
  const k = (dx1 * sy - sx * dy1) / d
  return `matrix3d(${[
    (x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w,
    (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h,
    0, 0, 1, 0, x0, y0, 0, 1
  ].join()})`
}
