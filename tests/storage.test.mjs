// Tes peringatan penyimpanan (kiosk/js/storage.js) dan salinan foto ke ZIP (kiosk/js/export.js).
import zlib from 'node:zlib'

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
console.warn = console.error = () => {} // kegagalan di bawah memang disengaja

/* ---------- IndexedDB tiruan ---------- */
const stores = { outbox: new Map(), kv: new Map() }
const broken = new Set()
let room = Infinity // byte
let writes = 0
let connection = null
let opened = 0
globalThis.indexedDB = {
  open() {
    opened++
    const req = {}
    const db = connection = {
      transaction() {
        const tx = {
          objectStore: name => ({
            put: (v, k) => {
              writes++
              if (v instanceof Blob && v.size > room) tx.error = new DOMException('penuh', 'QuotaExceededError')
              else stores[name].set(k ?? v.sessionId, v)
              return {}
            },
            get: k => { if (broken.has(k)) tx.error = new Error('rusak'); return { result: structuredClone(stores[name].get(k)) } },
            getAllKeys: () => ({ result: [...stores[name].keys()] }),
            delete: k => { stores[name].delete(k); return {} }
          })
        }
        queueMicrotask(() => { tx.error ? tx.onabort() : tx.oncomplete() })
        return tx
      }
    }
    queueMicrotask(() => { req.result = db; req.onsuccess() })
    return req
  }
}
const MB = 1024 * 1024
let estimate = async () => ({ quota: 10000 * MB, usage: 0 })
Object.defineProperty(globalThis, 'navigator', { value: { storage: { estimate: () => estimate() } }, configurable: true })
const realNow = Date.now
let now = realNow()
Date.now = () => now
const later = () => { now += 11 * 60 * 1000 }

/* ---------- 1. penyimpanan ---------- */
const { checkStorage, storageLow, markStorageLow } = await import('../kiosk/js/storage.js')
check('ruang cukup → tidak ada peringatan', await checkStorage() === false)
check('sisa percobaan menulis dihapus', stores.kv.size === 0)
const before = writes
await checkStorage()
check('tidak diperiksa ulang setiap kali ke layar awal', writes === before)

room = 20 * MB
later()
check('kuota terlihat lega tapi disk hampir penuh → peringatan', await checkStorage() === true && storageLow() && stores.kv.size === 0)
room = Infinity
later()
check('ruang lega lagi → peringatan hilang', await checkStorage() === false)
estimate = async () => ({ quota: 1000 * MB, usage: 900 * MB })
later()
check('kuota hampir habis → peringatan', await checkStorage() === true)
estimate = async () => { throw new Error('tidak didukung') }
later()
check('browser tanpa laporan kuota tetap diperiksa', await checkStorage() === false)
markStorageLow()
check('foto gagal disimpan → peringatan langsung, lalu diperiksa ulang', storageLow() === true && await checkStorage() === false)

connection.onclose()
later()
check('koneksi ditutup paksa browser → dibuka lagi', await checkStorage() === false && opened === 2)

/* ---------- 2. salin foto ke ZIP ---------- */
const { exportOutbox, exportSession } = await import('../kiosk/js/export.js')
// dibaca lewat direktori di akhir file, seperti program ZIP pada umumnya
async function unzip(blob) {
  const b = Buffer.from(await blob.arrayBuffer())
  const end = b.length - 22
  if (b.readUInt32LE(end) !== 0x06054b50) throw new Error('bukan ZIP')
  const files = {}
  let at = b.readUInt32LE(end + 16)
  for (let i = 0; i < b.readUInt16LE(end + 10); i++) {
    const size = b.readUInt32LE(at + 24)
    const nameLength = b.readUInt16LE(at + 28)
    const name = b.toString('utf8', at + 46, at + 46 + nameLength)
    const local = b.readUInt32LE(at + 42)
    if (b.readUInt32LE(at) !== 0x02014b50 || b.readUInt32LE(local) !== 0x04034b50) throw new Error('direktori rusak')
    const start = local + 30 + b.readUInt16LE(local + 26)
    const data = b.subarray(start, start + size)
    if (zlib.crc32(data) !== b.readUInt32LE(at + 16)) throw new Error('CRC salah')
    files[name] = data.toString()
    at += 46 + nameLength
  }
  return files
}
check('antrean kosong → tidak ada file', (await exportOutbox()).blob === null)

const url = (text, type = 'image/jpeg') => `data:${type};base64,` + Buffer.from(text).toString('base64')
const session = (id, failed) => ({ sessionId: id, createdAt: id, failed, photos: [url(id + ' satu'), url(id + ' dua')], final: url(id + ' akhir', 'image/png'), uploaded: [false, false] })
stores.outbox.set('gagal-1', session('gagal-1', true))
stores.outbox.set('tunggu-1', session('tunggu-1', false))
stores.outbox.set('rusak-1', session('rusak-1', true))
broken.add('rusak-1')
const snapshot = JSON.stringify([...stores.outbox])
const writesBefore = writes
const out = await exportOutbox()
const files = await unzip(out.blob)
check('sesi gagal dan menunggu ikut tersalin', out.sessions === 2 && Object.keys(files).length === 6 && files['gagal-1/foto-2.jpg'] === 'gagal-1 dua' && files['tunggu-1/hasil.png'] === 'tunggu-1 akhir', Object.keys(files).join())
check('sesi yang rusak dilaporkan, tidak menggagalkan yang lain', out.unreadable === 1)
check('antrean tidak berubah', JSON.stringify([...stores.outbox]) === snapshot && writes === writesBefore)

const single = await unzip(exportSession(session('belum-tersimpan')))
check('sesi yang belum masuk antrean bisa disalin', Object.keys(single).length === 3 && single['belum-tersimpan/foto-1.jpg'] === 'belum-tersimpan satu' && single['belum-tersimpan/hasil.png'] === 'belum-tersimpan akhir')

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (penyimpanan)`)
process.exit(fails.length ? 1 : 0)
