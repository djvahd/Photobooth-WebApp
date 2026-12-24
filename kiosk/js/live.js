// Live photo: merekam video pendek tanpa suara selama hitung mundur.
// Pelengkap saja: semua kegagalan berakhir sebagai null, jadi foto tidak pernah tertahan.
import { cropToAspect } from './camera.js'

const MP4 = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4']
const WIDTH = 540 // di lebar 720 perekam sempat kehilangan gambar
const FPS = 30
const BITRATE = 2_000_000
const STOP_TIMEOUT_MS = 2000

export const mp4Type = () => (globalThis.MediaRecorder ? MP4.find(t => MediaRecorder.isTypeSupported(t)) || null : null)

// → { stop(): Promise<Blob|null>, cancel() }, atau null kalau tidak bisa merekam. Potongan gambarnya sama dengan foto.
export function recordLive(video, { aspect, width = WIDTH }) {
  let drawing = true
  let stream = null
  const release = () => {
    drawing = false
    if (stream) stream.getTracks().forEach(t => t.stop())
  }
  try {
    const crop = cropToAspect(video.videoWidth, video.videoHeight, aspect)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = Math.round(width / aspect / 2) * 2 // H.264 butuh ukuran genap
    const g = canvas.getContext('2d', { alpha: false })
    const draw = () => {
      if (!drawing) return
      g.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height)
      video.requestVideoFrameCallback(draw)
    }
    draw()
    stream = canvas.captureStream(FPS)

    const recorder = new MediaRecorder(stream, { mimeType: mp4Type(), videoBitsPerSecond: BITRATE })
    const chunks = []
    let failed = false
    recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
    recorder.onerror = () => { failed = true }
    recorder.start()

    return {
      stop: () => new Promise(resolve => {
        const finish = () => {
          clearTimeout(timer)
          release()
          resolve(failed || !chunks.length ? null : new Blob(chunks, { type: 'video/mp4' }))
        }
        const timer = setTimeout(() => { failed = true; finish() }, STOP_TIMEOUT_MS)
        recorder.onstop = finish
        try {
          if (recorder.state === 'inactive') finish() // berhenti sendiri, mis. karena error
          else recorder.stop()
        } catch (err) {
          failed = true
          finish()
        }
      }),
      cancel() {
        release()
        try {
          if (recorder.state !== 'inactive') recorder.stop()
        } catch (err) { /* sudah berhenti */ }
      }
    }
  } catch (err) {
    console.warn('Live photo tidak direkam:', err)
    release()
    return null
  }
}
