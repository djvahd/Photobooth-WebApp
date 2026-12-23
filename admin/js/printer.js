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
const OFF_KEY = 'pb.admin.printerOff'          // salinan saklar "Pakai printer" dari server
const PAUSED_KEY = 'pb.admin.printerPaused'
const POLL_MS = 5000
const HEARTBEAT_MS = 30000
const RECOVER_MS = 30000
const IMAGE_TIMEOUT_MS = 60000
const IMAGE_RETRY_MS = [1000, 3000]        // jeda sebelum gambar yang gagal dimuat diminta lagi
const STALE_JOB_MS = 5 * 60 * 1000          // "printing" selama ini = stasiunnya mati di tengah cetak
const CURRENT_KEY = 'pb.admin.printCurrent' // per tab: job yang sedang dicetak tab ini
const PRINTED_KEY = 'pb.admin.printDone'    // sudah dicetak, tapi laporannya belum sampai ke server

const listeners = new Set()
let pollTimer = null
let heartbeatTimer = null
let busy = false
let lastError = null
let currentJob = null
let recoveredAt = 0
let abandonedId = null // job tab ini yang terputus karena halaman di-refresh
const STATION_ID = Math.random().toString(36).slice(2) // membedakan stasiun ini di status admin

function flag(key) {
  try {
    return localStorage.getItem(key) === '1'
  } catch (err) {
    return false
  }
}

let printerOff = flag(OFF_KEY) // per tab; localStorage dipakai bersama dan bisa sudah diubah tab lain

export const station = {
  get enabled() { return flag(STATION_KEY) && !printerOff },
  get printerOff() { return printerOff },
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
  if (!on) reportStopped()
  emit()
}

// saklar "Pakai printer" berubah (di laptop ini atau di admin lain): stasiun ikut berhenti/jalan
export function setPrinterOff(off) {
  if (off === printerOff) return
  printerOff = off
  localStorage.setItem(OFF_KEY, off ? '1' : '0')
  startStation()
  if (off) reportStopped()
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
  // giliran tetap berjalan walau stasiun mati, untuk mengirim laporan cetak yang tertunda
  pollTimer = setInterval(tick, POLL_MS)
  if (!station.enabled) return

  sendHeartbeat()
  abandonedId = sessionStorage.getItem(CURRENT_KEY)
  recoveredAt = 0 // giliran pertama memeriksa job yang ditinggalkan dulu
  tick()
  heartbeatTimer = setInterval(sendHeartbeat, HEARTBEAT_MS)
}

export function stopStation() {
  clearInterval(pollTimer)
  clearInterval(heartbeatTimer)
}

// Job "printing" yang ditinggalkan → kembalikan ke antrean supaya tidak macet selamanya.
// Milik tab ini (halaman di-refresh sebelum sempat mencetak): langsung diantrekan lagi.
// Milik stasiun lain yang sudah lama diam: ditandai gagal, bukan dicetak ulang otomatis,
// karena fotonya mungkin sudah tercetak di sana. Operator yang memutuskan.
// Dua tab admin di laptop yang sama = dua stasiun dengan printer yang sama.
// Hanya satu yang boleh bekerja pada satu waktu; tab lain melewati gilirannya.
async function exclusive(fn) {
  if (!navigator.locks) return fn()
  return navigator.locks.request('pb-print-station', { ifAvailable: true }, lock => (lock ? fn() : undefined))
}

const tick = () => exclusive(printNext)

