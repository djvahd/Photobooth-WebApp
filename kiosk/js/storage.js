// Memeriksa sisa ruang penyimpanan perangkat, supaya operator tahu sebelum foto tamu gagal disimpan.
import { kv } from './db.js'

const MB = 1024 * 1024
const MIN_FREE = 200 * MB          // kira-kira 40 sesi
const PROBE_BYTES = 50 * MB        // kira-kira 10 sesi
const CHECK_EVERY_MS = 10 * 60 * 1000
const PROBE_KEY = 'uji-ruang'

let checkedAt = -Infinity
let low = false

export const storageLow = () => low

// penyimpanan foto baru saja gagal: tidak perlu menunggu pemeriksaan berikutnya
export function markStorageLow() {
  low = true
  checkedAt = -Infinity
}

// → true kalau ruangnya hampir habis. Dipanggil di layar awal saja: percobaan menulis tidak boleh
// berebut ruang dengan foto tamu yang sedang disimpan.
export async function checkStorage() {
  if (Date.now() - checkedAt < CHECK_EVERY_MS) return low
  checkedAt = Date.now()
  low = await isLow()
  return low
}

async function isLow() {
  try {
    const { quota, usage } = await navigator.storage.estimate()
    if (quota - usage < MIN_FREE) return true
  } catch (err) {
    // browser tidak melaporkan ruangnya: andalkan percobaan menulis di bawah
  }
  // Chrome bisa melaporkan kuota tetap walau disk hampir penuh, jadi dicoba menulis sungguhan
  try {
    await kv.set(PROBE_KEY, new Blob([new Uint8Array(PROBE_BYTES)]))
    return false
  } catch (err) {
    console.warn('Percobaan menulis ke penyimpanan gagal:', err)
    return true
  } finally {
    await kv.remove(PROBE_KEY).catch(() => {})
  }
}
