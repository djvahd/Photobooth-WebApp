// Tes backend GAS dengan layanan Google tiruan (in-memory). Jalankan: npm test
const crypto = require('crypto')
const { store, driveRoot, makeFolder, makeFile, ctx, gas, call, triggers, useFakeClock, setCopyCost } = require('./gas-mock.js')

/* ---------- helpers ---------- */
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const err = r => (r.ok ? 'ok' : r.error.code)
const jpg = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg').toString('base64')
// kerangka PNG: tanda tangan + potongan (panjang, jenis, isi, CRC)
const chunk = (type, size) => Buffer.concat([Buffer.from([0, 0, 0, size]), Buffer.from(type), Buffer.alloc(size + 4)])
const pngParts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', 13), chunk('IDAT', 200), chunk('IEND', 0)]
const pngUrl = (...parts) => 'data:image/png;base64,' + Buffer.concat(parts).toString('base64')
const png = pngUrl(...pngParts)
const fakePng = 'data:image/png;base64,' + Buffer.from('fake-png').toString('base64')
// kerangka MP4: kotak (panjang, jenis, isi)
const box = (type, size) => Buffer.concat([Buffer.from([0, 0, 0, size + 8]), Buffer.from(type), Buffer.alloc(size, 200)])
const mp4Parts = [box('ftyp', 16), box('moov', 100), box('moof', 40), box('mdat', 200)]
const mp4Url = (...parts) => 'data:video/mp4;base64,' + Buffer.concat(parts).toString('base64')
const mp4 = mp4Url(...mp4Parts)
const tok = () => crypto.randomBytes(24).toString('base64url')

/* ---------- 1. setup ---------- */
gas.setup()
check('setup membuat properti', ['ROOT_FOLDER_ID', 'SESSIONS_FOLDER_ID', 'FRAMES_FOLDER_ID', 'SPREADSHEET_ID'].every(k => store.props[k]))
check('setup memperingatkan ADMIN_PASSWORD kosong', store.logs.some(l => l.includes('ADMIN_PASSWORD belum diisi')))
const ss = store.sheets.get(store.props.SPREADSHEET_ID)
check('sheet dibuat + Sheet1 dihapus', ss.sheets.map(s => s.name).join(',') === 'Sessions,PrintJobs,Devices,Templates,Themes', ss.sheets.map(s => s.name).join(','))
const propsBefore = JSON.stringify(store.props); gas.setup()
check('setup ulang tidak membuat duplikat', JSON.stringify(store.props) === propsBefore && store.sheets.size === 1)
check('login sebelum password diisi → not_configured', err(call('adminLogin', { password: 'x' })) === 'not_configured')
store.props.ADMIN_PASSWORD = 'rahasia-admin'

/* ---------- 2. admin login ---------- */
check('doGet ping', JSON.parse(gas.doGet().text).data.version === '2.0.0')
check('action tak dikenal', err(call('hapusSemua')) === 'unknown_action')
check('body bukan JSON', JSON.parse(gas.doPost({ postData: { contents: '{oops' } }).text).error.code === 'bad_request')
check('password salah', err(call('adminLogin', { password: 'salah' })) === 'invalid_password')
const login = call('adminLogin', { password: 'rahasia-admin' })
const A = login.data.adminToken
check('password benar → token', login.ok && /^[0-9a-f]{64}$/.test(A))
check('admin action tanpa token → unauthorized', err(call('listSessions')) === 'unauthorized')

/* ---------- 3. pairing kiosk ---------- */
const code = call('createPairingCode', { adminToken: A }).data.code
check('kode pairing 6 digit', /^\d{6}$/.test(code))
const pair = call('pairDevice', { code, name: 'Kiosk Utama' })
const K = pair.data.deviceToken
check('pairing berhasil', pair.ok && /^[0-9a-f]{64}$/.test(K) && pair.data.name === 'Kiosk Utama')
check('kode pairing hanya sekali pakai', err(call('pairDevice', { code })) === 'invalid_code')
check('token kiosk tidak disimpan mentah', !JSON.stringify(ss.getSheetByName('Devices').data).includes(K))
const code2 = call('createPairingCode', { adminToken: A }).data.code
const K2 = call('pairDevice', { code: code2, name: 'Kiosk 2' }).data.deviceToken
check('kiosk tidak bisa action admin', err(call('listSessions', { deviceToken: K })) === 'unauthorized')

const editorCode = gas.buatKodePairing()
check('buatKodePairing dari editor → kode bisa dipakai', /^\d{6}$/.test(editorCode) && call('pairDevice', { code: editorCode, name: 'Dari editor' }).ok)

/* ---------- 4. template ---------- */
const badTpl = call('saveTemplate', { adminToken: A, name: 'X', config: { width: 1000, height: 1500, slots: [{ x: 900, y: 0, w: 200, h: 100 }] } })
check('slot keluar batas ditolak', err(badTpl) === 'invalid_input', badTpl.error && badTpl.error.message)
const tpl = call('saveTemplate', { adminToken: A, name: 'Strip 3', frameData: png, config: { width: 1080, height: 3240, outputWidth: 1080, slots: [{ x: 75, y: 575, w: 930, h: 619 }, { x: 75, y: 1290, w: 930, h: 619 }, { x: 75, y: 2005, w: 930, h: 619 }] } })
check('simpan template + frame', tpl.ok && tpl.data.hasFrame && tpl.data.config.frameLayer === 'above', JSON.stringify(tpl.error || ''))
const tplOff = call('saveTemplate', { adminToken: A, name: 'Nonaktif', active: false, config: { width: 500, height: 500, slots: [{ x: 0, y: 0, w: 500, h: 500 }] } })
check('kiosk hanya lihat template aktif', call('listTemplates', { deviceToken: K }).data.length === 1 && call('listTemplates', { adminToken: A }).data.length === 2)
const frame = call('getFrame', { deviceToken: K, templateId: tpl.data.id })
check('getFrame → data URL base64', frame.ok && frame.data.dataUrl === png)
check('kiosk tidak bisa ambil frame nonaktif', err(call('getFrame', { deviceToken: K, templateId: tplOff.data.id })) === 'not_found')
const oldFrameId = [...store.files.values()].find(f => f.name === tpl.data.id + '.png').id
call('saveTemplate', { adminToken: A, id: tpl.data.id, name: 'Strip 3 v2', frameData: png, config: tpl.data.config })
check('ganti frame → file lama dibuang', store.files.get(oldFrameId).trashed)
check('kiosk tidak bisa simpan template', err(call('saveTemplate', { deviceToken: K, name: 'x', config: tpl.data.config })) === 'unauthorized')
const frameErr = frameData => err(call('saveTemplate', { adminToken: A, name: 'Rusak', frameData, config: tpl.data.config }))
check('PNG frame terpotong atau palsu ditolak', frameErr(pngUrl(Buffer.concat(pngParts).subarray(0, 120))) === 'invalid_input' && frameErr(pngUrl(...pngParts.slice(0, 3))) === 'invalid_input' && frameErr(fakePng) === 'invalid_input')
const delTpl = call('deleteTemplate', { adminToken: A, templateId: tplOff.data.id })
check('hapus template', delTpl.ok && call('listTemplates', { adminToken: A }).data.length === 1)

