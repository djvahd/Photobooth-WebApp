/**
 * Events.js — sesi dikelompokkan per acara, dan rekapnya.
 *
 * Acara = nama tema saat sesi dibuat (tersimpan di kolom "theme" tiap sesi), jadi tidak ada data baru yang dicatat.
 * Dua acara dengan nama tema yang persis sama dihitung sebagai satu acara.
 */

const HOUR_MS = 3600 * 1000

// nama acara sebuah sesi; '' = tanpa tema
const eventOf_ = row => (row.theme && row.theme.name) || ''

// [{ name, sessions, uploading, photos, prints, firstAt, lastAt, busiest: { at, sessions } }], acara terbaru dulu
function listEvents_() {
  const table = table_('Sessions')
  const themes = {}
  table.columns('theme', 'theme').forEach(r => { themes[r._row] = r })

  const events = {}
  const eventBySession = {}
  table.columns('id', 'photoCount').forEach(s => {
    if (isDeleted_(s.status) || !themes[s._row]) return // baris yang baru masuk di antara dua pembacaan
    const name = eventOf_(themes[s._row])
    const e = events['_' + name] || (events['_' + name] = { name, sessions: 0, uploading: 0, photos: 0, prints: 0, firstAt: s.createdAt, lastAt: s.createdAt, hours: {} })
    eventBySession[s.id] = e
    e.sessions++
    e.photos += s.photoCount
    if (s.status === SESSION_STATUS.UPLOADING) e.uploading++
    if (s.createdAt < e.firstAt) e.firstAt = s.createdAt
    if (s.createdAt > e.lastAt) e.lastAt = s.createdAt
    const hour = Math.floor(new Date(s.createdAt).getTime() / HOUR_MS)
    if (hour) e.hours[hour] = (e.hours[hour] || 0) + 1 // NaN: tanggal sesi lama yang rusak
  })
  table_('PrintJobs').columns('sessionId', 'status').forEach(j => {
    const e = eventBySession[j.sessionId]
    if (e && j.status === 'done') e.prints += j.copies
  })

  return Object.keys(events).map(key => {
    const e = events[key]
    const top = Object.keys(e.hours).sort((a, b) => e.hours[b] - e.hours[a] || a - b)[0]
    e.busiest = top === undefined ? null : { at: new Date(top * HOUR_MS).toISOString(), sessions: e.hours[top] }
    delete e.hours
    return e
  }).sort((a, b) => (a.lastAt < b.lastAt ? 1 : -1))
}
