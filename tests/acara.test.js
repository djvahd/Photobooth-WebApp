// Tes fitur operator dan acara di backend (gas/) dengan layanan Google tiruan: ruang Drive, cadangan harian,
// sesi per acara, batas simpan, peringatan email, dan galeri. Jalankan: npm test
const crypto = require('crypto')
const { store, ctx, gas, call, triggers } = require('./gas-mock.js')

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const err = r => (r.ok ? 'ok' : r.error.code)
const tok = () => crypto.randomBytes(24).toString('base64url')
const DAY = 24 * 3600e3
const GB = 1024 ** 3

gas.setup()
store.props.ADMIN_PASSWORD = 'tes'
let adminToken = ''
const adminLogin = () => { adminToken = call('adminLogin', { password: 'tes' }).data.adminToken }
adminLogin()
const admin = (action, body) => call(action, Object.assign({ adminToken }, body))
const ss = store.sheets.get(store.props.SPREADSHEET_ID)
const deviceToken = call('pairDevice', { code: admin('createPairingCode').data.code, name: 'Kiosk tes' }).data.deviceToken
const JPG = 'data:image/jpeg;base64,' + Buffer.from('foto').toString('base64')

// sesi lengkap seperti yang dikirim kiosk; event: nama acara, null = tanpa tema
let serial = 0
function newSession({ event = 'Wisuda', at = new Date(), photos = 2, finish = true, ...extra } = {}) {
  const s = { deviceToken, sessionId: `sesi-tes-${String(++serial).padStart(3, '0')}`, downloadToken: tok() }
  const theme = event && { name: event, tagline: '', logoId: '', colors: { accent: '#111111', bg: '#ffffff', ink: '' } }
  const made = call('createSession', { ...s, photoCount: photos, createdAt: new Date(at).toISOString(), theme, ...extra })
  if (!made.ok) throw new Error(made.error.message)
  for (let i = 0; i < photos; i++) call('uploadFile', { ...s, kind: 'photo', index: i, data: JPG })
  if (finish) call('uploadFile', { ...s, kind: 'final', data: JPG })
  return s
}