/* ---------- 5. sesi & upload ---------- */
const S1 = 'S20261006-abcdef12', T1 = tok()
// Kemarin 20:00 UTC = hari ini 03:00 WIB: tanggal folder harus ikut WIB, bukan UTC.
// Relatif terhadap hari ini karena backend menolak createdAt yang selisihnya > 7 hari.
const todayUtc = new Date().toISOString().slice(0, 10)
const s1CreatedAt = new Date(Date.parse(todayUtc) - 4 * 3600e3).toISOString()
const cs = call('createSession', { deviceToken: K, sessionId: S1, downloadToken: T1, templateId: tpl.data.id, photoCount: 3, createdAt: s1CreatedAt })
check('createSession', cs.ok && cs.data.status === 'uploading', JSON.stringify(cs.error || ''))
check('createSession diulang (idempoten)', call('createSession', { deviceToken: K, sessionId: S1, downloadToken: T1, templateId: tpl.data.id, photoCount: 3 }).ok && ss.getSheetByName('Sessions').getLastRow() === 2)
check('ID sesi dipakai kiosk lain → conflict', err(call('createSession', { deviceToken: K2, sessionId: S1, downloadToken: tok(), photoCount: 3 })) === 'conflict')
check('sessionId tidak valid', err(call('createSession', { deviceToken: K, sessionId: 'a/b', downloadToken: tok(), photoCount: 3 })) === 'invalid_input')
check('download sebelum upload → processing', call('getDownload', { token: T1 }).data.status === 'processing')
check('upload ke sesi kiosk lain → forbidden', err(call('uploadFile', { deviceToken: K2, sessionId: S1, kind: 'photo', index: 0, data: jpg })) === 'forbidden')
check('index di luar jumlah foto', err(call('uploadFile', { deviceToken: K, sessionId: S1, kind: 'photo', index: 3, data: jpg })) === 'invalid_input')
check('foto harus JPEG', err(call('uploadFile', { deviceToken: K, sessionId: S1, kind: 'photo', index: 0, data: png })) === 'invalid_input')
for (let i = 0; i < 3; i++) call('uploadFile', { deviceToken: K, sessionId: S1, kind: 'photo', index: i, data: jpg })
const dup = call('uploadFile', { deviceToken: K, sessionId: S1, kind: 'photo', index: 1, data: jpg })
check('upload ulang foto sama → alreadyUploaded', dup.ok && dup.data.alreadyUploaded)
const mid = call('getDownload', { token: T1 }).data
check('download saat final belum ada → processing 3/4', mid.status === 'processing' && mid.received === 3 && mid.expected === 4)
const fin = call('uploadFile', { deviceToken: K, sessionId: S1, kind: 'final', data: png })
check('upload final → complete', fin.ok && fin.data.status === 'complete')
const dl = call('getDownload', { token: T1 }).data
check('download complete: 3 foto + final', dl.status === 'complete' && dl.photos.length === 3 && /thumbnail\?id=/.test(dl.final.thumb))
check('URL gambar: small w400, medium w1080, view w2000 (cetak)', /sz=w400$/.test(dl.final.small) && /sz=w1080$/.test(dl.final.medium) && /sz=w2000$/.test(dl.final.view))
check('download complete di-cache (jawaban kedua sama)', store.cache.has('dl_' + T1) && JSON.stringify(call('getDownload', { token: T1 }).data) === JSON.stringify(dl))
const sessFolder = store.folders.get(store.files.get(dl.final.id).parent)
check('folder per tanggal (WIB) + nama file', store.folders.get(sessFolder.parent).name === todayUtc && [...store.files.values()].filter(f => f.parent === sessFolder.id).map(f => f.name).sort().join(',') === 'final.png,photo-1.jpg,photo-2.jpg,photo-3.jpg')
check('file di-share publik (view)', store.files.get(dl.final.id).sharing === 'ANYONE_WITH_LINK:VIEW')
check('token download palsu → processing (tidak bocor)', call('getDownload', { token: tok() }).data.status === 'processing')
check('tanggal disimpan sebagai teks', typeof ss.getSheetByName('Sessions').data[1][1] === 'string')

/* ---------- 6. print ---------- */
const S2 = 'S20261006-incomplete', T2 = tok()
call('createSession', { deviceToken: K, sessionId: S2, downloadToken: T2, photoCount: 1 })
check('download processing tidak di-cache', call('getDownload', { token: T2 }).data.status === 'processing' && !store.cache.has('dl_' + T2))
check('print sesi belum selesai → not_ready', err(call('enqueuePrint', { adminToken: A, sessionId: S2 })) === 'not_ready')
const job = call('enqueuePrint', { adminToken: A, sessionId: S1, copies: 2 })
check('enqueuePrint', job.ok && job.data.status === 'queued' && job.data.copies === 2)
const queued = call('listPrintJobs', { adminToken: A, status: 'queued' }).data
check('listPrintJobs berisi URL final', queued.length === 1 && queued[0].final && queued[0].final.view)
check('status print tidak dikenal', err(call('updatePrintJob', { adminToken: A, jobId: job.data.id, status: 'meledak' })) === 'invalid_input')
const failed = call('updatePrintJob', { adminToken: A, jobId: job.data.id, status: 'failed', error: 'Printer offline' })
check('job gagal menyimpan pesan error', failed.data.status === 'failed' && failed.data.error === 'Printer offline')
call('updatePrintJob', { adminToken: A, jobId: job.data.id, status: 'queued' })
const done = call('updatePrintJob', { adminToken: A, jobId: job.data.id, status: 'done' })
check('cetak ulang → done, error dibersihkan', done.data.status === 'done' && done.data.error === '')

/* ---------- 7. auto print ---------- */
call('saveSettings', { adminToken: A, settings: { autoPrint: true, autoPrintCopies: 1 } })
const S3 = 'S20261006-autoprint', T3 = tok()
call('createSession', { deviceToken: K, sessionId: S3, downloadToken: T3, photoCount: 1 })
call('uploadFile', { deviceToken: K, sessionId: S3, kind: 'photo', index: 0, data: jpg })
call('uploadFile', { deviceToken: K, sessionId: S3, kind: 'final', data: png })
call('uploadFile', { deviceToken: K, sessionId: S3, kind: 'final', data: png })
const autoJobs = call('listPrintJobs', { adminToken: A, status: 'queued' }).data.filter(j => j.sessionId === S3)
check('auto print → tepat 1 job (tidak dobel saat upload diulang)', autoJobs.length === 1)
// waktu review habis: tamu tidak menekan Simpan, jadi foto disimpan tanpa dicetak
const S4 = 'S20261006-ditinggal'
call('createSession', { deviceToken: K, sessionId: S4, downloadToken: tok(), photoCount: 1 })
call('uploadFile', { deviceToken: K, sessionId: S4, kind: 'final', data: png, autoPrint: false })
const left = call('uploadFile', { deviceToken: K, sessionId: S4, kind: 'photo', index: 0, data: jpg, autoPrint: false })
check('sesi yang ditinggalkan: tersimpan, tanpa cetak otomatis', left.data.status === 'complete' && !call('listPrintJobs', { adminToken: A }).data.some(j => j.sessionId === S4))
check('operator tetap bisa mencetaknya', call('enqueuePrint', { adminToken: A, sessionId: S4 }).ok)
call('listPrintJobs', { adminToken: A }).data.filter(j => j.sessionId === S4).forEach(j => call('updatePrintJob', { adminToken: A, jobId: j.id, status: 'cancelled' }))
check('getSettings', call('getSettings', { adminToken: A }).data.autoPrint === true)

