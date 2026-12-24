// Antrian upload di belakang layar.
//
// Setiap sesi disimpan dulu di IndexedDB (outbox), lalu di-upload langkah demi
// langkah: createSession → foto 1..n → final. Progres dicatat per langkah, jadi
// kalau internet putus / halaman di-refresh, upload melanjutkan dari langkah
// terakhir. Data sesi dihapus dari perangkat setelah semuanya terkirim.
//
// Live photo dikirim paling akhir, di jalur sendiri (runVideos), setelah server menyatakan sesinya
// lengkap (photosDone). Apa pun yang terjadi di jalur itu tidak menahan foto sesi mana pun.
import { outbox } from './db.js'
import { kioskApi, getDevice } from './device.js'

const RETRY_SECONDS = [5, 15, 30, 60, 120]
// error yang tidak akan berhasil walau dicoba ulang
const PERMANENT_ERRORS = ['invalid_input', 'forbidden', 'conflict', 'too_large']

const UPLOAD_CONCURRENCY = 3

// video dilepas setelah gagal terus: 5 kali ditolak server, atau 40 kali putus (sekitar 6 jam menyala)
const VIDEO_GIVE_UP = 40
const VIDEO_SERVER_ERROR = 8
const VIDEO_MAX_WAIT_MIN = 10

// jalankan tugas dengan batas paralel; semua tugas dituntaskan dulu, error pertama baru dilempar
async function runPool(tasks, limit) {
  const queue = tasks.slice()
  let firstError = null
  const worker = async () => {
    while (queue.length) {
      try {
        await queue.shift()()
      } catch (err) {
        if (!firstError) firstError = err
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, tasks.length) }, worker))
  if (firstError) throw firstError
}

const listeners = new Set()
let state = { pending: 0, failed: 0, videos: 0, uploading: false, lastError: null, unauthorized: false }
let running = false
let timer = null
let attempt = 0
let rerun = false            // ada sesi baru saat antrian sedang berjalan
const tries = new Map()      // sessionId → berapa kali gagal; yang sering gagal dikerjakan belakangan

export function onUploadState(fn) {
  listeners.add(fn)
  fn(state)
  return () => listeners.delete(fn)
}

export function getUploadState() {
  return state
}

function emit(patch) {
  state = Object.assign({}, state, patch)
  listeners.forEach(fn => fn(state))
}

export async function refreshCounts() {
  const items = await outbox.list()
  emit({
    pending: items.filter(i => !i.failed && !i.photosDone).length,
    failed: items.filter(i => i.failed).length,
    videos: items.filter(i => i.photosDone).length // tinggal live photo; fotonya sudah di server
  })
}

// jalankan antrian (setelah jeda opsional)
export function kick(delayMs = 0) {
  clearTimeout(timer)
  timer = setTimeout(run, delayMs)
}

// sesi yang gagal permanen dicoba lagi (mis. setelah admin memperbaiki sesuatu)
export async function retryFailed() {
  emit({ unauthorized: false }) // penolakan lama tidak boleh memutus kiosk yang baru dihubungkan ulang
  const failed = (await outbox.list()).filter(i => i.failed)
  for (const { sessionId } of failed) {
    const item = await outbox.get(sessionId).catch(() => null) // data rusak: tetap ditandai gagal
    if (!item) continue
    item.failed = false
    item.lastError = null
    await outbox.save(item)
  }
  attempt = 0
  videoWait.clear() // live photo yang sedang menunggu jeda ikut dicoba sekarang
  kick(0)
}

// permintaan "coba lagi" dari admin; penandanya disimpan supaya refresh tidak mengulanginya
const RETRY_KEY = 'pb.kiosk.retryUploads'

export async function handleRetryRequest(request) {
  if (!request || localStorage.getItem(RETRY_KEY) === request) return false
  await retryFailed()
  localStorage.setItem(RETRY_KEY, request) // setelah berhasil: kalau gagal, dicoba lagi di heartbeat berikutnya
  return true
}

async function run() {
  if (!getDevice()) return // belum di-pairing: antrean menunggu
  if (running) {
    rerun = true
    return
  }
  running = true
  rerun = false
  // reset status "dicabut" (mis. setelah pairing ulang); diset lagi kalau masih ditolak
  emit({ uploading: true, unauthorized: false })

  try {
    const items = (await outbox.list())
      .filter(i => !i.failed && !i.photosDone)
      // sesi yang pernah gagal di belakang, supaya satu sesi bermasalah tidak menahan yang lain
      .sort((a, b) => (tries.get(a.sessionId) || 0) - (tries.get(b.sessionId) || 0) || (a.createdAt < b.createdAt ? -1 : 1))

    // foto dimuat satu sesi per giliran; antrean offline bisa ratusan MB
    let readError = null
    for (const { sessionId } of items) {
      let item
      try {
        item = await outbox.get(sessionId)
      } catch (err) {
        tries.set(sessionId, (tries.get(sessionId) || 0) + 1)
        readError = err
        continue
      }
      if (item) await uploadItem(item) // kosong = sudah diselesaikan tab lain
    }
    if (readError) throw readError

    attempt = 0
    emit({ lastError: null, unauthorized: false })
    if (rerun) kick(0)
    else setTimeout(runVideos) // setelah running = false
  } catch (err) {
    if (err.code === 'unauthorized') {
      // kiosk dicabut aksesnya: berhenti, data tetap aman di perangkat
      emit({ lastError: err.message, unauthorized: true })
    } else {
      const wait = RETRY_SECONDS[Math.min(attempt, RETRY_SECONDS.length - 1)]
      attempt++
      emit({ lastError: err.message })
      kick(rerun ? 0 : wait * 1000) // sesi baru tidak perlu ikut menunggu jeda
    }
  } finally {
    running = false
    emit({ uploading: false })
    await refreshCounts()
  }
}

