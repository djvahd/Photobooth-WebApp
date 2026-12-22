// printer.js — "stasiun cetak": laptop admin yang tersambung ke printer.
//
// Kalau diaktifkan di laptop ini, halaman admin mengambil job "queued" satu per
// satu dari GAS, mencetaknya, lalu melaporkan hasilnya (done / failed).
// Printer belum tersambung? Tekan "Jeda" → job tetap mengantre dan bisa
// dicetak nanti. Tidak ada yang hilang.
//
// Supaya tidak muncul dialog print setiap kali, buka Chrome dengan flag:
//   chrome --kiosk-printing https://<situs>/admin/
// (Chrome langsung mencetak ke printer default.)
import { adminApi } from './auth.js'

const STATION_KEY = 'pb.admin.printStation'
const PAUSED_KEY = 'pb.admin.printerPaused'
const POLL_MS = 5000
const HEARTBEAT_MS = 30000
const IMAGE_TIMEOUT_MS = 60000
const STALE_JOB_MS = 5 * 60 * 1000          // "printing" selama ini = stasiunnya mati di tengah cetak
const CURRENT_KEY = 'pb.admin.printCurrent' // per tab: job yang sedang dicetak tab ini
const PRINTED_KEY = 'pb.admin.printDone'    // sudah dicetak, tapi laporannya belum sampai ke server

const listeners = new Set()
let pollTimer = null
let heartbeatTimer = null
let busy = false
let lastError = null
let currentJob = null

function flag(key) {
  try {
    return localStorage.getItem(key) === '1'
  } catch (err) {
    return false
  }
}

export const station = {
  get enabled() { return flag(STATION_KEY) },
  get paused() { return flag(PAUSED_KEY) },
  get busy() { return !!currentJob },
  get currentJob() { return currentJob },
  get lastError() { return lastError }
}

export function onStationChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

function emit() {
  listeners.forEach(fn => fn(station))
}

export function setStationEnabled(on) {
  localStorage.setItem(STATION_KEY, on ? '1' : '0')
  startStation()
  if (!on) sendHeartbeat(true) // supaya admin lain langsung tahu stasiun ini berhenti
  emit()
}

export function setPaused(on) {
  localStorage.setItem(PAUSED_KEY, on ? '1' : '0')
  sendHeartbeat()
  emit()
  if (!on) tick()
}

export function startStation() {
  clearInterval(pollTimer)
  clearInterval(heartbeatTimer)
  if (!station.enabled) return

  sendHeartbeat()
  recoverStaleJobs(true).then(tick)
  pollTimer = setInterval(tick, POLL_MS)
  heartbeatTimer = setInterval(() => {
    sendHeartbeat()
    recoverStaleJobs(false)
  }, HEARTBEAT_MS)
}

export function stopStation() {
  clearInterval(pollTimer)
  clearInterval(heartbeatTimer)
}

// Job "printing" yang ditinggalkan → kembalikan ke antrean supaya tidak macet selamanya.
// Milik tab ini (halaman di-refresh sebelum sempat mencetak): langsung diantrekan lagi.
// Milik stasiun lain yang sudah lama diam: ditandai gagal, bukan dicetak ulang otomatis,
// karena fotonya mungkin sudah tercetak di sana. Operator yang memutuskan.
const recoverStaleJobs = starting => exclusive(() => recover(starting))
const tick = () => exclusive(printNext)

// Dua tab admin di laptop yang sama = dua stasiun dengan printer yang sama.
// Hanya satu yang boleh bekerja pada satu waktu; tab lain melewati gilirannya.
function exclusive(fn) {
  if (!navigator.locks) return fn()
  return navigator.locks.request('pb-print-station', { ifAvailable: true }, lock => (lock ? fn() : undefined))
}

async function recover(starting) {
  if (!station.enabled || busy) return
  try {
    const own = starting ? sessionStorage.getItem(CURRENT_KEY) : null
    const printed = localStorage.getItem(PRINTED_KEY)
    const printing = await adminApi('listPrintJobs', { status: 'printing', limit: 50 })
    for (const job of printing) {
      if (job.id === printed || (currentJob && job.id === currentJob.id)) continue
      const age = job.ageMs !== undefined ? job.ageMs : Date.now() - new Date(job.updatedAt).getTime()
      if (job.id === own) {
        await adminApi('updatePrintJob', { jobId: job.id, status: 'queued', expect: 'printing' })
      } else if (age > STALE_JOB_MS) {
        await adminApi('updatePrintJob', { jobId: job.id, status: 'failed', error: 'Stasiun cetak terputus. Cek dulu apakah foto ini sudah tercetak.', expect: 'printing' })
      }
    }
  } catch (err) {
    // diabaikan; dicoba lagi berkala
  }
}

