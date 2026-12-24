// Tes antrean upload kiosk (kiosk/js/uploader.js) terhadap kode gas/ di layanan tiruan.
import { createRequire } from 'node:module'
const { store, gas, call } = createRequire(import.meta.url)('./gas-mock.js')

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 1500) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(10) }
  return false
}

/* ---------- browser tiruan ---------- */
const ls = new Map()
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) }
globalThis.window = { addEventListener() {} }
globalThis.setInterval = () => 0 // cek berkala tiap 60 dtk tidak dibutuhkan di sini

let refuses = () => false // simpanan tertentu tidak muat
const broken = new Set() // sessionId yang datanya rusak di disk
const loads = { all: 0, cursor: 0 }
const stores = { outbox: new Map(), kv: new Map() }
globalThis.indexedDB = {
  open() {
    const req = {}
    const db = {
      transaction() {
        let pending = null
        const tx = {
          objectStore: name => ({
            put: (v, k) => { if (refuses(v)) { tx.error = new Error('penuh'); return {} } stores[name].set(k ?? v.sessionId, structuredClone(v)); return {} },
            get: k => {
              if (broken.has(k)) tx.error = new Error('Failed to read large IndexedDB value')
              return { result: structuredClone(stores[name].get(k)) }
            },
            getAllKeys: () => ({ result: [...stores[name].keys()] }),
            getAll: () => (loads.all++, { result: [...stores[name].values()].map(v => structuredClone(v)) }),
            openCursor: () => {
              const req = {}
              if (broken.size) tx.error = new Error('Failed to read large IndexedDB value')
              const values = [...stores[name].values()]
              const next = () => {
                const value = values.shift()
                req.result = value ? { value: structuredClone(value), continue: next } : null
                loads.cursor++
                req.onsuccess()
              }
              pending = next
              return req
            },
            delete: k => { stores[name].delete(k); return {} }
          })
        }
        queueMicrotask(() => { if (pending) pending(); tx.error ? tx.onerror() : tx.oncomplete() })
        return tx
      }
    }
    queueMicrotask(() => { req.result = db; req.onsuccess() })
    return req
  }
}

let intercept = null // (body) => kode error | 'putus' | undefined
globalThis.fetch = async (_, { body }) => {
  const parsed = JSON.parse(body)
  await sleep(1)
  const code = intercept && await intercept(parsed)
  if (code === 'putus') throw new Error('offline')
  const text = code ? JSON.stringify({ ok: false, error: { code, message: code } }) : gas.doPost({ postData: { contents: body } }).text
  return { json: async () => JSON.parse(text) }
}

/* ---------- persiapan ---------- */
gas.setup()
store.props.ADMIN_PASSWORD = 'rahasia-admin'
const adminToken = call('adminLogin', { password: 'rahasia-admin' }).data.adminToken
const pair = () => call('pairDevice', { code: call('createPairingCode', { adminToken }).data.code }).data
const { setDevice } = await import('../kiosk/js/device.js')
const { outbox } = await import('../kiosk/js/db.js')
const uploader = await import('../kiosk/js/uploader.js')

const jpg = 'data:image/jpeg;base64,' + Buffer.from('x').toString('base64')
let seq = 0
function newItem(id) {
  return {
    sessionId: id, downloadToken: `${id}-token-`.padEnd(32, 'x'), templateId: '',
    createdAt: new Date(Date.now() + ++seq).toISOString(),
    photos: [jpg, jpg], final: jpg, created: false, uploaded: [false, false], finalUploaded: false, failed: false, lastError: null
  }
}
const download = item => call('getDownload', { token: item.downloadToken }).data.status
const idle = () => until(() => !uploader.getUploadState().uploading)

const first = pair()
setDevice(first.deviceToken, first.name)

/* ---------- 1. alur normal ---------- */
const normal = newItem('normal-01')
await outbox.put(normal)
uploader.kick()
check('sesi terkirim lengkap', await until(() => download(normal) === 'complete'))
check('dihapus dari perangkat setelah terkirim', await until(async () => !(await outbox.get(normal.sessionId))))
await idle()

/* ---------- 2. satu sesi bermasalah tidak menahan sesi lain ---------- */
const stuck = newItem('macet-001')
const next = newItem('lancar-01')
await outbox.put(stuck)
await outbox.put(next)
intercept = b => (b.sessionId === stuck.sessionId ? 'internal' : undefined)
uploader.kick()
await until(() => uploader.getUploadState().lastError)
await idle()
uploader.kick()
check('sesi lain tetap terkirim walau sesi pertama gagal terus', await until(() => download(next) === 'complete'))
check('sesi yang gagal tetap tersimpan', !!(await outbox.get(stuck.sessionId)))
await idle()
intercept = null
uploader.kick()
check('sesi yang tadi gagal akhirnya terkirim', await until(() => download(stuck) === 'complete'))
await idle()

