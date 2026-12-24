// Menyalin foto di antrean upload ke satu file ZIP, untuk sesi yang terus gagal terkirim.
// Hanya membaca antrean: tidak ada sesi yang diubah atau dihapus.
// exportSession: hal yang sama untuk satu sesi yang belum berhasil masuk antrean.
import { outbox } from './db.js'
import { Zip } from '../../shared/zip.js'

function decode(dataUrl) {
  const [head, data] = dataUrl.split(',')
  return { ext: head.includes('image/png') ? 'png' : 'jpg', bytes: Uint8Array.from(atob(data), c => c.charCodeAt(0)) }
}

function addSession(zip, { sessionId, photos, final }) {
  const files = photos.map((p, i) => [`foto-${i + 1}`, decode(p)]).concat([['hasil', decode(final)]])
  files.forEach(([name, f]) => zip.add(`${sessionId}/${name}.${f.ext}`, f.bytes))
}

export function exportSession(session) {
  const zip = new Zip()
  addSession(zip, session)
  return zip.finish()
}

// → { blob, sessions, unreadable }; satu folder per sesi. blob null = tidak ada yang bisa disalin
export async function exportOutbox() {
  const zip = new Zip()
  let sessions = 0
  let unreadable = 0
  for (const { sessionId, photosDone } of await outbox.list()) {
    if (photosDone) continue // tinggal live photo, fotonya sudah di server
    try {
      const item = await outbox.get(sessionId) // satu sesi per giliran
      if (!item) continue // baru saja terkirim
      addSession(zip, item)
      sessions++
    } catch (err) {
      console.error(`Sesi ${sessionId} tidak bisa disalin:`, err)
      unreadable++
    }
  }
  return { blob: sessions ? zip.finish() : null, sessions, unreadable }
}