// kirim ulang semua file; yang sudah ada di server dijawab "alreadyUploaded"
function resetProgress(item) {
  item.finalUploaded = false
  item.uploaded = item.photos.map(() => false)
}

async function uploadItem(item) {
  try {
    if (!item.created) {
      await kioskApi('createSession', {
        sessionId: item.sessionId,
        downloadToken: item.downloadToken,
        templateId: item.templateId,
        photoCount: item.photos.length,
        videoCount: (item.videos || []).filter(Boolean).length,
        createdAt: item.createdAt,
        theme: item.theme, // tema yang dilihat tamu, bukan yang aktif saat foto terkirim
        gallery: !!item.gallery
      })
      item.created = true
      await outbox.save(item)
    }

    // final dulu (yang dilihat tamu), lalu foto satuan; beberapa file sekaligus
    const tasks = []
    let complete = false
    const uploadFile = async file => {
      const result = await kioskApi('uploadFile', Object.assign({ sessionId: item.sessionId, downloadToken: item.downloadToken, autoPrint: item.autoPrint }, file), { timeoutMs: 120000 })
      if (result.status === 'complete') complete = true
    }
    // semua tercatat terkirim tapi sesi masih di sini: pastikan lagi ke server
    if (item.finalUploaded && item.uploaded.every(Boolean)) resetProgress(item)

    if (!item.finalUploaded) {
      tasks.push(async () => {
        await uploadFile({ kind: 'final', data: item.final })
        item.finalUploaded = true
        await outbox.save(item)
      })
    }
    for (let i = 0; i < item.photos.length; i++) {
      if (item.uploaded[i]) continue
      tasks.push(async () => {
        await uploadFile({ kind: 'photo', index: i, data: item.photos[i] })
        item.uploaded[i] = true
        await outbox.save(item)
      })
    }
    await runPool(tasks, UPLOAD_CONCURRENCY)

    // foto di perangkat baru dihapus kalau server menyatakan sesinya lengkap
    if (!complete) {
      resetProgress(item)
      await outbox.save(item)
      throw new Error('Server belum mencatat semua foto')
    }

    tries.delete(item.sessionId)
    item.photosDone = true
    await saveVideos(item)
  } catch (err) {
    if (PERMANENT_ERRORS.indexOf(err.code) !== -1) {
      item.failed = true
      item.lastError = err.message
      await outbox.save(item)
      return
    }
    if (err.code === 'not_found') {
      // sesi tidak ada (lagi) di server: kirim ulang dari awal, datanya masih lengkap di sini
      item.created = false
      resetProgress(item)
      await outbox.save(item)
    }
    tries.set(item.sessionId, (tries.get(item.sessionId) || 0) + 1)
    throw err
  }
}

/* ---------- live photo ---------- */

let sendingVideos = false
const videoWait = new Map() // sessionId → jangan dicoba sebelum waktu ini

// masih ada video → tetap di perangkat; habis, atau tidak bisa disimpan → sesinya selesai
async function saveVideos(item) {
  if ((item.videos || []).some(Boolean)) {
    try {
      return await outbox.put(item)
    } catch (err) {
      console.warn('Live photo dilepas, penyimpanan bermasalah:', err)
    }
  }
  await outbox.remove(item.sessionId)
  videoWait.delete(item.sessionId)
}

async function runVideos() {
  if (sendingVideos || running || !getDevice()) return
  sendingVideos = true
  try {
    for (const { sessionId } of (await outbox.list()).filter(i => i.photosDone)) {
      if ((videoWait.get(sessionId) || 0) > Date.now()) continue
      const item = await outbox.get(sessionId)
      if (item && !await sendVideos(item)) break
    }
  } catch (err) {
    console.warn('Live photo belum terkirim:', err)
  } finally {
    sendingVideos = false
    await refreshCounts().catch(() => {})
  }
}

// → false kalau jalur ini harus berhenti dulu: ada foto yang harus didahulukan, atau server tidak terjangkau
async function sendVideos(item) {
  for (let index = 0; index < item.videos.length; index++) {
    if (!item.videos[index]) continue
    if (running) return false // dilanjutkan setelah antrean foto selesai
    try {
      const data = await toDataUrl(item.videos[index])
      await kioskApi('uploadFile', { sessionId: item.sessionId, downloadToken: item.downloadToken, kind: 'video', index, data }, { timeoutMs: 60000 })
      item.videos[index] = null
    } catch (err) {
      if (err.code === 'unauthorized' || err.code === 'stale_token' || (err.network && !navigator.onLine)) return false
      if (err.code === 'not_found') item.videos = [] // sesinya tidak ada lagi di server
      // rusak, terlalu besar, atau backend lama yang belum menerima video
      else if (PERMANENT_ERRORS.includes(err.code) || err.name === 'NotReadableError' || err.name === 'NotFoundError') item.videos[index] = null
      else {
        item.videoTries = (item.videoTries || 0) + (err.network ? 1 : VIDEO_SERVER_ERROR)
        if (item.videoTries >= VIDEO_GIVE_UP) item.videos = []
        else videoWait.set(item.sessionId, Date.now() + Math.min(item.videoTries, VIDEO_MAX_WAIT_MIN) * 60000)
        await saveVideos(item)
        return !err.network
      }
    }
    await saveVideos(item)
  }
  return true
}

async function toDataUrl(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return 'data:video/mp4;base64,' + btoa(text)
}

window.addEventListener('online', () => kick(0))
// jaga-jaga: cek antrian berkala
setInterval(() => kick(0), 60000)