/* ---------- 3. sesi hilang di server → dibuat ulang ---------- */
const lost = newItem('hilang-01')
lost.created = true
lost.uploaded = [true, false]
await outbox.put(lost)
uploader.kick()
await until(() => uploader.getUploadState().lastError)
await idle()
uploader.kick()
check('sesi yang hilang di server dibuat ulang & lengkap', await until(() => download(lost) === 'complete'))
await idle()

/* ---------- 4. sesi baru saat upload lain berjalan ---------- */
const running = newItem('jalan-001')
const late = newItem('susulan-1')
await outbox.put(running)
let added = false
intercept = async b => {
  if (b.action !== 'uploadFile' || added) return
  added = true
  await outbox.put(late)
  uploader.kick()
  await sleep(50)
}
uploader.kick()
check('sesi baru langsung menyusul, tidak menunggu cek berkala', await until(() => download(late) === 'complete'))
await idle()
intercept = null

/* ---------- 5. kiosk dicabut lalu di-pairing ulang ---------- */
const half = newItem('pairing-1')
await outbox.put(half)
let sent = 0
intercept = b => (b.action === 'uploadFile' && ++sent > 1 ? 'putus' : undefined)
uploader.kick()
await until(() => uploader.getUploadState().lastError)
await idle()
intercept = null
call('revokeDevice', { adminToken, deviceId: first.deviceId })
uploader.kick()
check('kiosk dicabut → foto tetap di perangkat', await until(() => uploader.getUploadState().unauthorized) && !!(await outbox.get(half.sessionId)))
await idle()
check('jumlah foto yang menunggu tetap diketahui selama belum di-pairing', uploader.getUploadState().pending === 1)
const second = pair()
setDevice(second.deviceToken, second.name)
const retried = uploader.retryFailed() // yang dipanggil kiosk setelah pairing
check('penolakan lama langsung dilupakan setelah pairing ulang', !uploader.getUploadState().unauthorized)
await retried
check('setelah pairing ulang, sesi lama selesai terkirim', await until(() => download(half) === 'complete'))
await idle()
const other = call('uploadFile', { deviceToken: pair().deviceToken, sessionId: half.sessionId, kind: 'final', data: jpg })
check('kiosk lain tanpa token sesi tetap ditolak', !other.ok && other.error.code === 'forbidden')
const wrong = call('uploadFile', { deviceToken: pair().deviceToken, sessionId: half.sessionId, downloadToken: 'z'.repeat(32), kind: 'final', data: jpg })
check('token sesi yang salah tetap ditolak', !wrong.ok && wrong.error.code === 'forbidden')

/* ---------- 6. server ternyata kehilangan satu foto ---------- */
const hole = newItem('bolong-01')
hole.created = true
hole.uploaded = [true, false] // kiosk mengira foto 1 sudah masuk, padahal server tidak mencatatnya
call('createSession', { deviceToken: second.deviceToken, sessionId: hole.sessionId, downloadToken: hole.downloadToken, photoCount: 2 })
await outbox.put(hole)
uploader.kick()
await until(() => uploader.getUploadState().lastError)
await idle()
check('foto tidak dihapus sebelum server menyatakan lengkap', !!(await outbox.get(hole.sessionId)))
uploader.kick()
check('foto yang hilang di server dikirim ulang', await until(() => download(hole) === 'complete'))
await idle()

/* ---------- 7. antrean besar tidak dimuat utuh ke memori ---------- */
loads.all = 0
for (let i = 0; i < 5; i++) await outbox.put(newItem(`banyak-0${i}`))
await uploader.refreshCounts()
check('jumlah antrean benar', uploader.getUploadState().pending === 5, String(uploader.getUploadState().pending))
uploader.kick()
check('semua antrean terkirim', await until(() => !stores.outbox.size))
await idle()
check('tidak pernah memuat semua foto sekaligus', loads.all === 0, `getAll ${loads.all}×`)

/* ---------- 8. tab lain & data rusak ---------- */
const tabB = newItem('tab-lain1')
stores.outbox.set(tabB.sessionId, structuredClone(tabB)) // ditulis tab lain, tanpa lewat outbox di sini
uploader.kick()
check('sesi yang disimpan tab lain ikut terkirim', await until(() => download(tabB) === 'complete'))
await idle()

