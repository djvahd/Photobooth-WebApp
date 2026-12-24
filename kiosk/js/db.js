// IndexedDB kecil untuk kiosk:
//   outbox → sesi yang menunggu/ sedang di-upload (tahan refresh & internet putus)
//   kv     → cache daftar template & gambar frame (supaya bisa jalan offline)
import { PREVIEW } from './preview.js'

const DB_NAME = PREVIEW ? 'photobooth-pratinjau' : 'photobooth-kiosk'
const DB_VERSION = 1

let dbPromise = null

function open() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains('outbox')) db.createObjectStore('outbox', { keyPath: 'sessionId' })
        if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv')
      }
      req.onsuccess = () => {
        // browser bisa menutup paksa koneksi (mis. disk bermasalah): panggilan berikutnya membuka yang baru
        req.result.onclose = () => { dbPromise = null }
        resolve(req.result)
      }
      req.onerror = () => reject(req.error)
    })
    // gagal dibuka → percobaan berikutnya membuka ulang, bukan memakai kegagalan yang sama
    dbPromise.catch(() => { dbPromise = null })
  }
  return dbPromise
}

async function run(storeName, mode, fn) {
  const db = await open()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode)
    const req = fn(tx.objectStore(storeName))
    tx.oncomplete = () => resolve(req ? req.result : undefined)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

// Ringkasan antrean (tanpa foto) supaya menghitung/mengurutkan tidak memuat semua foto ke memori.
const summaries = new Map() // sessionId → { sessionId, createdAt, failed, photosDone }

const summarize = ({ sessionId, createdAt, failed, photosDone }) => ({ sessionId, createdAt, failed: !!failed, photosDone: !!photosDone })

export const outbox = {
  // sengaja tidak bergantung pada data lama: foto baru harus tetap tersimpan walau ada yang rusak
  async put(item) {
    await run('outbox', 'readwrite', s => s.put(item))
    summaries.set(item.sessionId, summarize(item))
  },
  // Untuk sesi yang fotonya belum aman di server. Tidak bisa ditulis → live photo dikorbankan, bukan fotonya:
  // dulu video sesi ini, lalu sesi lain yang tinggal menunggu video (fotonya sudah di server).
  async save(item) {
    try {
      return await outbox.put(item)
    } catch (err) {
      if ((item.videos || []).some(Boolean)) {
        console.warn('Live photo dilepas supaya fotonya tersimpan:', err)
        item.videos = []
        try {
          return await outbox.put(item)
        } catch (again) { /* masih belum muat */ }
      }
      const done = (await outbox.list()).filter(i => i.photosDone && i.sessionId !== item.sessionId)
      if (!done.length) throw err
      for (const { sessionId } of done) await outbox.remove(sessionId)
      return outbox.put(item)
    }
  },
  get: id => run('outbox', 'readonly', s => s.get(id)),
  // daftar kunci selalu dibaca ulang (tab lain bisa menambah/menghapus); isi hanya untuk yang belum dikenal
  async list() {
    const keys = new Set(await run('outbox', 'readonly', s => s.getAllKeys()))
    for (const id of summaries.keys()) if (!keys.has(id)) summaries.delete(id)
    for (const id of keys) {
      if (summaries.has(id)) continue
      let summary = { sessionId: id, createdAt: '', failed: true } // tidak terbaca: laporkan, jangan dihapus
      try {
        const item = await outbox.get(id)
        if (!item) continue
        summary = summarize(item)
      } catch (err) {
        console.error(`Sesi ${id} tidak bisa dibaca:`, err)
      }
      if (!summaries.has(id)) summaries.set(id, summary)
    }
    return [...summaries.values()]
  },
  async remove(id) {
    await run('outbox', 'readwrite', s => s.delete(id))
    summaries.delete(id)
  }
}

export const kv = {
  get: key => run('kv', 'readonly', s => s.get(key)),
  set: (key, value) => run('kv', 'readwrite', s => s.put(value, key)),
  remove: key => run('kv', 'readwrite', s => s.delete(key))
}
