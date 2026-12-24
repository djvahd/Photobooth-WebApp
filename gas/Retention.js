/**
 * Retention.js — batas simpan foto tamu. MATI secara bawaan (retentionDays = 0).
 *
 * Tidak ada yang dibuang otomatis: admin membuka daftar sesi yang lewat batas (listExpired), lalu membuangnya
 * lewat deleteSession, yang memindahkan berkasnya ke sampah Drive.
 * Batas dihitung sejak foto diambil, tapi tidak lebih awal dari saat aturannya dipasang (retentionSince):
 * tamu lama tetap mendapat waktu penuh sejak halaman unduhnya mulai menampilkan batas itu.
 */

const DAY_MS = 24 * 3600 * 1000
const EXPIRED_LIST_MAX = 100

// tanggal foto boleh dibuang (ISO), atau '' kalau tidak dibatasi
function expiresAt_(createdAt, settings) {
  const taken = new Date(createdAt).getTime()
  if (!settings.retentionDays || !taken) return ''
  const since = new Date(settings.retentionSince).getTime() || Date.now() // tanggal mulai rusak: jangan dianggap sudah lewat
  return new Date(Math.max(taken, since) + settings.retentionDays * DAY_MS).toISOString()
}

// Nilai baru retentionDays dan retentionSince. Mengubah batas = mulai menghitung dari sekarang.
function retention_(input, old) {
  const days = int_(input.retentionDays, 'Batas simpan foto', { min: 0, max: 3650, def: old.retentionDays })
  if (days === old.retentionDays) return { retentionDays: days, retentionSince: old.retentionSince }
  if (days && days < 7) throw new AppError('invalid_input', 'Batas simpan foto minimal 7 hari')
  return { retentionDays: days, retentionSince: days ? nowIso_() : '' }
}

// Sesi lengkap yang sudah lewat batas, terlama dulu, dan kapan yang berikutnya menyusul. Tidak mengubah apa pun.
// Sesi yang belum lengkap tidak pernah masuk daftar: fotonya mungkin masih tertahan di kiosk.
function listExpired_() {
  const settings = readSettings_()
  const now = nowIso_()
  const sessions = table_('Sessions')
  const rows = sessions.columns('id', 'status')
    .filter(r => r.status === SESSION_STATUS.COMPLETE)
    .map(r => ({ _row: r._row, expiresAt: expiresAt_(r.createdAt, settings) }))
    .filter(r => r.expiresAt)
    .sort((a, b) => (a.expiresAt < b.expiresAt ? -1 : a.expiresAt > b.expiresAt ? 1 : a._row - b._row))
  const expired = rows.filter(r => r.expiresAt <= now)
  const next = rows[expired.length]
  return {
    retentionDays: settings.retentionDays,
    total: expired.length,
    nextAt: next ? next.expiresAt : null,
    items: sessions.rows(expired.slice(0, EXPIRED_LIST_MAX).map(r => r._row)).map(r => sessionSummary_(r))
  }
}