const bad = newItem('rusak-001')
stores.outbox.set(bad.sessionId, structuredClone(bad))
broken.add(bad.sessionId)
const fresh = await import('../kiosk/js/db.js?baru') // halaman baru dibuka: ringkasan masih kosong
const good = newItem('sehat-001')
check('data lama yang rusak tidak menghalangi foto baru disimpan', await fresh.outbox.put(good).then(() => true, () => false))
await outbox.put(good)
uploader.kick()
check('sesi sehat tetap terkirim di samping data rusak', await until(() => download(good) === 'complete'))
await idle()
await uploader.refreshCounts()
check('data rusak dilaporkan sebagai gagal, tidak dihapus', uploader.getUploadState().failed === 1 && stores.outbox.has(bad.sessionId))
await uploader.retryFailed()
check('coba lagi dengan data rusak tidak error', true)
await idle()

/* ---------- 9. cetak otomatis hanya kalau tamu menekan Simpan ---------- */
call('saveSettings', { adminToken, settings: { autoPrint: true, autoPrintCopies: 1 } })
const kept = newItem('simpan-01')
const abandoned = Object.assign(newItem('ditinggal-1'), { autoPrint: false })
await outbox.put(kept)
await outbox.put(abandoned)
uploader.kick()
await until(() => download(kept) === 'complete' && download(abandoned) === 'complete')
const printed = call('listPrintJobs', { adminToken }).data.map(j => j.sessionId)
check('Simpan ikut dicetak, waktu habis tidak', printed.includes(kept.sessionId) && !printed.includes(abandoned.sessionId), printed.join())
await idle()

{
  const item = newItem('dihapus-01')
  const { deviceToken } = pair()
  call('createSession', { deviceToken, sessionId: item.sessionId, downloadToken: item.downloadToken, photoCount: item.photos.length })
  call('deleteSession', { adminToken, sessionId: item.sessionId })
  await outbox.put(item)
  uploader.kick()
  const gone = await until(async () => !(await outbox.get(item.sessionId)))
  check('sesi yang dihapus admin dibuang dari antrean kiosk', gone && call('getDownload', { token: item.downloadToken }).error.code === 'deleted')
  await idle()
}

/* ---------- 10. tema acara: cache offline, logo, dan tema milik sesi ---------- */
{
  const admin = (action, body) => call(action, Object.assign({ adminToken }, body)).data
  const { NO_THEME, cachedTheme, updateTheme, storeTheme } = await import('../kiosk/js/theme.js')
  const logoData = 'data:image/png;base64,' + Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64')
  const theme = admin('saveTheme', { name: 'Acara A', colors: { accent: '#112233', bg: '#ffffff' }, logoData })
  check('kiosk baru: tampilan standar', await cachedTheme() === NO_THEME && await updateTheme(NO_THEME, null) === NO_THEME)

  intercept = b => (b.action === 'getThemeLogo' ? 'putus' : undefined)
  const partial = await updateTheme(NO_THEME, theme)
  check('logo gagal dimuat → tema tetap dipakai', partial.theme.name === 'Acara A' && partial.logo === null)
  check('masih gagal → tidak digambar ulang terus', await updateTheme(partial, theme) === partial)
  intercept = null
  const full = await updateTheme(partial, theme)
  check('logo menyusul', full.logo === logoData && await updateTheme(full, theme) === full)
  await storeTheme(full)
  check('tema tersimpan untuk offline', (await cachedTheme()).logo === logoData)

  // frame mengikuti tema yang TAMPIL di kiosk, bukan yang aktif di server
  const { loadTemplates, fetchTemplates, themeTemplates } = await import('../kiosk/js/templates.js')
  const config = { width: 500, height: 500, slots: [{ x: 0, y: 0, w: 500, h: 500 }] }
  const [fa, fb] = ['FA', 'FB'].map(name => admin('saveTemplate', { name, config }).id)
  const pick = async (load, templateIds) => themeTemplates(await load(), { templateIds }).map(t => t.name).join()
  admin('activateTheme', { themeId: admin('saveTheme', { name: 'Pakai FB', colors: theme.colors, templateIds: [fb] }).id })
  check('tema lama masih tampil → frame-nya tetap frame lama', await pick(loadTemplates, [fa]) === 'FA')
  check('tema baru tampil → frame baru', await pick(loadTemplates, [fb]) === 'FB')
  check('frame tema terhapus → semua frame aktif', await pick(loadTemplates, ['tpl-hilang']) === 'FA,FB')
  intercept = b => (b.action === 'listTemplates' ? 'putus' : undefined)
  check('offline → daftar tersimpan tetap disaring menurut tema', await pick(loadTemplates, [fa]) === 'FA')
  {
    // daftar baru tersimpan selagi permintaan lama macet: jangan kembali ke daftar lama
    const { kv } = await import('../kiosk/js/db.js')
    const before = await kv.get('templates')
    intercept = async b => { if (b.action === 'listTemplates') { await kv.set('templates', [{ id: 'baru', name: 'BARU' }]); return 'putus' } }
    check('permintaan lama yang gagal memakai daftar terbaru', await pick(loadTemplates, ['baru']) === 'BARU')
    await kv.set('templates', before)
    intercept = b => (b.action === 'listTemplates' ? 'putus' : undefined)
  }
  check('ganti tema butuh daftar terbaru, bukan cache', await fetchTemplates().then(() => false, () => true))
  intercept = null

  admin('activateTheme', { themeId: admin('saveTheme', { name: 'Acara B', colors: theme.colors }).id })
  const late = Object.assign(newItem('tema-telat'), { theme: full.theme })
  const old = newItem('tema-klien-lama')
  await outbox.put(late)
  await outbox.put(old)
  uploader.kick()
  await until(() => download(late) === 'complete' && download(old) === 'complete')
  const themeOf = item => call('getDownload', { token: item.downloadToken }).data.theme.name
  check('foto terkirim setelah acara berganti → tetap tema acaranya', themeOf(late) === 'Acara A' && themeOf(old) === 'Acara B')
  check('kembali ke standar', await updateTheme(full, null) === NO_THEME)
  await idle()
}

