// Percobaan round 77: merekam video pendek tanpa suara dari kamera kiosk selama hitung mundur.
// Semua kegagalan berakhir sebagai null, jadi pemanggil tidak pernah tertahan.
import { cropToAspect } from '../../kiosk/js/camera.js'

const MP4 = ['video/mp4;codecs=avc1.42E01F', 'video/mp4;codecs=avc1', 'video/mp4']

export const jenisMp4 = () => (window.MediaRecorder ? MP4.find(t => MediaRecorder.isTypeSupported(t)) || null : null)

// width: lebar video (null = aliran kamera apa adanya, tanpa dipotong). → { stop(): Promise<Blob|null> }
export function rekam(video, { aspect, width, fps = 30, bps = 2_000_000 }) {
  try {
    const mimeType = jenisMp4()
    if (!mimeType) return { stop: async () => null }
    let berjalan = true
    let stream = video.srcObject

    if (width) {
      const crop = cropToAspect(video.videoWidth, video.videoHeight, aspect)
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = Math.round(width / aspect / 2) * 2 // H.264 butuh ukuran genap
      const g = canvas.getContext('2d', { alpha: false })
      const gambar = () => {
        if (!berjalan) return
        g.drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height)
        video.requestVideoFrameCallback(gambar)
      }
      gambar()
      stream = canvas.captureStream(fps)
    }

    const recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: bps })
    const potongan = []
    let gagal = false
    recorder.ondataavailable = e => { if (e.data.size) potongan.push(e.data) }
    recorder.onerror = () => { gagal = true }
    recorder.start()

    return {
      stop: () => new Promise(resolve => {
        const selesai = () => {
          clearTimeout(batas)
          berjalan = false
          if (width) stream.getTracks().forEach(t => t.stop())
          resolve(gagal || !potongan.length ? null : new Blob(potongan, { type: 'video/mp4' }))
        }
        const batas = setTimeout(() => { gagal = true; selesai() }, 5000)
        recorder.onstop = selesai
        if (recorder.state === 'inactive') selesai()
        else recorder.stop()
      })
    }
  } catch (err) {
    console.warn('Live photo tidak direkam:', err)
    return { stop: async () => null }
  }
}
