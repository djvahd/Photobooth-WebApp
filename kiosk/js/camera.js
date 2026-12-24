// Kamera: pilihan operator, tampilan live & pengambilan foto.
// Foto TIDAK di-mirror (tidak dibalik kiri-kanan). Hanya pratinjaunya yang seperti cermin (kiosk.css, look-bar.js).
import { canvasToUrl } from './compose.js'

const CHOICE_KEY = 'pb.kiosk.camera' // { deviceId, label }, per perangkat
const SIZE = { width: { ideal: 1920 }, height: { ideal: 1080 } }

let stream = null
let request = 0          // naik setiap start/stop; stream dari permintaan lama langsung dimatikan
let lostHandler = () => {}

/* =========================
   PILIHAN KAMERA
========================= */

export function getCameraChoice() {
  try {
    return JSON.parse(localStorage.getItem(CHOICE_KEY)) || null
  } catch (err) {
    return null
  }
}

// null = otomatis (kamera depan / kamera bawaan browser)
export function setCameraChoice(camera) {
  if (camera) localStorage.setItem(CHOICE_KEY, JSON.stringify({ deviceId: camera.deviceId, label: camera.label }))
  else localStorage.removeItem(CHOICE_KEY)
}

// Nama dan ID kosong sampai browser diberi izin kamera.
export async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter(d => d.kind === 'videoinput' && d.deviceId)
    .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Kamera ${i + 1}` }))
}

// ID bisa berubah (mis. data browser dihapus sebagian), jadi nama dipakai sebagai cadangan
function findChoice(cameras, choice) {
  return cameras.find(c => c.deviceId === choice.deviceId) || cameras.find(c => c.label === choice.label) || null
}

// nama kamera pilihan yang sedang tidak terpasang, atau null
export async function missingCamera() {
  const choice = getCameraChoice()
  if (!choice) return null
  try {
    const videos = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput')
    if (videos.some(d => !d.deviceId)) return null // belum diberi izin: tidak bisa dipastikan
    return findChoice(await listCameras(), choice) ? null : choice.label
  } catch (err) {
    return null
  }
}

/* =========================
   NYALA / MATI
========================= */

const open = video => navigator.mediaDevices.getUserMedia({ video: Object.assign({}, SIZE, video), audio: false })
const denied = err => !!err && err.name === 'NotAllowedError'

async function openBest(choice) {
  let firstError = null

  if (choice) {
    const found = findChoice(await listCameras().catch(() => []), choice)
    try {
      return await open({ deviceId: { exact: (found || choice).deviceId } })
    } catch (err) {
      if (denied(err)) throw err
      firstError = err
    }
  }

  try {
    return await open({ facingMode: 'user' })
  } catch (err) {
    if (denied(err)) throw err
    firstError = firstError || err
  }

  // kamera bawaan bermasalah (mis. dipakai aplikasi lain): coba kamera lain satu per satu
  for (const camera of await listCameras().catch(() => [])) {
    try {
      return await open({ deviceId: { exact: camera.deviceId } })
    } catch (err) {
      // lanjut ke kamera berikutnya
    }
  }
  throw firstError
}

// pick (untuk pratinjau di pengaturan): kamera tertentu, atau null = otomatis.
// Tanpa pick: pilihan operator, lalu kamera lain sebagai cadangan.
export async function startCamera(video, pick) {
  if (pick !== undefined) stopCamera(video)
  if (!stream || !stream.active) {
    const mine = ++request
    const opened = pick ? await open({ deviceId: { exact: pick.deviceId } }) : await openBest(pick === null ? null : getCameraChoice())
    if (mine !== request) {
      opened.getTracks().forEach(t => t.stop())
      throw new Error('Permintaan kamera dibatalkan')
    }
    stream = opened
    // kabel dicabut di tengah jalan (stop() dari kode ini tidak memicu "ended")
    opened.getTracks().forEach(t => t.addEventListener('ended', () => { if (stream === opened) lostHandler() }))
  }
  if (video.srcObject !== stream) video.srcObject = stream
  await video.play()
}

export function stopCamera(video) {
  request++
  if (stream) stream.getTracks().forEach(t => t.stop())
  stream = null
  if (video) video.srcObject = null
}

export function currentDeviceId() {
  const track = stream && stream.getTracks()[0]
  return (track && track.getSettings && track.getSettings().deviceId) || null
}

export function onCameraLost(fn) {
  lostHandler = fn
}

export function onCamerasChanged(fn) {
  if (navigator.mediaDevices) navigator.mediaDevices.addEventListener('devicechange', fn)
}

/* =========================
   FOTO
========================= */

// bagian tengah gambar kamera dengan rasio yang diminta: sama dengan object-fit: cover di pratinjau
export function cropToAspect(vw, vh, aspect) {
  const w = Math.min(vw, vh * aspect)
  const h = Math.min(vh, vw / aspect)
  return { x: (vw - w) / 2, y: (vh - h) / 2, w, h }
}

// ambil satu frame dari video → data URL JPEG (sisi terpanjang maks. maxSize px),
// dipotong persis seperti yang terlihat tamu di pratinjau
export function capturePhoto(video, maxSize, quality, aspect) {
  // kabel kamera lepas → video membeku di gambar terakhir; jangan dipotret
  if (!stream || !stream.active) throw new Error('Kamera terputus')
  const vw = video.videoWidth
  const vh = video.videoHeight
  if (!vw || !vh) throw new Error('Kamera belum siap')

  const crop = cropToAspect(vw, vh, aspect || vw / vh)
  const scale = Math.min(1, maxSize / Math.max(crop.w, crop.h))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(crop.w * scale)
  canvas.height = Math.round(crop.h * scale)
  canvas.getContext('2d').drawImage(video, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height)
  return canvasToUrl(canvas, 'image/jpeg', quality)
}

export function cameraErrorMessage(err) {
  if (denied(err)) return 'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser.'
  if (err && (err.name === 'NotFoundError' || err.name === 'OverconstrainedError')) return 'Kamera tidak ditemukan. Periksa kabelnya.'
  if (err && err.name === 'NotReadableError') return 'Kamera sedang dipakai aplikasi lain.'
  if (err && err.message === 'Kamera terputus') return 'Kamera terputus. Periksa kabelnya, lalu coba lagi.'
  if (err && err.message === 'Kanvas tidak menghasilkan gambar') return 'Foto gagal diambil. Coba lagi.'
  return 'Kamera tidak bisa dibuka.'
}