/* ---------- 8. admin list & status ---------- */
const list = call('listSessions', { adminToken: A }).data
check('listSessions: previews = 3 URL small untuk slideshow', list.items.find(s => s.id === S1).previews.length === 3 && list.items.find(s => s.id === S1).previews.every(u => /sz=w400$/.test(u)))
check('listSessions + hitungan print', list.total === 4 && list.items.find(s => s.id === S1).prints.done === 1)
{
  const s = 'sesi-tertahan-1'
  const token = 'tertahan'.repeat(4)
  call('createSession', { deviceToken: K, sessionId: s, downloadToken: token, photoCount: 3 })
  for (const index of [0, 2]) call('uploadFile', { deviceToken: K, sessionId: s, kind: 'photo', index, data: jpg })
  const { items, total } = call('listSessions', { adminToken: A, status: 'uploading' }).data
  const got = items.find(x => x.id === s)
  check('sesi tertahan: hanya yang belum lengkap, dengan foto yang kurang', items.length === total && items.every(x => x.status === 'uploading') && got.missingPhotos.join() === '2' && got.final === null && got.updatedAt >= got.createdAt)
  check('sesi lengkap tidak kekurangan foto', call('getSession', { adminToken: A, sessionId: S1 }).data.missingPhotos.length === 0)
  call('uploadFile', { deviceToken: K, sessionId: s, kind: 'photo', index: 1, data: jpg })
  call('uploadFile', { deviceToken: K, sessionId: s, kind: 'final', data: jpg, autoPrint: false })
}
{
  const day = date => call('getDayFolder', { adminToken: A, date }).data
  const all = call('listSessions', { adminToken: A, limit: 200 }).data.items
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10) // zona waktu script tiruan
  const folder = [...store.folders.values()].find(f => f.name === today)
  const folders = store.folders.size
  const got = day(today)
  check('folder per tanggal: alamat dan jumlah sesinya', got.url === folder.getUrl() && got.total === all.filter(s => new Date(Date.parse(s.createdAt) + 7 * 3600e3).toISOString().startsWith(today)).length && got.uploading === all.filter(s => s.status === 'uploading').length, JSON.stringify(got))
  check('folder per tanggal: tanggal kosong tidak membuat folder', day('2001-01-01').url === null && day('2001-01-01').total === 0 && store.folders.size === folders)
  check('folder per tanggal: hanya admin, tanggal diperiksa', err(call('getDayFolder', { deviceToken: K, date: today })) === 'unauthorized' && err(call('getDayFolder', { adminToken: A, date: '../x' })) === 'invalid_input')
  check('folder per tanggal: folder tidak dibagikan', !folder.sharing)
}
check('listSessions filter query', call('listSessions', { adminToken: A, query: 'autoprint' }).data.total === 1)
check('getSession detail', call('getSession', { adminToken: A, sessionId: S1 }).data.photos.length === 3)
call('heartbeat', { deviceToken: K, info: { pendingUploads: 0 } })
call('heartbeat', { adminToken: A, info: { printer: 'ready' } })
const st = call('getStatus', { adminToken: A }).data
check('getStatus: heartbeat kiosk & admin + antrian', st.admin.info.printer === 'ready' && st.devices.find(d => d.name === 'Kiosk Utama').heartbeat && st.printQueue.queued === 1)

/* ---------- permintaan coba lagi upload ---------- */
{
  const kiosks = call('listDevices', { adminToken: A }).data
  const id = kiosks.find(d => d.name === 'Kiosk Utama').id
  const asked = token => call('heartbeat', { deviceToken: token }).data.config.retryUploads
  check('tanpa permintaan → kosong', asked(K) === '')
  const r = call('retryUploads', { adminToken: A, deviceId: id })
  check('permintaan coba lagi sampai ke kiosk yang dituju saja', r.ok && asked(K) === r.data.requestedAt && asked(K2) === '')
  check('coba lagi hanya untuk admin dan perangkat yang ada', err(call('retryUploads', { deviceToken: K, deviceId: id })) === 'unauthorized' && err(call('retryUploads', { adminToken: A, deviceId: 'dev-tidak-ada' })) === 'not_found')
}
/* ---------- 9. cabut perangkat ---------- */
const devId = call('listDevices', { adminToken: A }).data.find(d => d.name === 'Kiosk 2').id
call('revokeDevice', { adminToken: A, deviceId: devId })
check('kiosk dicabut → unauthorized', err(call('listTemplates', { deviceToken: K2 })) === 'unauthorized')
check('kiosk lain tetap jalan', call('listTemplates', { deviceToken: K }).ok)

/* ---------- 10. brute force & logout ---------- */
for (let i = 0; i < 10; i++) call('adminLogin', { password: 'tebak' + i })
check('10x salah → locked', err(call('adminLogin', { password: 'rahasia-admin' })) === 'locked')
store.cache.delete('login_fails')
call('adminLogout', { adminToken: A })
check('logout → token tidak berlaku', err(call('listSessions', { adminToken: A })) === 'unauthorized')

/* ---------- 11. migrasi ---------- */
const legacy = makeFolder('Legacy Root', driveRoot)
store.props.LEGACY_FOLDER_ID = legacy.id
const mk = (name, files) => { const f = makeFolder(name, legacy); files.forEach(n => makeFile({ name: n, bytes: [1], mime: 'image/jpeg' }, f)); return f }
mk('#ab12c-6-1-2026-10:00:00', ['photo2.jpg', 'photo1.jpg', 'photo3.jpg', 'final.png'])
mk('#zz99x-7-1-2026-11:00:00', ['photo1.jpg'])
makeFile({ name: '_printQueue.json', bytes: [1], mime: 'text/plain' }, legacy)

// waktu habis di tengah sesi (tiap salinan "150 dtk", batas 240 dtk → putus di file ke-3)
const sessionsSheet = ss.getSheetByName('Sessions')
const rowsBefore = sessionsSheet.getLastRow()
const foldersBefore = new Set(store.folders.keys())
useFakeClock(true)
setCopyCost(150000)
const mt = gas.migrateLegacySessions()
setCopyCost(0)
useFakeClock(false)
const partial = [...store.folders.values()].filter(f => !foldersBefore.has(f.id) && f.name.startsWith('legacy-'))
check('waktu habis di tengah sesi → berhenti, belum dicatat', mt.done === false && mt.migrated === 0 && sessionsSheet.getLastRow() === rowsBefore)
check('salinan setengah jadi dibuang', partial.length === 1 && partial[0].trashed)
check('putaran berikutnya dijadwalkan otomatis', triggers.length === 1 && triggers[0].fn === 'migrateLegacySessions')

// sisa folder dari eksekusi yang mati mendadak (mis. "Exceeded maximum execution time")
const dayFolder = [...store.folders.values()].find(f => f.name === '2026-01-15' && !f.trashed)
const orphan = makeFolder('legacy-sisa-crash-abc123', dayFolder)
makeFile({ name: 'photo1.jpg', bytes: [1], mime: 'image/jpeg' }, orphan)

const m1 = gas.migrateLegacySessions()
const m2 = gas.migrateLegacySessions()
check('migrasi 2 sesi, putaran kedua dilewati', m1.done && m1.migrated === 2 && m2.migrated === 0 && m2.skipped === 2, JSON.stringify([m1, m2]))
check('folder sisa crash dibersihkan', orphan.trashed)
check('jadwal otomatis dihapus setelah selesai', triggers.length === 0)
const st2 = gas.statusMigrasi()
check('statusMigrasi: 2 dari 2', st2.total === 2 && st2.done === 2 && st2.scheduled === false)
const A2 = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
const legacySessions = call('listSessions', { adminToken: A2, query: 'legacy' }).data.items
const full = legacySessions.find(s => s.status === 'complete')
check('sesi lama: complete + 3 foto + bisa didownload', full && full.uploadedPhotos === 3 && call('getDownload', { token: full.downloadToken }).data.status === 'complete')
check('sesi lama tanpa final → incomplete', legacySessions.some(s => s.status === 'incomplete'))
const fullDetail = call('getSession', { adminToken: A2, sessionId: full.id }).data
check('urutan foto lama dipertahankan', fullDetail.photos.map(p => store.files.get(p.id).name).join(',') === 'photo1.jpg,photo2.jpg,photo3.jpg')
check('file lama tidak dihapus (disalin)', [...store.files.values()].filter(f => f.parent && store.folders.get(f.parent) && store.folders.get(f.parent).parent === legacy.id && !f.trashed).length === 5)

