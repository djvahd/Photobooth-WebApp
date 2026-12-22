// IndexedDB kecil untuk kiosk:
//   outbox → sesi yang menunggu/ sedang di-upload (tahan refresh & internet putus)
//   kv     → cache daftar template & gambar frame (supaya bisa jalan offline)
const DB_NAME = 'photobooth-kiosk'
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
      req.onsuccess = () => resolve(req.result)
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
// Dibaca sekali dengan cursor, lalu mengikuti put/remove.
let summaries = null // Promise<Map<sessionId, { sessionId, createdAt, failed }>>

const summarize = ({ sessionId, createdAt, failed }) => ({ sessionId, createdAt, failed: !!failed })

function loadSummaries() {
  if (!summaries) {
    const map = new Map()
    summaries = run('outbox', 'readonly', s => {
      const req = s.openCursor()
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor) return
        map.set(cursor.value.sessionId, summarize(cursor.value))
        cursor.continue()
      }
    }).then(() => map)
    summaries.catch(() => { summaries = null })
  }
  return summaries
}

export const outbox = {
  async put(item) {
    const map = await loadSummaries()
    await run('outbox', 'readwrite', s => s.put(item))
    map.set(item.sessionId, summarize(item))
  },
  get: id => run('outbox', 'readonly', s => s.get(id)),
  list: async () => [...(await loadSummaries()).values()],
  async remove(id) {
    const map = await loadSummaries()
    await run('outbox', 'readwrite', s => s.delete(id))
    map.delete(id)
  }
}

export const kv = {
  get: key => run('kv', 'readonly', s => s.get(key)),
  set: (key, value) => run('kv', 'readwrite', s => s.put(value, key))
}
