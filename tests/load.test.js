// Beban acara: pembacaan Sheets per panggilan saat sudah ada 500 sesi.
// Yang dihitung: berapa kali getValues dipanggil (tiap panggilan = satu perjalanan ke Sheets) dan jumlah selnya.
const crypto = require('crypto')
const { store, gas, call } = require('./gas-mock.js')

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const jpg = 'data:image/jpeg;base64,' + Buffer.from('x').toString('base64')
const SESSIONS = 500
const PHOTOS = 3

gas.setup()
store.props.ADMIN_PASSWORD = 'tes'
const adminToken = call('adminLogin', { password: 'tes' }).data.adminToken
const admin = (action, body) => call(action, Object.assign({ adminToken }, body)).data
const { deviceToken } = call('pairDevice', { code: admin('createPairingCode').code, name: 'Kiosk' }).data
const kiosk = (action, body) => call(action, Object.assign({ deviceToken }, body)).data
const tpl = admin('saveTemplate', { name: 'A', config: { width: 500, height: 500, slots: [{ x: 0, y: 0, w: 500, h: 500 }] } })
admin('activateTheme', { themeId: admin('saveTheme', { name: 'Acara', colors: { accent: '#111111', bg: '#ffffff' }, templateIds: [tpl.id] }).id })
admin('saveSettings', { settings: { autoPrint: true } })

const session = i => ({ sessionId: `sesi-${String(i).padStart(5, '0')}`, downloadToken: crypto.randomBytes(24).toString('base64url') })
const upload = (s, kind, index) => kiosk('uploadFile', Object.assign({ kind, index, data: jpg }, s))
for (let i = 0; i < SESSIONS; i++) {
  const s = session(i)
  kiosk('createSession', Object.assign({ photoCount: PHOTOS }, s))
  upload(s, 'final')
  for (let p = 0; p < PHOTOS; p++) upload(s, 'photo', p)
}

/* ---------- penghitung ---------- */
let reads = 0
let cells = 0
for (const sheet of store.sheets.get(store.props.SPREADSHEET_ID).sheets) {
  const getRange = sheet.getRange
  sheet.getRange = function (...args) {
    const range = getRange.apply(this, args)
    const getValues = range.getValues
    range.getValues = () => { reads++; cells += args[2] * args[3]; return getValues.call(range) }
    return range
  }
}
const measure = fn => { reads = cells = 0; fn(); return { reads, cells } }

const next = session(SESSIONS)
kiosk('createSession', Object.assign({ photoCount: PHOTOS }, next))
// jawaban dibandingkan dengan perhitungan langsung dari seluruh tabel
const table = name => {
  const [head, ...rows] = store.sheets.get(store.props.SPREADSHEET_ID).sheets.find(s => s.name === name).data
  return rows.map(r => Object.fromEntries(head.map((h, i) => [h, r[i]])))
}
const jobRow = sessionId => { const r = table('PrintJobs').find(j => j.sessionId === sessionId); return r.id }
;[3, 120, 121, 499].forEach(i => admin('updatePrintJob', { jobId: jobRow(session(i).sessionId), status: 'done' }))
admin('updatePrintJob', { jobId: jobRow(session(40).sessionId), status: 'failed', error: 'kertas habis' })
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
const expectJobs = (statuses, limit, newest) => {
  const finals = Object.fromEntries(table('Sessions').map(s => [s.id, s.finalFileId]))
  const jobs = table('PrintJobs').filter(j => statuses.includes(j.status)).sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1))
  return (newest ? jobs.slice(-limit) : jobs.slice(0, limit)).map(j => [j.id, j.sessionId, j.copies, j.status, j.error, j.createdAt, j.updatedAt, finals[j.sessionId]])
}
const gotJobs = body => admin('listPrintJobs', body).map(j => [j.id, j.sessionId, String(j.copies), j.status, j.error, j.createdAt, j.updatedAt, j.final && j.final.id])
check('isi antrean cetak sama dengan isi tabel',
  same(gotJobs({ status: 'queued', limit: 20 }), expectJobs(['queued'], 20)) &&
  same(gotJobs({ status: ['queued', 'printing', 'failed'], limit: 200 }), expectJobs(['queued', 'printing', 'failed'], 200)) &&
  same(gotJobs({ status: ['done', 'cancelled'], limit: 3, newest: true }), expectJobs(['done', 'cancelled'], 3, true)))
