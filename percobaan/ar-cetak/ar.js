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

// sama dengan olahFoto, tapi di worker. → { selesai: Promise, batal() }
export function olahDiWorker(img, sisi = 400) {
  const worker = new Worker(new URL('./olah.worker.js', import.meta.url), { type: 'module' })
  const selesai = (async () => {
    const skala = Math.min(1, sisi / Math.min(img.naturalWidth, img.naturalHeight))
    const gambar = await createImageBitmap(img, { resizeWidth: Math.round(img.naturalWidth * skala), resizeHeight: Math.round(img.naturalHeight * skala), resizeQuality: 'high' })
    const hasil = await new Promise((ok, gagal) => {
      worker.onerror = e => gagal(new Error(e.message || 'Worker gagal dimuat'))
      worker.onmessage = e => (e.data.galat ? gagal(new Error(e.data.galat)) : ok(e.data))
      worker.postMessage(gambar, [gambar])
    })
    worker.terminate()
    return hasil
  })()
  return { selesai, batal: () => worker.terminate() }
}

// Memeriksa letak yang ditemukan pelacak: gambar kamera di letak itu harus mirip fotonya.
// → fungsi (input, titik) yang memberi korelasi -1..1. Bagian yang memutih karena pantulan tidak ikut dihitung.
export function pembanding(img) {
  const N = 24
  const M = Math.round(N * img.naturalHeight / img.naturalWidth)
  const kecil = (sumber, w, h) => {
    const c = new OffscreenCanvas(w, h)
    const g = c.getContext('2d', { willReadFrequently: true })
    g.imageSmoothingQuality = 'high'
    return () => { g.drawImage(sumber, 0, 0, w, h); return g.getImageData(0, 0, w, h).data }
  }
  const abu = (d, i) => (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10
  const foto = kecil(img, N, M)()
  let kamera = null
  return (input, titik) => {
    const [w, h] = [Math.round(input.width / 6), Math.round(input.height / 6)]
    kamera = kamera || kecil(input, w, h)
    const d = kamera()
    const a = []
    const b = []
    for (let y = 0; y < M; y++) {
      for (let x = 0; x < N; x++) {
        const [px, py] = titik((x + 0.5) / N, (y + 0.5) / M).map(n => Math.floor(n / 6))
        if (!(px >= 0 && py >= 0 && px < w && py < h)) continue
        const lihat = abu(d, py * w + px)
        if (lihat > 235) continue
        a.push(abu(foto, y * N + x))
        b.push(lihat)
      }
    }
    if (a.length < N * M * 0.3) return 0
    const rata = l => l.reduce((s, v) => s + v, 0) / l.length
    const [ra, rb] = [rata(a), rata(b)]
    let [ab, aa, bb] = [0, 0, 0]
    a.forEach((v, i) => { ab += (v - ra) * (b[i] - rb); aa += (v - ra) ** 2; bb += (b[i] - rb) ** 2 })
    return aa && bb ? ab / Math.sqrt(aa * bb) : 0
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