async function main() {
  const { setupSteps } = await import('../admin/js/views/setup.js')
  const { driveSpace } = await import('../admin/js/status.js')
  const step = title => setupSteps({ settings: {}, templates: [], themes: { items: [] }, status: admin('getStatus').data }).find(s => s.title === title)

  /* ---------- ruang Drive ---------- */
  {
    const set = storage => { Object.assign(store.storage, { fail: false }, storage); store.cache.delete('storage') }
    check('ruang Drive cukup → siap', step('Ruang Google Drive').state === 'ok' && step('Ruang Google Drive').text.includes('Sisa 9,0 GB dari 15,0 GB'), step('Ruang Google Drive').text)
    set({ used: 14.5 * GB })
    check('sisa di bawah 1 GB → perlu diatur', step('Ruang Google Drive').state === 'todo')
    set({ used: 16 * GB })
    check('penuh → bermasalah, sisa tidak negatif', step('Ruang Google Drive').state === 'bad' && step('Ruang Google Drive').text.includes('Sisa 0 MB'))
    set({ used: 6 * GB })
    admin('getStatus')
    store.storage.used = 15 * GB
    check('dibaca dari cache, tidak tiap 15 detik', admin('getStatus').data.storage.used === 6 * GB)
    set({ fail: true })
    check('Drive tidak terbaca → status tetap jalan', admin('getStatus').ok && admin('getStatus').data.storage === null && !step('Ruang Google Drive'))
    set({ limit: -1 })
    check('akun tanpa batas dan backend lama → langkahnya tidak tampil', admin('getStatus').data.storage === null && driveSpace(undefined) === null)
    set({ limit: 15 * GB, used: 6 * GB })
  }

  /* ---------- cadangan harian ---------- */
  {
    check('belum ada cadangan → diberi tahu caranya', step('Cadangan data').state === 'todo' && step('Cadangan data').text.includes('pasangTrigger'))
    gas.pasangTrigger(); gas.pasangTrigger()
    check('trigger tidak dipasang dua kali', triggers.filter(t => t.fn === 'cadanganHarian').length === 1)

    admin('saveSettings', { settings: { autoPrintCopies: 3, kioskPin: { salt: 'a'.repeat(32), hash: 'b'.repeat(64) } } })
    const folder = () => [...store.folders.values()].find(f => f.name === 'Cadangan')
    const copies = () => [...store.files.values()].filter(f => folder() && f.parent === folder().id)
    const live = () => copies().filter(f => !f.trashed)
    gas.cadanganHarian(); gas.cadanganHarian()
    check('sekali sehari, di folder sendiri', live().length === 1 && folder().parent === store.props.ROOT_FOLDER_ID)
    const copy = store.sheets.get(live()[0].id)
    const settings = JSON.stringify(copy.getSheetByName('Pengaturan').data)
    check('isinya semua sheet dan pengaturan', ss.sheets.every(s => JSON.stringify(copy.getSheetByName(s.name).data) === JSON.stringify(s.data)) && settings.includes('autoPrintCopies'))
    check('PIN dan password tidak ikut', !settings.includes('kioskPin') && !JSON.stringify(copy.sheets.map(s => s.data)).includes('bbbb'))
    check('spreadsheet utama tidak berubah', !ss.getSheetByName('Pengaturan'))

    // berhenti sebelum pengaturannya tersalin → dijalankan lagi melengkapi salinan yang sama
    const half = JSON.parse(store.props.BACKUPS)
    delete half[0].settings
    store.props.BACKUPS = JSON.stringify(half)
    copy.sheets.splice(copy.sheets.findIndex(s => s.name === 'Pengaturan'), 1)
    check('salinan tanpa pengaturan tidak dianggap siap', step('Cadangan data').state !== 'ok')
    gas.cadanganHarian()
    check('dijalankan lagi → dilengkapi, bukan disalin dua kali', live().length === 1 && !!copy.getSheetByName('Pengaturan') && step('Cadangan data').state === 'ok')

    // file lain di folder yang sama, milik pemilik
    const mine = store.files.get(store.props.SPREADSHEET_ID).makeCopy('Cadangan otomatis 2020-01-01', folder())
    const at = days => { ctx.__day = days; require('vm').runInContext('globalThis.__D = globalThis.__D || Date; Date = class extends __D { constructor(...a) { super(...(a.length ? a : [__D.now() + __day * 864e5])) } }', ctx) }
    for (let d = 1; d <= 9; d++) { at(d); gas.cadanganHarian() }
    require('vm').runInContext('Date = __D', ctx)
    check('disimpan 7 terakhir', live().filter(f => f !== mine).length === 7 && JSON.parse(store.props.BACKUPS).length === 7)
    check('salinan yang bukan buatan fitur ini tidak disentuh', !mine.trashed && !store.files.get(store.props.SPREADSHEET_ID).trashed)

    // catatan yang keliru menunjuk ke file lain
    const list = JSON.parse(store.props.BACKUPS)
    store.props.BACKUPS = JSON.stringify([{ id: store.props.SPREADSHEET_ID, name: 'Photobooth Database', at: list[0].at }, { id: mine.id, name: 'lain', at: list[0].at }, ...list])
    at(10); gas.cadanganHarian(); require('vm').runInContext('Date = __D', ctx)
    check('catatan keliru tidak membuang spreadsheet utama', !store.files.get(store.props.SPREADSHEET_ID).trashed && !mine.trashed)

    check('cadangan terbaru tampil siap', step('Cadangan data').state === 'ok')
    store.props.BACKUPS = JSON.stringify([{ id: 'x', name: 'x', settings: true, at: new Date(Date.now() - 3 * DAY).toISOString() }])
    check('cadangan berhenti → bermasalah', step('Cadangan data').state === 'bad')
  }

  /* ---------- isi foto untuk dibagikan ---------- */
  {
    const s = newSession()
    const get = body => call('getPhoto', { token: s.downloadToken, ...body })
    check('tamu bisa mengambil isi hasil akhir dan tiap foto', get().data.dataUrl === JPG && get({ index: 1 }).data.dataUrl === JPG, err(get()))
    check('foto di luar jumlahnya, token asing, dan index keliru ditolak',
      err(get({ index: 5 })) === 'not_found' && err(get({ token: tok() })) === 'not_found' && !get({ index: -1 }).ok && !get({ token: 'x' }).ok)
    admin('deleteSession', { sessionId: s.sessionId })
    check('sesi terhapus tidak bisa diambil lagi', err(get()) === err(call('getDownload', { token: s.downloadToken })) && !get().ok, err(get()))
  }

  /* ---------- sesi per acara, rekap, dan unduh semua ---------- */
  {
    const base = Date.parse('2026-01-01T12:10:00Z') + Math.floor((Date.now() - Date.parse('2026-01-01T12:10:00Z')) / DAY - 1) * DAY // kemarin 19.10 WIB
    const T = minutes => new Date(base + minutes * 60e3)
    const a = [newSession({ event: 'Pesta A/B', at: T(0) }), newSession({ event: 'Pesta A/B', at: T(20), photos: 3 }), newSession({ event: 'Pesta A/B', at: T(120) })]
    newSession({ event: 'Pesta A/B', at: T(130), finish: false })
    newSession({ event: null, at: T(5), photos: 1 })
    const gone = newSession({ event: 'Pesta A/B', at: T(6) })
    admin('deleteSession', { sessionId: gone.sessionId })
    admin('enqueuePrint', { sessionId: a[0].sessionId, copies: 2 })
    const jobs = admin('listPrintJobs', {}).data
    const jobId = jobs[0].id
    const done = admin('updatePrintJob', { jobId, status: 'done' })
    admin('enqueuePrint', { sessionId: a[1].sessionId, copies: 4 }) // belum dicetak

    const events = admin('listEvents').data
    const party = events.find(e => e.name === 'Pesta A/B')
    check('rekap: sesi, foto, dan yang belum lengkap; sesi terhapus tidak dihitung', party.sessions === 4 && party.photos === 9 && party.uploading === 1, JSON.stringify(party))
    check('rekap: hanya lembar yang selesai dicetak', party.prints === 2, `${party.prints} ${err(done)}`)
    check('rekap: jam tersibuk dan rentang waktu', party.busiest.sessions === 2 && party.busiest.at === T(-10).toISOString() && party.firstAt === T(0).toISOString() && party.lastAt === T(130).toISOString(), JSON.stringify(party.busiest))
    check('sesi tanpa tema jadi kelompok sendiri', events.find(e => e.name === '').sessions === 1)

    const list = body => admin('listSessions', { limit: 100, ...body }).data
    check('daftar sesi bisa disaring per acara, termasuk tanpa tema',
      list({ event: 'Pesta A/B' }).total === 4 && list({ event: 'Pesta A/B' }).items.every(s => s.event === 'Pesta A/B') && list({ event: '' }).total === 1 && list({ event: 'lain' }).total === 0)
    check('admin lama tanpa saringan → semua sesi', list().total === events.reduce((n, e) => n + e.sessions, 0))
    check('rekap hanya untuk admin', err(call('listEvents', { deviceToken })) === 'unauthorized')

    // unduhan dari halaman admin, dengan backend yang sesekali putus
    let calls = 0
    let down = () => false
    globalThis.localStorage = { getItem: () => adminToken, setItem() {}, removeItem() {} }
    globalThis.fetch = async (url, { body }) => {
      calls++
      if (down()) throw new TypeError('putus')
      return new Response(JSON.stringify(call(JSON.parse(body).action, JSON.parse(body))))
    }
    const { eventSessions, filesOf, zipFiles } = await import('../admin/js/event-zip.js')
    const files = filesOf(await eventSessions('Pesta A/B'))
    check('semua foto asli dan hasil yang sudah sampai masuk daftar', files.length === 2 + 3 + 2 + 2 + 3 && files.filter(f => f.path.endsWith('/hasil')).length === 3, files.map(f => f.path).join(' | '))
    const names = async blob => [...Buffer.from(await blob.arrayBuffer()).toString('latin1').matchAll(/PK\x01\x02.{42}([^\0]*?\.jpg)/gs)].map(m => m[1])
    const run = async (list, options) => {
      const parts = []
      const failed = await zipFiles(list, { retryMs: [0], onPart: (blob, n) => parts.push({ blob, n }), ...options })
      return { failed, parts, names: (await Promise.all(parts.map(p => names(p.blob)))).flat() }
    }
    const one = await run(files)
    check('satu ZIP berisi semua berkas tanpa nama ganda', one.parts.length === 1 && new Set(one.names).size === files.length && !one.failed.length, one.names.length)
    const split = await run(files, { partBytes: 200 })
    check('dibagi jadi beberapa bagian tanpa ada yang hilang', split.parts.length > 2 && split.parts.every((p, i) => p.n === i + 1) && new Set(split.names).size === files.length)
    calls = 0
    down = () => calls % 5 === 0
    const shaky = await run(files, { retryMs: [0, 0, 0] })
    check('koneksi sesekali putus → dicoba lagi', !shaky.failed.length && shaky.names.length === files.length)
    down = () => true
    calls = 0
    const dead = await run(files)
    check('server putus → berhenti mencoba dan semuanya bisa diambil ulang', dead.failed.length === files.length && !dead.parts.length && calls < files.length * 2, calls)
    down = () => false
    check('ambil yang gagal → lengkap', (await run(dead.failed)).names.length === files.length)
    // berkas rusak permanen di awal daftar tidak menghalangi sisanya
    const broken = Array.from({ length: 10 }, (_, i) => ({ token: files[0].token, index: 'rusak', path: `rusak-${i}` }))
    const first = await run([...broken, ...files], { retryMs: [] })
    const again = await run(first.failed, { retryMs: [] })
    check('beberapa berkas rusak → sisanya tetap didapat', again.names.length === files.length && again.failed.length === broken.length, [again.names.length, again.failed.length])
    admin('deleteSession', { sessionId: a[0].sessionId })
    const after = await run(files)
    check('sesi yang dihapus di tengah jalan dilewati, bukan gagal', !after.failed.length && after.names.length === files.length - 3)
    check('unduhan dibatalkan → tidak ada ZIP separuh jadi', !(await run(files, { alive: () => false })).parts.length)
  }

  /* ---------- batas simpan foto ---------- */
  {
    const vm = require('vm')
    const setDays = retentionDays => admin('saveSettings', { settings: { retentionDays } })
    const later = days => vm.runInContext(`var __R = __R || Date; Date = class extends __R { constructor(...a) { a.length ? super(...a) : super(__R.now() + ${days * DAY}) } static now() { return __R.now() + ${days * DAY} } }`, ctx)
    const s = newSession({ event: 'Lama' })
    const pending = newSession({ event: 'Lama', finish: false })
    const down = () => call('getDownload', { token: s.downloadToken }).data
    const beat = () => call('heartbeat', { deviceToken }).data.config
    const kept = () => admin('listSessions', { event: 'Lama' }).data.total

    check('bawaan mati: tamu tidak diberi batas, daftarnya kosong', admin('getSettings').data.retentionDays === 0 && down().expiresAt === '' && beat().retentionDays === 0)
    later(5000)
    check('mati → tidak ada yang lewat batas walau bertahun-tahun', admin('listExpired').data.total === 0 && admin('listExpired').data.nextAt === null)
    later(0)
    check('batas terlalu pendek atau aneh ditolak', !setDays(3).ok && !setDays(-1).ok && !setDays('x').ok && admin('getSettings').data.retentionDays === 0)

    later(40)
    adminLogin()
    check('batas dipasang → sesi lama dihitung dari sekarang, bukan langsung habis', setDays(30).ok && admin('listExpired').data.total === 0)
    const left = (Date.parse(down().expiresAt) - Date.now()) / DAY
    check('tamu melihat tanggalnya walau jawabannya dari cache', Math.abs(left - 70) < 0.01 && beat().retentionDays === 30, left)
    admin('saveSettings', { settings: { autoPrint: false } })
    check('admin lama menyimpan pengaturan lain → batas tidak berubah', admin('getSettings').data.retentionDays === 30 && Math.abs((Date.parse(down().expiresAt) - Date.now()) / DAY - 70) < 0.01)

    later(69); adminLogin()
    check('sehari sebelum batas → belum masuk daftar, tanggal berikutnya disebut', admin('listExpired').data.total === 0 && !!admin('listExpired').data.nextAt)
    later(71); adminLogin()
    const list = admin('listExpired').data
    check('lewat batas → masuk daftar, yang belum lengkap tidak', list.items.some(i => i.id === s.sessionId) && !list.items.some(i => i.id === pending.sessionId) && list.items.every(i => i.status === 'complete'))
    check('membuka daftar tidak menghapus apa pun', kept() === 2 && down().status === 'complete')
    check('daftar hanya untuk admin', err(call('listExpired', { deviceToken })) === 'unauthorized')
    setDays(0)
    check('batas dimatikan → daftar kosong lagi', admin('listExpired').data.total === 0 && down().expiresAt === '')
    later(0); adminLogin()
  }

  /* ---------- email peringatan ---------- */
  {
    const vm = require('vm')
    const HOUR = 3600e3
    let now = Date.now()
    const start = now
    ctx.__t = () => now
    vm.runInContext('Date = class extends __R { constructor(...a) { a.length ? super(...a) : super(__t()) } static now() { return __t() } }', ctx)
    const wait = ms => { now += ms; if (now - start > HOUR) adminLogin() }
    const beat = () => call('heartbeat', { deviceToken })
    const station = () => admin('heartbeat', { info: { printStation: true } })
    const run = () => { store.mails.length = 0; gas.cekPeringatan(); return store.mails }
    const ADDRESS = 'operator@contoh.test'
    const setMail = alertEmail => admin('saveSettings', { settings: { alertEmail } })

    beat(); wait(20 * 60e3)
    check('alamat kosong → tidak ada email', run().length === 0 && admin('getSettings').data.alertEmail === '')
    check('alamat aneh atau lebih dari satu ditolak', !setMail('bukan-email').ok && !setMail('a@b.co, c@d.co').ok && !setMail('Nama <a@b.co>').ok)
    setMail(ADDRESS)
    admin('listPrintJobs', { limit: 100 }).data.filter(j => j.status === 'queued').forEach(j => admin('updatePrintJob', { jobId: j.id, status: 'cancelled' }))
    const first = run().slice()
    check('kiosk diam lebih dari 10 menit → satu email', first.length === 1 && first[0].to === ADDRESS && first[0].body.includes('Kiosk tes'), first[0] && first[0].body)
    wait(2 * HOUR)
    check('kejadian yang sama tidak dikirim lagi', run().length === 0)
    beat()
    check('kiosk kembali → tidak ada email', run().length === 0)
    wait(15 * 60e3)
    check('terputus lagi → email baru', run().length === 1)

    beat()
    const s = newSession({ event: 'Email', at: new Date(now) })
    admin('enqueuePrint', { sessionId: s.sessionId, copies: 1 })
    wait(15 * 60e3); beat()
    check('belum 1 jam sejak email terakhir → ditahan', run().length === 0)
    wait(50 * 60e3); beat()
    const late = run().slice()
    check('setelah 1 jam, masalah yang masih ada baru dikirim', late.length === 1 && late[0].body.includes('menunggu dicetak'), late[0] && late[0].body)
    wait(61 * 60e3); beat(); station()
    const job = admin('listPrintJobs', { limit: 100 }).data.find(j => j.status === 'queued')
    admin('updatePrintJob', { jobId: job.id, status: 'failed', error: 'x' })
    const failed = run().slice()
    check('cetakan gagal → email, tanpa link atau token tamu', failed.length === 1 && failed[0].body.includes('1 cetakan gagal') && !failed[0].body.includes(s.downloadToken) && !failed[0].body.includes('http'))
    admin('saveSettings', { settings: { printerEnabled: false } })
    wait(61 * 60e3); beat()
    check('printer tidak dipakai → masalah cetak diabaikan', run().length === 0)

    let count = 4 // yang sudah terkirim di atas
    for (let i = 0; i < 12; i++) { beat(); wait(65 * 60e3); count += run().length }
    check('paling banyak 6 email dalam 24 jam', JSON.parse(store.props.ALERTS).sent.length === 6 && count === 6, count)

    wait(25 * HOUR); adminLogin()
    check('email percobaan terkirim dan ikut dihitung', admin('testAlert').ok && JSON.parse(store.props.ALERTS).tests.length === 1)
    store.mailDown = true
    beat(); wait(20 * 60e3)
    run()
    check('gagal kirim → dicoba lagi nanti, dan alamatnya tidak masuk log', !JSON.parse(store.props.ALERTS).seen.length && err(admin('testAlert')) === 'email_failed' && store.logs.length > 0 && !JSON.stringify(store.logs).includes(ADDRESS), store.logs.length)
    store.mailDown = false
    wait(61 * 60e3)
    check('kiriman berikutnya berhasil', run().length === 1)
    check('alamat tidak dibagikan ke kiosk atau tamu', !JSON.stringify(beat()).includes(ADDRESS) && !JSON.stringify(call('getDownload', { token: s.downloadToken })).includes(ADDRESS))
    check('halaman Pengaturan tahu pemeriksanya jalan', !!admin('getSettings').data.alertCheckedAt)
    check('email percobaan hanya untuk admin', err(call('testAlert', { deviceToken })) === 'unauthorized')
    gas.izinkanEmail()
    setMail('')
    beat(); wait(HOUR * 2)
    check('alamat dikosongkan → berhenti', run().length === 0)
    vm.runInContext('Date = __R', ctx); adminLogin()
  }

  /* ---------- pilihan bahasa Inggris ---------- */
  {
    const beat = () => call('heartbeat', { deviceToken }).data.config
    const s = newSession({ event: 'Bahasa' })
    const down = () => call('getDownload', { token: s.downloadToken }).data
    check('bawaan mati di admin, kiosk, dan halaman unduh', admin('getSettings').data.english === false && beat().english === false && down().english === false)
    admin('saveSettings', { settings: { english: true } })
    check('menyala tanpa menunggu cache sesi', beat().english === true && down().english === true)
    admin('saveSettings', { settings: { autoPrint: true } })
    check('admin lama menyimpan pengaturan lain → tidak berubah', admin('getSettings').data.english === true)
    admin('saveSettings', { settings: { english: false } })
  }

  /* ---------- galeri layar besar ---------- */
  {
    const theme = name => admin('saveTheme', { name, tagline: '', colors: { accent: '#111111', bg: '#ffffff', ink: '' } }).data.id
    const ids = { a: theme('Galeri A'), b: theme('Galeri B') }
    admin('activateTheme', { themeId: ids.a })
    const set = gallery => admin('saveSettings', { settings: { gallery } }).data
    const get = key => { store.cache.delete('gallery'); return call('getGallery', { key }) }
    const fileOf = s => admin('getSession', { sessionId: s.sessionId }).data.final.id
    const shown = key => get(key).data.photos.map(p => p.id)
    const yes = newSession({ event: 'Galeri A', gallery: true })
    const no = newSession({ event: 'Galeri A' })
    const sly = newSession({ event: 'Galeri A', gallery: 'true' })
    const other = newSession({ event: 'Galeri B', gallery: true })
    const old = newSession({ event: 'Galeri A', gallery: true, at: new Date(Date.now() - 2 * DAY) })
    const part = newSession({ event: 'Galeri A', gallery: true, finish: false })

    const off = admin('getSettings').data
    check('bawaan mati: tidak ada kunci, dan kunci kosong ditolak', off.gallery === false && off.galleryKey === '' && !get('').ok && err(get('0'.repeat(32))) === 'not_found')
    check('kiosk tahu galeri mati', call('heartbeat', { deviceToken }).data.config.gallery === false)
    const { galleryKey } = set(true)
    check('dinyalakan → hanya sesi lengkap yang disetujui, acara ini, 24 jam terakhir', JSON.stringify(shown(galleryKey)) === JSON.stringify([fileOf(yes)]), shown(galleryKey).length)
    const raw = JSON.stringify(get(galleryKey))
    check('isi galeri tidak membawa token, ID sesi, atau foto satuan', [yes, no, sly, other, old, part].every(s => !raw.includes(s.downloadToken) && !raw.includes(s.sessionId)))
    check('kunci salah ditolak, dan kiosk tidak menerima kuncinya', err(get('f'.repeat(32))) === 'not_found' && !JSON.stringify(call('heartbeat', { deviceToken }).data).includes(galleryKey) && call('heartbeat', { deviceToken }).data.config.gallery === true)
    check('menyimpan pengaturan lain tidak mengganti link', admin('saveSettings', { settings: { autoPrint: false } }).data.galleryKey === galleryKey && set(true).galleryKey === galleryKey)
    check('kiosk lama tanpa kolom persetujuan → tidak tampil', admin('getSession', { sessionId: no.sessionId }).data.gallery === false)

    get(galleryKey)
    check('hanya admin yang bisa mengeluarkan foto', !call('hideFromGallery', { sessionId: yes.sessionId, deviceToken }).ok)
    call('getGallery', { key: galleryKey }) // masuk cache
    admin('hideFromGallery', { sessionId: yes.sessionId })
    check('dikeluarkan admin → langsung hilang, fotonya tetap ada', call('getGallery', { key: galleryKey }).data.photos.length === 0 && call('getDownload', { token: yes.downloadToken }).data.status === 'complete')
    const again = newSession({ event: 'Galeri A', gallery: true })
    check('kiosk mengirim ulang sesi → persetujuan tidak berubah', call('createSession', { ...again, photoCount: 2, gallery: false }).ok && shown(galleryKey).length === 1)
    admin('deleteSession', { sessionId: again.sessionId })
    check('sesi dihapus → hilang dari galeri', call('getGallery', { key: galleryKey }).data.photos.length === 0)
    admin('activateTheme', { themeId: ids.b })
    check('acara berganti → isinya ikut acara baru', JSON.stringify(shown(galleryKey)) === JSON.stringify([fileOf(other)]))
    call('getGallery', { key: galleryKey })
    set(false)
    check('dimatikan → link mati saat itu juga', err(call('getGallery', { key: galleryKey })) === 'not_found')
    check('dinyalakan lagi → link baru', set(true).galleryKey !== galleryKey && err(get(galleryKey)) === 'not_found')
    set(false)

    const { pickPage } = await import('../galeri/pages.js')
    const strip = (id, last = 0) => ({ id, aspect: 0.35, last })
    check('layar diisi sebanyak yang muat', pickPage(['a', 'b', 'c', 'd', 'e'].map(id => strip(id)), 1.5, 0.05).join() === 'a,b,c')
    check('foto baru didahulukan, lalu yang paling lama tidak tampil', pickPage([strip('baru'), strip('x', 3), strip('y', 1), strip('z', 2)], 1.1, 0.03).join() === 'baru,y')
    check('foto yang lebih lebar dari layar tetap tampil sendirian', pickPage([{ id: 'lebar', aspect: 3, last: 0 }, strip('a')], 1.5, 0.05).join() === 'lebar')
    check('tanpa foto → kosong', pickPage([], 1.5, 0.05).length === 0)
  }

  check('tulisan Sheets selalu di-flush sebelum lock dilepas', store.unsafeReleases === 0)
}

main().catch(e => check('tes selesai tanpa error', false, e.stack)).then(() => {
  console.log(results.join('\n'))
  const fails = results.filter(r => r.startsWith('FAIL'))
  console.log(`\n${results.length - fails.length}/${results.length} lolos`)
  process.exit(fails.length ? 1 : 0)
})
