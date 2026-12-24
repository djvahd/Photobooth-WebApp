// Memutar satu live photo di halaman unduh dan admin.
// Isinya diambil lewat backend: Drive menolak video yang dipasang langsung di halaman lain (403).
import { api } from './api.js'

const START_TIMEOUT_MS = 15000

const urls = new Map() // token/index → janji alamat blob; dipakai bersama halaman unduh dan Story

function videoUrl(token, index) {
  const key = `${token}/${index}`
  if (!urls.has(key)) {
    const loading = api('getVideo', { token, index }, { timeoutMs: 60000 }).then(({ dataUrl }) => {
      const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(',') + 1)), c => c.charCodeAt(0))
      return URL.createObjectURL(new Blob([bytes], { type: 'video/mp4' }))
    })
    urls.set(key, loading)
    loading.catch(() => urls.delete(key))
  }
  return urls.get(key)
}

// → <video> yang siap dipasang; gagal (dihapus, internet, atau browser tidak bisa memutarnya) = dilempar
export async function loadLiveVideo(token, index) {
  const url = await videoUrl(token, index)

  const video = document.createElement('video')
  Object.assign(video, { muted: true, loop: true, playsInline: true })
  try {
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Video tidak kunjung siap')), START_TIMEOUT_MS)
      video.onloadeddata = resolve
      video.onerror = () => reject(new Error('Video tidak bisa diputar'))
      video.src = url
      video.play().catch(err => {
        if (err.name !== 'NotAllowedError') return // error lain datang lewat onerror
        video.controls = true // mode hemat daya: tamu yang menekan putar
        resolve()
      }).finally(() => clearTimeout(timer))
    })
  } catch (err) {
    urls.delete(`${token}/${index}`) // ketukan berikutnya mengambil ulang
    URL.revokeObjectURL(url)
    throw err
  }
  video.onerror = null
  return video
}