async function recover() {
  try {
    const printed = localStorage.getItem(PRINTED_KEY)
    const printing = await adminApi('listPrintJobs', { status: 'printing', limit: 50 })
    for (const job of printing) {
      if (job.id === printed || (currentJob && job.id === currentJob.id)) continue
      const age = job.ageMs !== undefined ? job.ageMs : Date.now() - new Date(job.updatedAt).getTime()
      if (job.id === abandonedId) {
        await adminApi('updatePrintJob', { jobId: job.id, status: 'queued', expect: 'printing' })
      } else if (age > STALE_JOB_MS) {
        await adminApi('updatePrintJob', { jobId: job.id, status: 'failed', error: 'Stasiun cetak terputus. Cek dulu apakah foto ini sudah tercetak.', expect: 'printing' })
      }
    }
    abandonedId = null
    recoveredAt = Date.now()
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

// supaya admin lain langsung tahu stasiun ini berhenti, tanpa menimpa status stasiun lain
async function reportStopped() {
  try {
    const { admin } = await adminApi('getStatus', {}, { timeoutMs: 20000 })
    if (station.enabled || !admin || !admin.info || admin.info.stationId !== STATION_ID) return
    await adminApi('heartbeat', { info: { printStation: false, stationId: STATION_ID } }, { timeoutMs: 20000 })
  } catch (err) {
    // diabaikan; status kedaluwarsa sendiri
  }
}

async function sendHeartbeat() {
  if (!station.enabled) return
  try {
    await adminApi('heartbeat', {
      info: { printStation: true, stationId: STATION_ID, paused: station.paused, busy: station.busy, lastError }
    }, { timeoutMs: 20000 })
  } catch (err) {
    // diabaikan; dicoba lagi di heartbeat berikutnya
  }
}

async function printNext() {
  if (busy) return
  busy = true // dari awal, supaya dua putaran tidak mengambil job bersamaan

  try {
    // laporan "selesai" yang tertunda didahulukan, supaya foto itu tidak dicetak dua kali
    if (!await reportPrinted() || !station.enabled) return
    if (Date.now() - recoveredAt > RECOVER_MS) await recover()
    if (station.paused) return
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
    await printImage(job.final.view, job.copies, () => stillWanted(job))
    localStorage.setItem(PRINTED_KEY, job.id)
    lastError = await reportPrinted() ? null : 'Foto sudah dicetak, laporan ke server menyusul'
  } catch (err) {
    lastError = err.message
    if (err === CHANGED) lastError = null // keputusan operator, bukan kegagalan
    else await adminApi('updatePrintJob', { jobId: job.id, status: 'failed', error: err.message, expect: 'printing' }).catch(() => {})
  } finally {
    sessionStorage.removeItem(CURRENT_KEY)
    busy = false
    currentJob = null
    emit()
    sendHeartbeat()
  }
}

const CHANGED = new Error('Job sudah diubah operator')

// Memuat gambar bisa makan waktu; operator mungkin sudah membatalkan job ini sementara itu.
// Server tidak terjangkau: tetap cetak, karena job ini sudah diambil stasiun ini.
async function stillWanted(job) {
  try {
    await adminApi('updatePrintJob', { jobId: job.id, status: 'printing', expect: 'printing' }, { timeoutMs: 15000 })
  } catch (err) {
    if (['conflict', 'not_found', 'printer_off'].includes(err.code)) throw CHANGED
  }
}

// Gambar kadang gagal sekali (internet putus sesaat, atau Drive belum siap tepat setelah upload).
// Aman diulang karena belum ada yang dicetak.
async function loadImage(img, src, expired) {
  for (let i = 0; ; i++) {
    img.src = src
    try {
      return await waitForImage(img)
    } catch (err) {
      if (i >= IMAGE_RETRY_MS.length || expired()) throw err
      await new Promise(resolve => setTimeout(resolve, IMAGE_RETRY_MS[i]))
    }
  }
}

function waitForImage(img) {
  return new Promise((resolve, reject) => {
    // hanya melihat gambar yang sudah berhasil: tepat setelah src diisi ulang, "complete" masih milik percobaan lama
    if (img.complete && img.naturalWidth) return resolve()
    img.addEventListener('load', () => resolve(), { once: true })
    img.addEventListener('error', () => reject(new Error('Gambar gagal dimuat')), { once: true })
  })
}

/**
 * Cetak gambar lewat iframe tersembunyi (1 halaman per salinan).
 * beforePrint dipanggil setelah gambar siap; kalau gagal, tidak jadi dicetak.
 * Ukuran kertas mengikuti pengaturan printer; gambar dipaskan ke halaman.
 */
export function printImage(src, copies = 1, beforePrint = async () => {}) {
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
      doc.body.append(img)
      images.push(img)
    }

    const cleanup = () => setTimeout(() => frame.remove(), 1000)
    let expired = false
    const timer = setTimeout(() => {
      expired = true
      cleanup()
      reject(new Error('Gambar tidak bisa dimuat (periksa internet)'))
    }, IMAGE_TIMEOUT_MS)

    // catatan: jangan pakai img.decode() — di iframe 0×0 yang tidak dirender,
    // Chrome tidak pernah menyelesaikan promise-nya walau gambar sudah termuat
    Promise.all(images.map(img => loadImage(img, src, () => expired)))
      .then(() => {
        if (expired) throw new Error('Waktu habis') // sudah dilaporkan gagal, jangan dicetak belakangan
        clearTimeout(timer)
        return beforePrint()
      })
      .then(() => {
        frame.contentWindow.focus()
        frame.contentWindow.print()
        cleanup()
        resolve()
      })
      .catch(err => {
        clearTimeout(timer)
        cleanup()
        reject(err === CHANGED ? err : new Error('Gambar tidak bisa dimuat'))
      })
  })
}
