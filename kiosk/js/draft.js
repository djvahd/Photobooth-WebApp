// Sesi yang belum di-Simpan, supaya foto tamu tidak hilang saat halaman di-refresh atau tab crash.
// Ditulis setiap kali ada foto baru; dihapus begitu sesi masuk outbox atau dibuang.
import { kv } from './db.js'

const KEY = 'draft'
const RESUME_MS = 5 * 60 * 1000 // lebih lama dari ini, tamunya dianggap sudah pergi

let generation = 0 // naik saat cadangan dihapus: percobaan kedua yang telat tidak boleh menghidupkannya lagi

export function saveDraft({ sessionId, downloadToken, startedAt, template, theme, look, decor, photos, videos, gallery }) {
  const draft = { sessionId, downloadToken, startedAt, template, theme, look, decor, photos, videos, gallery, savedAt: Date.now() }
  const mine = generation
  return kv.set(KEY, draft)
    // ruangnya kurang: live photo dilepas supaya fotonya tetap punya cadangan
    .catch(err => { if (mine !== generation || !(videos || []).some(Boolean)) throw err; return kv.set(KEY, Object.assign(draft, { videos: [] })) })
    // cadangan gagal ditulis: sesi tetap jalan seperti biasa
    .catch(err => console.warn('Cadangan sesi gagal ditulis:', err))
}

export function clearDraft() {
  generation++
  return kv.remove(KEY).catch(err => console.warn('Cadangan sesi gagal dihapus:', err))
}

// → { session, mode } atau null
//   resume : tamu masih di depan kiosk → lanjutkan (kamera atau review)
//   save   : tamu sudah pergi, foto lengkap → simpan tanpa dicetak, sama seperti waktu review habis
export async function readDraft({ canResume }) {
  let session
  try {
    session = await kv.get(KEY)
  } catch (err) {
    return null
  }
  if (!session || !session.photos.some(Boolean)) return null

  const age = Date.now() - session.savedAt
  if (canResume && age >= 0 && age < RESUME_MS) return { session, mode: 'resume' }
  return session.photos.every(Boolean) ? { session, mode: 'save' } : null
}