// laporkan job yang sudah tercetak; false = server belum terjangkau
async function reportPrinted() {
  const jobId = localStorage.getItem(PRINTED_KEY)
  if (!jobId) return true
  // 'failed' = sempat dianggap terputus oleh stasiun lain. Status selain itu berarti sudah
  // diubah operator (mis. Cetak ulang) dan tidak boleh ditimpa.
  for (const expect of ['printing', 'failed']) {
    try {
      await adminApi('updatePrintJob', { jobId, status: 'done', expect })
      break
    } catch (err) {
      if (err.code === 'not_found') break
      if (err.code !== 'conflict') return false
    }
  }
  localStorage.removeItem(PRINTED_KEY)
  return true
}

async function sendHeartbeat(stopping = false) {
  if (!station.enabled && !stopping) return
  try {
    await adminApi('heartbeat', {
      info: { printStation: station.enabled, paused: station.paused, busy: station.busy, lastError }
    }, { timeoutMs: 20000 })
  } catch (err) {
    // diabaikan; dicoba lagi di heartbeat berikutnya
  }
}

async function printNext() {
  if (!station.enabled || station.paused || busy) return
  busy = true // dari awal, supaya dua putaran tidak mengambil job bersamaan

  try {
    // laporan "selesai" yang tertunda didahulukan, supaya foto itu tidak dicetak dua kali
    if (!await reportPrinted()) return
    const jobs = await adminApi('listPrintJobs', { status: 'queued', limit: 20 }, { timeoutMs: 30000 })
    const next = jobs.find(j => j.final) // tanpa foto final = upload belum tuntas, tunggu giliran berikutnya
    if (!next || station.paused || !station.enabled) return
    await adminApi('updatePrintJob', { jobId: next.id, status: 'printing', expect: 'queued' })
    currentJob = next
  } catch (err) {
    return // server tidak terjangkau, atau job sudah diambil stasiun lain
  } finally {
    if (!currentJob) busy = false
  }

  const job = currentJob
  sessionStorage.setItem(CURRENT_KEY, job.id)
  emit()

  try {
    await printImage(job.final.view, job.copies)
    localStorage.setItem(PRINTED_KEY, job.id)
    lastError = await reportPrinted() ? null : 'Foto sudah dicetak, laporan ke server menyusul'
  } catch (err) {
    lastError = err.message
    await adminApi('updatePrintJob', { jobId: job.id, status: 'failed', error: err.message }).catch(() => {})
  } finally {
    sessionStorage.removeItem(CURRENT_KEY)
    busy = false
    currentJob = null
    emit()
    sendHeartbeat()
  }
}

function waitForImage(img) {
  return new Promise((resolve, reject) => {
    if (img.complete) return img.naturalWidth ? resolve() : reject(new Error('Gambar rusak'))
    img.addEventListener('load', () => resolve(), { once: true })
    img.addEventListener('error', () => reject(new Error('Gambar gagal dimuat')), { once: true })
  })
}

/**
 * Cetak gambar lewat iframe tersembunyi (1 halaman per salinan).
 * Ukuran kertas mengikuti pengaturan printer; gambar dipaskan ke halaman.
 */
export function printImage(src, copies = 1) {
  return new Promise((resolve, reject) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true')
    Object.assign(frame.style, { position: 'fixed', right: '0', bottom: '0', width: '0', height: '0', border: '0' })
    document.body.append(frame)

    const doc = frame.contentDocument
    const style = doc.createElement('style')
    style.textContent = '@page{margin:0}html,body{margin:0;height:100%}' +
      'img{display:block;width:100%;height:100vh;object-fit:contain;break-after:page}'
    doc.head.append(style)

    const images = []
    for (let i = 0; i < copies; i++) {
      const img = doc.createElement('img')
      img.src = src
      doc.body.append(img)
      images.push(img)
    }

    const cleanup = () => setTimeout(() => frame.remove(), 1000)
    const timer = setTimeout(() => {
      cleanup()
      reject(new Error('Gambar tidak bisa dimuat (periksa internet)'))
    }, IMAGE_TIMEOUT_MS)

    // catatan: jangan pakai img.decode() — di iframe 0×0 yang tidak dirender,
    // Chrome tidak pernah menyelesaikan promise-nya walau gambar sudah termuat
    Promise.all(images.map(waitForImage))
      .then(() => {
        clearTimeout(timer)
        frame.contentWindow.focus()
        frame.contentWindow.print()
        cleanup()
        resolve()
      })
      .catch(() => {
        clearTimeout(timer)
        cleanup()
        reject(new Error('Gambar tidak bisa dimuat'))
      })
  })
}