{
  const state = () => JSON.stringify([...store.files.values()].map(f => [f.id, f.name, f.parent, f.trashed, f.sharing])) + store.folders.size + JSON.stringify(ss.sheets.map(s => s.data))
  const before = state()
  const clean = gas.laporanMigrasi()
  check('laporan migrasi: semua salinan sama', clean.done && clean.checked === 2 && clean.different.length === 0, JSON.stringify(clean))
  check('laporan migrasi: tidak mengubah apa pun', state() === before)

  const copy = store.files.get(fullDetail.photos[1].id)
  copy.trashed = true
  const small = store.files.get(fullDetail.photos[0].id)
  const { bytes } = small
  small.bytes = []
  mk('#baru-belum-pindah', ['photo1.jpg'])
  const bad = gas.laporanMigrasi().different
  const text = JSON.stringify(bad)
  check('laporan migrasi: menyebut yang hilang, beda ukuran, dan belum dipindahkan', bad.length === 2 && bad.some(l => l.before === 4 && l.after === 3)
    && text.includes('tidak ada di salinan: photo1.jpg (1 byte), photo2.jpg (1 byte)') && text.includes('hanya ada di salinan: photo1.jpg (0 byte)') && text.includes('belum dipindahkan'), text)
  const migratedRow = ss.getSheetByName('Sessions').data.find(r => r[0] === full.id)
  const oldStatus = migratedRow[3]
  migratedRow[3] = 'deleted'
  check('laporan migrasi: sesi yang dihapus admin tidak dihitung berbeda', gas.laporanMigrasi().different.map(l => l.problems.join()).join() === 'belum dipindahkan')
  migratedRow[3] = oldStatus
  copy.trashed = false
  small.bytes = bytes

  useFakeClock(true)
  let part
  let rounds = 0
  let checked = 0
  for (const f of store.folders.values()) { f.realGetFiles = f.getFiles; f.getFiles = function () { ctx.__clock.t += 150 * 1000; return this.realGetFiles() } }
  do { part = gas.laporanMigrasi(); checked += part.checked; rounds++ } while (!part.done && rounds < 20)
  for (const f of store.folders.values()) f.getFiles = f.realGetFiles
  useFakeClock(false)
  check('laporan migrasi: dilanjutkan setelah waktu habis', part.done && rounds > 1 && checked === 3, `${rounds} putaran, ${checked} folder`)
}

/* ---------- 12. error internal tidak membocorkan detail ---------- */
const orig = ctx.DriveApp.getFolderById
ctx.DriveApp.getFolderById = () => { throw new Error('Drive meledak: detail rahasia') }
const r4 = call('createSession', { deviceToken: K, sessionId: 'S20261006-crash000', downloadToken: tok(), photoCount: 1 })
ctx.DriveApp.getFolderById = orig
check('error tak terduga → "internal" tanpa detail', err(r4) === 'internal' && !JSON.stringify(r4).includes('rahasia'))