const expectSessions = (from, n, query = '') => {
  const jobs = table('PrintJobs')
  return table('Sessions').filter(s => s.id.includes(query)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(from, from + n)
    .map(s => [s.id, s.createdAt, s.status, s.finalFileId, JSON.parse(s.photoFileIds).filter(Boolean).length, ...['queued', 'done', 'failed'].map(x => jobs.filter(j => j.sessionId === s.id && j.status === x).length)])
}
const gotSessions = body => admin('listSessions', body).items.map(s => [s.id, s.createdAt, s.status, s.final ? s.final.id : '', s.uploadedPhotos, s.prints.queued, s.prints.done, s.prints.failed])
check('isi daftar sesi sama dengan isi tabel',
  same(gotSessions({ limit: 24 }), expectSessions(0, 24)) && same(gotSessions({ limit: 200, offset: 350 }), expectSessions(350, 200)) &&
  same(gotSessions({ query: '0012', limit: 24 }), expectSessions(0, 24, '0012')) && gotSessions({ query: 'tidak-ada' }).length === 0)

const cost = {
  'listPrintJobs (stasiun)': measure(() => admin('listPrintJobs', { status: 'queued', limit: 20 })),
  'listPrintJobs (kosong)': measure(() => admin('listPrintJobs', { status: 'printing', limit: 50 })),
  'listPrintJobs (riwayat)': measure(() => admin('listPrintJobs', { status: ['done', 'cancelled'], limit: 30, newest: true })),
  listSessions: measure(() => admin('listSessions', { limit: 24 })),
  getSession: measure(() => admin('getSession', { sessionId: session(250).sessionId })),
  heartbeat: measure(() => kiosk('heartbeat', { info: {} })),
  getStatus: measure(() => admin('getStatus')),
  'uploadFile (foto)': measure(() => upload(next, 'photo', 0)),
  'getDownload (diproses)': measure(() => call('getDownload', { token: next.downloadToken }))
}
upload(next, 'final')
upload(next, 'photo', 1)
cost['uploadFile (terakhir)'] = measure(() => upload(next, 'photo', 2))
cost['getDownload (lengkap)'] = measure(() => call('getDownload', { token: next.downloadToken }))
cost['getDownload (ulang)'] = measure(() => call('getDownload', { token: next.downloadToken }))
const status = admin('getStatus')
for (const [name, c] of Object.entries(cost)) results.push(`      ${name.padEnd(24)} ${String(c.reads).padStart(2)} pembacaan, ${String(c.cells).padStart(6)} sel`)

check('jumlah di getStatus benar', status.sessions.total === SESSIONS + 1 && status.sessions.uploading === 0 && status.printQueue.queued === SESSIONS - 4 && status.printQueue.failed === 1)
// satu kolom berisi 501 baris ditambah satu baris hasil; lebih dari ini berarti seluruh tabel ikut terbaca
const LIMITS = { 'listPrintJobs (stasiun)': 2600, 'listPrintJobs (kosong)': 1600, 'listPrintJobs (riwayat)': 4600, listSessions: 2100, getSession: 1100, heartbeat: 20, getStatus: 1100, 'uploadFile (foto)': 1100, 'uploadFile (terakhir)': 1600, 'getDownload (diproses)': 550, 'getDownload (ulang)': 0 }
for (const [name, max] of Object.entries(LIMITS)) check(`${name} tidak membaca seluruh tabel`, cost[name].cells <= max, `${cost[name].cells} sel`)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
const checks = results.filter(r => !r.startsWith(' ')).length
console.log(`\n${checks - fails.length}/${checks} lolos (beban)`)
process.exit(fails.length ? 1 : 0)
