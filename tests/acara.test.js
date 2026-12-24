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
const adminToken = call('adminLogin', { password: 'tes' }).data.adminToken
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
    store.props.BACKUPS = JSON.stringify([{ id: 'x', name: 'x', at: new Date(Date.now() - 3 * DAY).toISOString() }])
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

  check('tulisan Sheets selalu di-flush sebelum lock dilepas', store.unsafeReleases === 0)
}

main().catch(e => check('tes selesai tanpa error', false, e.stack)).then(() => {
  console.log(results.join('\n'))
  const fails = results.filter(r => r.startsWith('FAIL'))
  console.log(`\n${results.length - fails.length}/${results.length} lolos`)
  process.exit(fails.length ? 1 : 0)
})