/* ---------- cetak: tidak terlewat & tidak ganda ---------- */
{
  const adminToken = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const { code } = call('createPairingCode', { adminToken }).data
  const deviceToken = call('pairDevice', { code }).data.deviceToken
  call('saveSettings', { adminToken, settings: { autoPrint: true, autoPrintCopies: 1 } })
  const newSession = sessionId => {
    call('createSession', { deviceToken, sessionId, downloadToken: tok(), photoCount: 1 })
    call('uploadFile', { deviceToken, sessionId, kind: 'photo', index: 0, data: jpg })
  }
  const jobsOf = id => call('listPrintJobs', { adminToken, limit: 500 }).data.filter(j => j.sessionId === id)
  const getScriptLock = ctx.LockService.getScriptLock
  const lockOnlyFirst = n => { let used = 0; ctx.LockService.getScriptLock = () => ({ tryLock: () => ++used <= n, releaseLock: () => {} }) }

  // server sibuk tepat setelah sesi dinyatakan lengkap
  newSession('cetak-sibuk1')
  lockOnlyFirst(1)
  call('uploadFile', { deviceToken, sessionId: 'cetak-sibuk1', kind: 'final', data: jpg })
  ctx.LockService.getScriptLock = getScriptLock
  call('uploadFile', { deviceToken, sessionId: 'cetak-sibuk1', kind: 'final', data: jpg })
  check('server sibuk saat sesi lengkap → tetap tepat 1 job cetak', jobsOf('cetak-sibuk1').length === 1, String(jobsOf('cetak-sibuk1').length))

  // lock tidak didapat sama sekali → file yang belum tercatat dibuang, upload ulang berhasil
  newSession('cetak-sibuk2')
  const live = () => [...store.files.values()].filter(f => f.name === 'final.jpg' && !f.trashed).length
  const before = live()
  lockOnlyFirst(0)
  const busy = call('uploadFile', { deviceToken, sessionId: 'cetak-sibuk2', kind: 'final', data: jpg })
  ctx.LockService.getScriptLock = getScriptLock
  check('server sibuk → error busy, file yatim dibuang', err(busy) === 'busy' && live() === before)
  check('upload ulang setelah sibuk → lengkap', call('uploadFile', { deviceToken, sessionId: 'cetak-sibuk2', kind: 'final', data: jpg }).data.status === 'complete')

  // dua stasiun cetak mengambil job yang sama
  const jobId = jobsOf('cetak-sibuk2')[0].id
  const claim = () => call('updatePrintJob', { adminToken, jobId, status: 'printing', expect: 'queued' })
  const claims = [claim(), claim()]
  check('job yang sama hanya bisa diambil satu stasiun', claims[0].ok && err(claims[1]) === 'conflict')
  check('tanpa expect (admin versi lama) tetap jalan', call('updatePrintJob', { adminToken, jobId, status: 'done' }).ok)

  // upload terakhir masuk persis di antara pembacaan dua sheet oleh stasiun cetak
  newSession('cetak-selip1')
  const sheets = ['Sessions', 'PrintJobs'].map(n => ss.getSheetByName(n))
  const originals = sheets.map(s => s.getLastRow)
  let reads = 0
  sheets.forEach((s, i) => {
    s.getLastRow = function () {
      if (++reads === 2) call('uploadFile', { deviceToken, sessionId: 'cetak-selip1', kind: 'final', data: jpg })
      return originals[i].call(this)
    }
  })
  const seen = call('listPrintJobs', { adminToken, status: 'queued' }).data
  sheets.forEach((s, i) => { s.getLastRow = originals[i] })
  check('job cetak tidak pernah terlihat tanpa foto final', seen.every(j => j.final) && jobsOf('cetak-selip1').length === 1)
  check('umur job dihitung di server', jobsOf('cetak-sibuk1')[0].ageMs >= 0)

  // riwayat: yang terbaru tidak boleh terpotong batas
  const newest = call('listPrintJobs', { adminToken, limit: 1, newest: true }).data
  const all = call('listPrintJobs', { adminToken, limit: 500 }).data
  check('newest → job terbaru', newest.length === 1 && newest[0].createdAt === all[all.length - 1].createdAt)

  for (let i = 0; i < 10; i++) call('adminLogin', { password: 'salah' })
  const locked = err(call('adminLogin', { password: 'rahasia-admin' }))
  gas.bukaKunciLogin()
  check('bukaKunciLogin dari editor → bisa login lagi', locked === 'locked' && call('adminLogin', { password: 'rahasia-admin' }).ok)
  call('saveSettings', { adminToken, settings: { autoPrint: false, autoPrintCopies: 1 } })
}
/* ---------- saklar printer ---------- */
{
  const adminToken = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const deviceToken = call('pairDevice', { code: call('createPairingCode', { adminToken }).data.code }).data.deviceToken
  const save = settings => call('saveSettings', { adminToken, settings }).data
  const jobs = () => call('listPrintJobs', { adminToken, limit: 500 }).data
  const set = (jobId, status) => call('updatePrintJob', { adminToken, jobId, status })
  const config = () => call('heartbeat', { deviceToken, info: {} }).data.config
  const session = sessionId => {
    call('createSession', { deviceToken, sessionId, downloadToken: tok(), photoCount: 1 })
    call('uploadFile', { deviceToken, sessionId, kind: 'photo', index: 0, data: jpg })
    return call('uploadFile', { deviceToken, sessionId, kind: 'final', data: jpg })
  }
  check('printer menyala secara bawaan', call('getSettings', { adminToken }).data.printerEnabled === true && call('getStatus', { adminToken }).data.printerEnabled === true)
  save({ autoPrint: true, autoPrintCopies: 2 })
  check('kiosk tahu cetak otomatis menyala', config().autoPrint === true)
  jobs().filter(j => j.status === 'queued' || j.status === 'printing').forEach(j => set(j.id, 'done'))
  const [a, b, c] = [1, 2, 3].map(() => call('enqueuePrint', { adminToken, sessionId: S1 }).data.id)
  set(c, 'printing')

  const off = save({ printerEnabled: false })
  const statusOf = id => jobs().find(j => j.id === id).status
  check('dimatikan → job yang menunggu dibatalkan dan dihitung', off.cancelledJobs === 2 && statusOf(a) === 'cancelled' && statusOf(b) === 'cancelled')
  check('pengaturan lain tidak ikut berubah', off.autoPrint === true && off.autoPrintCopies === 2)
  check('admin versi lama tidak menyalakan printer lagi', save({ autoPrint: true, autoPrintCopies: 1 }).printerEnabled === false)
  check('kiosk tidak menyebut cetak', config().autoPrint === false)
  check('cetak manual ditolak', err(call('enqueuePrint', { adminToken, sessionId: S1 })) === 'printer_off')
  check('cetak ulang ditolak', err(set(a, 'queued')) === 'printer_off' && err(set(a, 'printing')) === 'printer_off')
  const total = jobs().length
  check('sesi tetap lengkap tanpa job cetak', session('saklar-mati1').data.status === 'complete' && jobs().length === total)

  save({ printerEnabled: true })
  check('dinyalakan lagi → tidak ada yang tercetak mendadak', !jobs().some(j => j.status === 'queued' || j.status === 'printing') && statusOf(c) === 'failed')
  check('laporan cetak yang terlambat tetap diterima', set(c, 'done').ok)
  session('saklar-nyala')
  check('cetak otomatis jalan lagi', jobs().filter(j => j.sessionId === 'saklar-nyala' && j.status === 'queued').length === 1)
  check('getSettings tetap khusus admin', err(call('getSettings', { deviceToken })) === 'unauthorized')
  save({ autoPrint: false, autoPrintCopies: 1 })
}
/* ---------- tema acara ---------- */
{
  const adminToken = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const deviceToken = call('pairDevice', { code: call('createPairingCode', { adminToken }).data.code }).data.deviceToken
  const admin = (action, body) => call(action, Object.assign({ adminToken }, body))
  const image = (mime, ...head) => `data:${mime};base64,` + Buffer.concat([Buffer.from(head), Buffer.alloc(20)]).toString('base64')
  const realPng = image('image/png', 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
  const colors = { accent: '#1D4ED8', bg: '#ffffff', ink: '' }
  const kioskTheme = () => call('heartbeat', { deviceToken, info: {} }).data.config.theme

  // spreadsheet yang dibuat sebelum ada tema: tanpa setup ulang
  ss.sheets = ss.sheets.filter(s => s.name !== 'Themes')
  check('tanpa sheet Themes semua tetap jalan', admin('listThemes').data.items.length === 0 && kioskTheme() === null && admin('getStatus').data.theme === null)

  const t1 = admin('saveTheme', { name: 'Wisuda', tagline: 'Selamat!', colors, logoData: realPng })
  check('tema disimpan, warna dirapikan', t1.ok && t1.data.colors.accent === '#1d4ed8' && !!t1.data.logoId, JSON.stringify(t1.error || ''))
  check('belum diaktifkan → kiosk tetap standar', kioskTheme() === null)
  check('warna ngawur ditolak', err(admin('saveTheme', { name: 'x', colors: { accent: 'red;}', bg: '#fff' } })) === 'invalid_input')
  check('nama wajib', err(admin('saveTheme', { colors })) === 'invalid_input')
  const logo = logoData => err(admin('saveTheme', { name: 'x', colors, logoData }))
  check('logo SVG ditolak', logo('data:image/svg+xml;base64,' + Buffer.from('<svg/>').toString('base64')) === 'invalid_input')
  check('isi file tidak cocok dengan jenisnya → ditolak', logo(fakePng) === 'invalid_input' && logo(image('image/webp', 0xff, 0xd8, 0xff)) === 'invalid_input')
  check('logo tanpa jenis ditolak', logo(realPng.split(',')[1]) === 'invalid_input')
  check('JPG dan WebP diterima', logo(image('image/jpeg', 0xff, 0xd8, 0xff)) === 'ok' && logo(image('image/webp', 0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50)) === 'ok')
  check('logo terlalu besar ditolak', logo('data:image/png;base64,' + Buffer.alloc(600 * 1024).toString('base64')) === 'too_large')
  admin('listThemes').data.items.filter(t => t.name === 'x').forEach(t => admin('deleteTheme', { themeId: t.id }))
  check('kiosk tidak bisa mengubah tema', ['saveTheme', 'deleteTheme', 'activateTheme', 'listThemes'].every(a => err(call(a, { deviceToken, name: 'x', colors, themeId: t1.data.id })) === 'unauthorized'))

  admin('activateTheme', { themeId: t1.data.id })
  check('diaktifkan → sampai ke kiosk dan admin', kioskTheme().name === 'Wisuda' && admin('getStatus').data.theme.id === t1.data.id)
  check('logo sebagai data URL untuk kiosk', call('getThemeLogo', { deviceToken, themeId: t1.data.id }).data.dataUrl === realPng)
  check('tema tidak dikenal tidak bisa diaktifkan', err(admin('activateTheme', { themeId: 'tema-palsu' })) === 'not_found' && admin('listThemes').data.activeId === t1.data.id)

  // sesi menyimpan temanya sendiri
  const make = (sessionId, extra) => {
    const downloadToken = tok()
    call('createSession', Object.assign({ deviceToken, sessionId, downloadToken, photoCount: 1 }, extra))
    call('uploadFile', { deviceToken, sessionId, kind: 'photo', index: 0, data: jpg })
    call('uploadFile', { deviceToken, sessionId, kind: 'final', data: jpg })
    return () => { store.cache.delete('dl_' + downloadToken); return call('getDownload', { token: downloadToken }).data }
  }
  const oldKiosk = make('tema-lama1')
  const sent = make('tema-kirim1', { theme: { name: 'Acara Kemarin', tagline: '', logoId: 'abc', colors, lain: '<script>' } })
  const none = make('tema-tanpa1', { theme: null })
  const broken = make('tema-rusak1', { theme: { name: 5, colors: 'x' } })
  check('kiosk versi lama → tema aktif', oldKiosk().theme.name === 'Wisuda' && /thumbnail/.test(oldKiosk().theme.logo.small))
  check('tema yang dilihat tamu didahulukan', sent().theme.name === 'Acara Kemarin' && !('lain' in sent().theme))
  check('kiosk tampil standar → halaman unduh standar', none().theme === null)
  check('tema rusak tidak menahan foto', broken().status === 'complete')

  // frame ikut tema
  const config = { width: 500, height: 500, slots: [{ x: 0, y: 0, w: 500, h: 500 }] }
  const f = ['A', 'B'].map(name => admin('saveTemplate', { name, config }).data)
  const setActive = (t, active) => admin('saveTemplate', { id: t.id, name: t.name, config, active })
  const kioskFrames = () => call('listTemplates', { deviceToken }).data.map(t => t.name)
  const everything = kioskFrames().length
  const old = t1.data.logoId
  const t2 = admin('saveTheme', { id: t1.data.id, name: 'Reuni', colors, templateIds: [f[0].id] })
  check('ubah tema tanpa mengirim logo → logo tetap', t2.data.logoId === old && t2.data.tagline === '')
  check('kiosk hanya melihat frame tema', kioskFrames().join() === 'A' && admin('listTemplates').data.length > 1)
  check('QR acara lama tidak ikut berubah', oldKiosk().theme.name === 'Wisuda')
  setActive(f[0], false)
  check('frame tema dinonaktifkan → pakai frame aktif lain, operator diberi tahu', kioskFrames().length === everything - 1 && admin('getStatus').data.themeFramesMissing === true)
  setActive(f[0], true)
  check('frame aktif lagi → kembali ke frame tema', kioskFrames().join() === 'A' && admin('getStatus').data.themeFramesMissing === false)
  admin('deleteTemplate', { templateId: f[0].id })
  check('frame tema dihapus → kiosk tidak kosong', kioskFrames().length > 0 && admin('getStatus').data.themeFramesMissing === true)

  admin('deleteTheme', { themeId: t1.data.id })
  check('tema aktif dihapus → tampilan standar', kioskTheme() === null && admin('listThemes').data.activeId === '')
  check('logo sesi lama tidak ikut terbuang', !store.files.get(old).trashed)
  const t3 = admin('saveTheme', { name: 'Tiga', colors, logoData: realPng }).data
  check('logo bisa dilepas', admin('saveTheme', { id: t3.id, name: 'Tiga', colors, removeLogo: true }).data.logoId === '')

  // filter dan gaya siap pakai per tema
  admin('activateTheme', { themeId: t3.id })
  const none3 = { filters: [], styles: [], fisheye: false, stickers: false }
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
  check('tema tanpa pengaturan filter → kosong', same(kioskTheme().options, none3))
  const options = { filters: ['asli', 'bw'], styles: ['koran'], fisheye: true, stickers: true }
  const save3 = body => admin('saveTheme', Object.assign({ id: t3.id, name: 'Tiga', colors }, body))
  check('filter dan gaya sampai ke kiosk', same(save3({ options: Object.assign({ lain: 1 }, options) }).data.options, options) && same(kioskTheme().options, options))
  check('admin versi lama tidak menghapus pengaturan filter', same(save3({ tagline: 'baru' }).data.options, options))
  check('nama filter ngawur ditolak', err(save3({ options: { filters: ['<b>'] } })) === 'invalid_input' && err(save3({ options: { styles: [5] } })) === 'invalid_input')
  check('bentuk pengaturan ngawur tidak merusak tema', same(save3({ options: { filters: 'bw', styles: null, fisheye: 'ya', stickers: 1 } }).data.options, none3))
  save3({ templateIds: ['sudah-dihapus'], options })
  check('frame hilang tapi gaya ada → operator tidak perlu diperingatkan', admin('getStatus').data.themeFramesMissing === false)

  // sheet Themes dari backend versi 4, belum punya kolom options
  const sheet = ss.getSheetByName('Themes')
  const columns = sheet.getRange(1, 1, 1, 8).getValues()[0]
  sheet.getRange(1, 8, sheet.getLastRow(), 1).setValues(Array.from({ length: sheet.getLastRow() }, () => ['']))
  check('kolom baru ditambahkan sendiri saat tema disimpan', columns[7] === 'options' && same(kioskTheme().options, none3)
    && same(save3({ options }).data.options, options) && sheet.getRange(1, 8, 1, 1).getValues()[0][0] === 'options' && kioskTheme().name === 'Tiga')
  check('kembali ke tampilan standar', admin('activateTheme', { themeId: '' }).ok && kioskTheme() === null)
}
/* ---------- dua admin mengubah data yang sama ---------- */
{
  const token = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const admin = (action, body) => call(action, Object.assign({ adminToken: token }, body))
  const config = { width: 500, height: 500, slots: [{ x: 0, y: 0, w: 500, h: 500 }] }
  const colors = { accent: '#111111', bg: '#ffffff' }
  const pause = () => { const t = Date.now(); while (Date.now() - t < 3); } // versi = waktu simpan
  for (const [action, list, base] of [
    ['saveTemplate', () => admin('listTemplates').data, { name: 'Awal', config }],
    ['saveTheme', () => admin('listThemes').data.items, { name: 'Awal', colors }]
  ]) {
    const opened = admin(action, base).data // dibuka admin A dan B bersamaan
    const save = body => admin(action, Object.assign({}, base, { id: opened.id }, body))
    const name = () => list().find(x => x.id === opened.id).name
    pause()
    const first = save({ name: 'Admin A', baseVersion: opened.version })
    pause()
    const files = store.files.size
    check(`${action}: simpanan kedua dari versi lama ditolak`, first.ok && err(save({ name: 'Admin B', baseVersion: opened.version, frameData: png })) === 'conflict' && name() === 'Admin A' && store.files.size === files)
    check(`${action}: versi terbaru boleh menyimpan`, save({ name: 'Admin A2', baseVersion: first.data.version }).ok)
    check(`${action}: menimpa dan admin versi lama (tanpa baseVersion) tetap bisa`, save({ name: 'Admin B' }).ok && name() === 'Admin B')
  }
}

/* ---------- admin menghapus sesi ---------- */
{
  const adminToken = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const admin = (action, body) => call(action, Object.assign({ adminToken }, body))
  const s = { deviceToken: K, sessionId: 'sesi-dihapus-1', downloadToken: tok() }
  const put = (kind, index) => call('uploadFile', Object.assign({ kind, index, data: jpg }, s))
  const create = () => call('createSession', Object.assign({ photoCount: 2 }, s))
  const jobs = () => admin('listPrintJobs', { limit: 500 }).data.filter(j => j.sessionId === s.sessionId)
  create(); put('final'); put('photo', 0); put('photo', 1)
  const row = () => ss.getSheetByName('Sessions').data.find(r => r[0] === s.sessionId)
  const files = [...store.files.values()].filter(f => f.parent === row()[7])
  for (let i = 0; i < 3; i++) admin('enqueuePrint', { sessionId: s.sessionId })
  const [printing, failed] = jobs()
  admin('updatePrintJob', { jobId: printing.id, status: 'printing' })
  admin('updatePrintJob', { jobId: failed.id, status: 'failed', error: 'macet' })
  const open = () => call('getDownload', { token: s.downloadToken })
  check('sebelum dihapus: link jalan dan tersimpan di cache', open().data.status === 'complete' && store.cache.has('dl_' + s.downloadToken))
  const cached = store.cache.get('dl_' + s.downloadToken)
  const total = admin('listSessions').data.total
  const statusTotal = admin('getStatus').data.sessions.total

  check('hapus sesi hanya untuk admin', err(call('deleteSession', s)) === 'unauthorized' && err(admin('deleteSession', { sessionId: 'tidak-ada-1' })) === 'not_found')
  const { getFolderById } = ctx.DriveApp
  ctx.DriveApp.getFolderById = () => { throw new Error('Drive sibuk') }
  const half = admin('deleteSession', { sessionId: s.sessionId })
  ctx.DriveApp.getFolderById = getFolderById
  const listed = () => admin('listSessions', { query: s.sessionId }).data.items.map(i => i.status).join()
  check('Drive gagal → tetap di daftar admin supaya bisa diselesaikan', listed() === 'deleting' && admin('getSession', { sessionId: s.sessionId }).data.status === 'deleting')
  const stopped = [err(admin('enqueuePrint', { sessionId: s.sessionId })), put('photo', 0).data.status, admin('getStatus').data.sessions.total]
  check('penghapusan belum tuntas → tidak bisa dicetak, diisi, atau dihitung lagi', stopped.join() === ['not_found', 'complete', statusTotal - 1].join(), stopped.join())
  check('Drive gagal → link sudah mati, dan bisa diulang', err(half) === 'drive_failed' && err(open()) === 'deleted' && admin('deleteSession', { sessionId: s.sessionId }).ok)
  check('file tidak lagi publik dan foldernya di sampah', files.length === 3 && files.every(f => f.sharing === 'PRIVATE:VIEW') && store.folders.get(row()[7]).trashed)
  store.cache.set('dl_' + s.downloadToken, cached) // jawaban lama yang masuk cache tepat saat sesinya dihapus
  check('link mati walau jawaban lamanya ada di cache', err(open()) === 'deleted')
  store.cache.clear()
  check('link tetap mati setelah cache kosong', err(open()) === 'deleted')

  const adminToken2 = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const again = (action, body) => call(action, Object.assign({ adminToken: adminToken2 }, body))
  const after = again('listPrintJobs', { limit: 500 }).data.filter(j => j.sessionId === s.sessionId)
  check('semua job cetaknya dibatalkan, tanpa gambar', after.length >= 3 && after.every(j => j.status === 'cancelled' && j.final === null))
  check('tidak bisa dicetak lagi', err(again('updatePrintJob', { jobId: failed.id, status: 'queued' })) === 'not_found' && err(again('enqueuePrint', { sessionId: s.sessionId })) === 'not_found')
  check('hilang dari daftar, hitungan, dan detail', again('listSessions').data.total === total - 1 && again('getStatus').data.sessions.total === statusTotal - 1 && err(again('getSession', { sessionId: s.sessionId })) === 'not_found')

  const count = store.files.size
  const replies = [create(), put('final'), put('photo', 0)]
  check('kiosk mengirim lagi → dijawab lengkap, tidak ada yang disimpan', replies.every(r => r.ok) && replies[2].data.status === 'complete' && store.files.size === count && row()[3] === 'deleted')

  const late = { deviceToken: K, sessionId: 'sesi-dihapus-2', downloadToken: tok() }
  call('createSession', Object.assign({ photoCount: 1 }, late))
  const folder = store.folders.get(ss.getSheetByName('Sessions').data.find(r => r[0] === late.sessionId)[7])
  const { createFile } = folder
  let file
  folder.createFile = function (blob) { file = createFile.call(this, blob); again('deleteSession', { sessionId: late.sessionId }); return file }
  const reply = call('uploadFile', Object.assign({ kind: 'photo', index: 0, data: jpg }, late))
  check('dihapus saat file sedang dikirim → filenya ikut dibuang', reply.data.status === 'complete' && file.trashed && file.sharing === 'PRIVATE:VIEW')

  // pemilik mengosongkan sampah Drive sebelum penghapusannya tuntas
  const gone = { deviceToken: K, sessionId: 'sesi-dihapus-3', downloadToken: tok() }
  call('createSession', Object.assign({ photoCount: 1 }, gone))
  call('uploadFile', Object.assign({ kind: 'final', data: jpg }, gone))
  const goneRow = () => ss.getSheetByName('Sessions').data.find(r => r[0] === gone.sessionId)
  store.folders.delete(goneRow()[7])
  check('folder hilang tapi fotonya masih ada → belum dianggap terhapus', err(again('deleteSession', { sessionId: gone.sessionId })) === 'drive_failed' && goneRow()[3] === 'deleting')
  const recovering = { deviceToken: K, sessionId: 'sesi-dihapus-4', downloadToken: tok() }
  call('createSession', Object.assign({ photoCount: 1 }, recovering))
  call('uploadFile', Object.assign({ kind: 'final', data: jpg }, recovering))
  const recoveringRow = ss.getSheetByName('Sessions').data.find(r => r[0] === recovering.sessionId)
  const drive = { folder: ctx.DriveApp.getFolderById, file: ctx.DriveApp.getFileById }
  let down = true // Drive pulih tepat setelah berkas terakhir gagal dibuka
  ctx.DriveApp.getFolderById = id => { if (down) throw new Error('Drive sibuk'); return drive.folder(id) }
  ctx.DriveApp.getFileById = id => { if (down) { down = false; throw new Error('Drive sibuk') } return drive.file(id) }
  const early = err(again('deleteSession', { sessionId: recovering.sessionId }))
  ctx.DriveApp.getFolderById = drive.folder
  ctx.DriveApp.getFileById = drive.file
  check('Drive pulih di tengah pemeriksaan → foto yang masih publik tidak dianggap terhapus', early === 'drive_failed' && recoveringRow[3] === 'deleting', early)
  store.files.delete(goneRow()[10])
  const { getFolderById: openFolder } = ctx.DriveApp
  ctx.DriveApp.getFolderById = () => { throw new Error('Drive sibuk') }
  check('Drive mati → belum dianggap terhapus', err(again('deleteSession', { sessionId: gone.sessionId })) === 'drive_failed' && goneRow()[3] === 'deleting')
  ctx.DriveApp.getFolderById = openFolder
  check('semua berkasnya sudah tidak ada → penghapusan bisa dituntaskan', again('deleteSession', { sessionId: gone.sessionId }).ok && goneRow()[3] === 'deleted')
}

/* ---------- live photo ---------- */
{
  store.cache.clear()
  const adminToken = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  const admin = (action, body) => call(action, Object.assign({ adminToken }, body))
  const { deviceToken } = call('pairDevice', { code: admin('createPairingCode').data.code, name: 'Kiosk live' }).data
  const make = (id, extra) => {
    const s = { deviceToken, sessionId: id, downloadToken: tok() }
    call('createSession', Object.assign({ photoCount: 2 }, extra, s))
    const put = (kind, index, data = kind === 'video' ? mp4 : jpg) => call('uploadFile', Object.assign({ kind, index, data }, s))
    return Object.assign(s, { put, open: () => call('getDownload', { token: s.downloadToken }).data, row: () => ss.getSheetByName('Sessions').data.find(r => r[0] === id) })
  }
  const jobs = id => admin('listPrintJobs', { limit: 500 }).data.filter(j => j.sessionId === id).length
  admin('saveSettings', { settings: { printerEnabled: true, autoPrint: true } })

  const s = make('sesi-live-1', { videoCount: 2 })
  check('live photo lebih dulu dari foto: status tidak berubah', s.put('video', 0).data.status === 'uploading' && s.open().status === 'processing' && s.open().received === 0)
  s.put('photo', 0); s.put('photo', 1)
  check('sesi lengkap tanpa menunggu live photo', s.put('final').data.status === 'complete')
  const early = s.open()
  check('halaman unduh: live photo yang sudah ada, dan jumlah yang menyusul', !!early.videos[0].download && early.videos[1] === null && early.videosPending === 1)
  const again = s.put('video', 0)
  check('live photo dikirim ulang → tidak disimpan dua kali', again.data.alreadyUploaded && [...store.files.values()].filter(f => f.name === 'live-1.mp4' && !f.trashed).length === 1)
  const stale = store.cache.get('dl_' + s.downloadToken)
  const printed = jobs(s.sessionId)
  check('live photo terakhir → tetap lengkap', s.put('video', 1).data.status === 'complete')
  check('live photo tidak membuat cetakan baru', printed === 1 && jobs(s.sessionId) === 1)
  store.cache.set('dl_' + s.downloadToken, stale) // jawaban lama yang baru masuk cache setelah videonya tercatat
  check('live photo yang menyusul tetap terlihat walau jawaban lama di-cache', s.open().videos.every(Boolean) && s.open().videosPending === 0)
  check('isi live photo utuh, dan hanya lewat token', call('getVideo', { token: s.downloadToken, index: 1 }).data.dataUrl === mp4 && err(call('getVideo', { token: tok(), index: 1 })) === 'not_found' && err(call('getVideo', { token: s.downloadToken, index: 5 })) === 'not_found')
  check('detail admin menyebut live photo', admin('getSession', { sessionId: s.sessionId }).data.videos.every(Boolean))

  const bad = (data, index = 0) => err(make('sesi-live-' + tok().replace(/[\W_]/g, 'x').slice(0, 8), { videoCount: 1 }).put('video', index, data))
  check('bukan MP4 utuh → ditolak', [jpg, mp4.replace('video/mp4', 'image/jpeg'), mp4Url(Buffer.concat(mp4Parts).subarray(0, 300)), mp4Url(mp4Parts[0], mp4Parts[1]), mp4Url(...mp4Parts.slice(1)), 'data:video/mp4;base64,' + jpg.split(',')[1]].every(d => bad(d) === 'invalid_input'))
  check('live photo terlalu besar → ditolak', bad('data:video/mp4;base64,' + Buffer.alloc(4 * 1024 * 1024 + 1).toString('base64')) === 'too_large')
  check('live photo untuk foto yang tidak ada → ditolak', bad(mp4, 2) === 'invalid_input')

  const old = make('sesi-live-lama') // kiosk versi lama: tanpa videoCount
  old.put('photo', 0); old.put('photo', 1); old.put('final')
  check('sesi tanpa live photo', old.open().videos.every(v => v === null) && old.open().videosPending === 0 && old.row()[13] === '')
  old.row().length = 13 // baris dari sebelum kolom ini ada
  store.cache.clear()
  check('baris lama tanpa kolom live photo tetap terbaca', old.open().status === 'complete')

  for (const f of store.files.values()) if (f.bytes) f.created = new Date(Date.now() - 2 * 3600e3)
  check('live photo tidak dilaporkan sebagai file yatim', !gas.laporanFileYatim().orphans.some(o => /sesi-live-1\/live-/.test(o.path)))

  const token2 = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
  call('deleteSession', { adminToken: token2, sessionId: s.sessionId })
  check('hapus sesi menutup live photo juga', [...store.files.values()].filter(f => /^live-/.test(f.name) && f.parent === s.row()[7]).every(f => f.sharing === 'PRIVATE:VIEW') && err(call('getVideo', { token: s.downloadToken, index: 0 })) === 'deleted')
  check('live photo untuk sesi yang dihapus → dijawab selesai', s.put('video', 1).data.alreadyUploaded === true)

  const beat = () => call('heartbeat', { deviceToken }).data.config.livePhoto
  const on = beat()
  call('saveSettings', { adminToken: token2, settings: { livePhoto: false } })
  const off = beat()
  call('saveSettings', { adminToken: token2, settings: { autoPrint: false } }) // admin versi lama
  check('saklar live photo: menyala secara bawaan, dan admin lama tidak mengubahnya', on === true && off === false && beat() === false)
}

/* ---------- laporan file yatim ---------- */
{
  const old = f => { f.created = new Date(Date.now() - 2 * 3600e3); return f }
  const put = (folder, name) => old(makeFile({ name, bytes: [1, 2, 3], mime: 'image/jpeg' }, folder))
  const byName = (name, parent) => [...store.folders.values()].find(f => f.name === name && f.parent === parent)
  const sessionsFolder = store.folders.get(store.props.SESSIONS_FOLDER_ID)
  const framesFolder = store.folders.get(store.props.FRAMES_FOLDER_ID)
  for (const f of store.files.values()) if (f.bytes) old(f)
  gas.laporanFileYatim() // sisa dari tes-tes di atas
  const before = gas.laporanFileYatim()
  check('laporan yatim: file yang dipakai sesi, frame, dan tema tidak ikut', before.done && before.checked > before.orphans.length
    && !before.orphans.some(o => /\/photo-\d+\.jpg$/.test(o.path) && ss.getSheetByName('Sessions').data.some(r => String(r[9]).includes(o.url.split('/').pop()))))

  const day = sessionsFolder.createFolder('2026-02-01')
  const a = put(day.createFolder('sesi-tanpa-baris'), 'photo-1.jpg')
  put(framesFolder, 'tpl-hilang.png')
  put(day, 'sampah.jpg').trashed = true
  makeFile({ name: 'baru.jpg', bytes: [1], mime: 'image/jpeg' }, day) // mungkin sedang diunggah
  const snapshot = () => JSON.stringify([...store.files.values()].map(f => [f.id, f.name, f.parent, f.trashed, f.sharing])) + store.folders.size + JSON.stringify(ss.sheets.map(s => s.data))
  const state = snapshot()
  const report = gas.laporanFileYatim()
  const extra = report.orphans.map(o => o.path).filter(p => !before.orphans.some(o => o.path === p))
  check('laporan yatim: menemukan sisa file, melewati sampah dan file baru', extra.sort().join() === 'Frames/tpl-hilang.png,Sessions/2026-02-01/sesi-tanpa-baris/photo-1.jpg', extra.join())
  check('laporan yatim: tidak mengubah file, folder, atau Sheets', snapshot() === state && !a.trashed)

  // waktu habis di tengah jalan: putaran berikutnya melanjutkan, tanpa ada yang terlewat atau dobel
  useFakeClock(true)
  const found = []
  let rounds = 0
  for (const f of store.folders.values()) { f.realGetFiles = f.getFiles; f.getFiles = function () { ctx.__clock.t += 90 * 1000; return this.realGetFiles() } }
  ctx.__clock.t = Date.now()
  let part
  do { part = gas.laporanFileYatim(); found.push(...part.orphans.map(o => o.path)); rounds++ } while (!part.done && rounds < 100)
  for (const f of store.folders.values()) f.getFiles = f.realGetFiles
  useFakeClock(false)
  check('laporan yatim: dilanjutkan setelah waktu habis', part.done && rounds > 2 && found.sort().join() === report.orphans.map(o => o.path).sort().join(), `${rounds} putaran, ${found.length} file`)
}
check('tulisan Sheets selalu di-flush sebelum lock dilepas', store.unsafeReleases === 0, String(store.unsafeReleases))

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos`)
process.exit(fails.length ? 1 : 0)
