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
const cost = {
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

check('jumlah di getStatus benar', status.sessions.total === SESSIONS + 1 && status.sessions.uploading === 0 && status.printQueue.queued === SESSIONS + 1 && status.printQueue.failed === 0)
// satu kolom berisi 501 baris ditambah satu baris hasil; lebih dari ini berarti seluruh tabel ikut terbaca
const LIMITS = { heartbeat: 20, getStatus: 1100, 'uploadFile (foto)': 1100, 'uploadFile (terakhir)': 1600, 'getDownload (diproses)': 550, 'getDownload (ulang)': 0 }
for (const [name, max] of Object.entries(LIMITS)) check(`${name} tidak membaca seluruh tabel`, cost[name].cells <= max, `${cost[name].cells} sel`)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
const checks = results.filter(r => !r.startsWith(' ')).length
console.log(`\n${checks - fails.length}/${checks} lolos (beban)`)
process.exit(fails.length ? 1 : 0)