/* ---------- admin meminta coba lagi ---------- */
{
  const failed = newItem('admin-ulang')
  await outbox.put(failed)
  intercept = b => (b.sessionId === failed.sessionId ? 'forbidden' : undefined)
  uploader.kick()
  const isFailed = async () => ((await outbox.get(failed.sessionId)) || {}).failed
  await until(isFailed)
  await idle()
  check('backend lama (tanpa permintaan) → tidak ada yang berubah', await uploader.handleRetryRequest(undefined) === false && await isFailed())
  check('masih ditolak → foto tetap ada', await uploader.handleRetryRequest('t1') && await until(async () => !uploader.getUploadState().uploading && await isFailed()))
  check('permintaan yang sama tidak dikerjakan dua kali', await uploader.handleRetryRequest('t1') === false)
  intercept = null
  check('permintaan baru → sesi terkirim', await uploader.handleRetryRequest('t2') && await until(() => download(failed) === 'complete'))
  await idle()
}

/* ---------- live photo ---------- */
{
  Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true })
  console.warn = () => {}
  const box = (type, size) => Buffer.concat([Buffer.from([0, 0, 0, size + 8]), Buffer.from(type), Buffer.alloc(size, 200)])
  const clip = () => new Blob([box('ftyp', 16), box('moov', 40), box('mdat', 200)], { type: 'video/mp4' })
  const withVideos = (id, videos = [clip(), clip()]) => Object.assign(newItem(id), { videos })
  const stored = item => outbox.get(item.sessionId)
  const gone = item => until(async () => !(await stored(item)))
  const info = item => call('getDownload', { token: item.downloadToken }).data
  const realNow = Date.now
  let ahead = 0
  Date.now = () => realNow() + ahead
  const order = []
  const base = b => { if (b.action === 'uploadFile') order.push(`${b.sessionId}:${b.kind}`) }

  intercept = base
  const a = withVideos('live-a001')
  const b = withVideos('live-b001', [null, clip()])
  await outbox.put(a); await outbox.put(b)
  uploader.kick()
  check('live photo terkirim, lalu sesi dihapus dari perangkat', await gone(a) && await gone(b) && info(a).videos.every(Boolean) && info(b).videos[0] === null && !!info(b).videos[1])
  check('semua foto dari semua sesi lebih dulu dari live photo mana pun', order.findIndex(o => o.endsWith('video')) > order.findLastIndex(o => !o.endsWith('video')), order.join(' '))
  await idle()

  // server macet hanya untuk video
  const slow = withVideos('live-macet')
  let release
  const held = new Promise(r => { release = r })
  intercept = b => (b.kind === 'video' ? held.then(() => undefined) : undefined)
  await outbox.put(slow)
  uploader.kick()
  await until(async () => ((await stored(slow)) || {}).photosDone)
  await idle()
  check('tinggal live photo → tidak dihitung sebagai foto yang menunggu', uploader.getUploadState().pending === 0 && uploader.getUploadState().videos === 1)
  const urgent = withVideos('live-tamu2', [])
  await outbox.put(urgent)
  uploader.kick()
  check('video yang macet tidak menahan foto tamu berikutnya', await gone(urgent) && info(urgent).status === 'complete' && info(slow).videosPending === 2)
  release()
  uploader.kick()
  check('video yang macet tetap menyusul', await gone(slow) && info(slow).videosPending === 0)
  await idle()

  // backend versi 8: kind "video" tidak dikenal
  intercept = b => (b.kind === 'video' ? 'invalid_input' : undefined)
  const oldBackend = withVideos('live-lama1')
  await outbox.put(oldBackend)
  uploader.kick()
  check('backend lama menolak video → video dilepas, sesi selesai', await gone(oldBackend) && info(oldBackend).status === 'complete' && uploader.getUploadState().failed <= 1)
  await idle()

  // gagal berulang: dilepas setelah 5 kali, dengan jeda
  let attempts = 0
  intercept = b => { if (b.kind === 'video') { attempts++; return 'internal' } }
  const failing = withVideos('live-gagal', [clip()])
  await outbox.put(failing)
  uploader.kick()
  await until(() => attempts === 1)
  await until(async () => (await stored(failing)).videoTries)
  uploader.kick(); await sleep(60); await idle()
  check('tidak langsung diulang setelah gagal', attempts === 1, String(attempts))
  await uploader.retryFailed()
  check('petugas menekan Coba upload lagi → video dicoba saat itu juga', await until(() => attempts === 2))
  await sleep(30)
  for (let i = 3; i <= 5; i++) { ahead += 11 * 60000; uploader.kick(); await until(() => attempts === i); await sleep(30) }
  check('gagal 5 kali → video dilepas, fotonya sudah lengkap', attempts === 5 && await gone(failing) && info(failing).status === 'complete')
  await idle()

  // offline: ditunggu tanpa menghitung kegagalan
  intercept = b => (b.kind === 'video' ? 'putus' : undefined)
  navigator.onLine = false
  const offline = withVideos('live-putus', [clip()])
  await outbox.put(offline)
  uploader.kick()
  await until(async () => ((await stored(offline)) || {}).photosDone); await sleep(50)
  check('offline → video tetap disimpan, tidak dihitung gagal', !(await stored(offline)).videoTries)
  navigator.onLine = true
  intercept = null
  uploader.kick()
  check('online lagi → video terkirim', await gone(offline) && info(offline).videosPending === 0)
  await idle()

  // sesi dihapus admin selagi videonya menunggu
  intercept = b => (b.kind === 'video' ? 'putus' : undefined)
  const removed = withVideos('live-hapus', [clip()])
  await outbox.put(removed)
  uploader.kick()
  await until(async () => ((await stored(removed)) || {}).videoTries)
  call('deleteSession', { adminToken, sessionId: removed.sessionId })
  intercept = null
  ahead += 11 * 60000
  uploader.kick()
  check('sesi dihapus admin → video di kiosk ikut dibuang', await gone(removed))
  await idle()
  // video yang tidak bisa ditulis ulang (ruang habis, berkasnya hilang) tidak boleh menahan fotonya
  const heavy = withVideos('live-penuh')
  await outbox.put(heavy)
  refuses = v => (v.videos || []).some(Boolean)
  uploader.kick()
  check('video tidak bisa ditulis ulang → fotonya tetap terkirim', await gone(heavy) && info(heavy).status === 'complete')
  await idle()
  refuses = () => false

  // ruang habis oleh sesi yang tinggal menunggu video: dilepas demi foto tamu baru
  await outbox.put(Object.assign(withVideos('live-tunggu'), { photosDone: true }))
  await outbox.put(newItem('foto-tunggu'))
  refuses = () => stores.outbox.has('live-tunggu')
  const guest = newItem('tamu-baru1')
  check('ruang habis → sesi yang tinggal video dilepas, foto tamu tersimpan', await outbox.save(guest).then(() => true, () => false) && stores.outbox.has(guest.sessionId) && !stores.outbox.has('live-tunggu') && stores.outbox.has('foto-tunggu'))
  refuses = () => true
  check('tetap tidak muat → gagal dilaporkan, antrean foto tidak disentuh', await outbox.save(newItem('tamu-baru2')).then(() => false, () => true) && stores.outbox.has('foto-tunggu'))
  refuses = () => false
  Date.now = realNow
}

/* ---------- hasil ---------- */
console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (uploader)`)
process.exit(fails.length ? 1 : 0)
