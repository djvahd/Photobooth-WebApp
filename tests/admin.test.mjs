// Tes halaman admin lengkap (admin/js/app.js) di atas DOM tiruan dan backend tiruan:
// editor yang bertahan setelah login ulang, peringatan frame tema aktif, dan dua admin yang bertabrakan.
import { createRequire } from 'node:module'
const { store, gas, call, ctx } = createRequire(import.meta.url)('./gas-mock.js')

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const sleep = ms => new Promise(r => setTimeout(r, ms))
async function until(fn, ms = 2000) {
  const end = Date.now() + ms
  while (Date.now() < end) { if (await fn()) return true; await sleep(5) }
  return false
}

/* ---------- DOM tiruan: hanya yang dipakai halaman admin ---------- */
// kanvas yang menerima perintah gambar apa pun; gambarnya sendiri diuji di berkas lain
const ink = new Proxy({}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : () => ink), set: () => true })
class Node extends EventTarget {
  constructor(tag) {
    super()
    Object.assign(this, { tag, children: [], parent: null, attrs: {}, dataset: {}, hidden: false, value: '', open: false, clientWidth: 400, clientHeight: 400 })
    this.style = { setProperty() {}, removeProperty() {} }
    const names = () => (this.className || '').split(' ').filter(Boolean)
    const set = list => { this.className = list.join(' ') }
    this.classList = {
      contains: c => names().includes(c),
      toggle: (c, on = !names().includes(c)) => { set(names().filter(x => x !== c).concat(on ? c : [])); return on },
      add: c => this.classList.toggle(c, true), remove: c => this.classList.toggle(c, false)
    }
  }
  setAttribute(k, v) { this.attrs[k] = v }
  getAttribute(k) { return this.attrs[k] ?? null }
  removeAttribute(k) { delete this.attrs[k] }
  insert(at, nodes) {
    for (const n of nodes) {
      const node = n instanceof Node ? n : Object.assign(new Node('#text'), { data: String(n) })
      if (node.parent) node.remove()
      node.parent = this
      this.children.splice(at++, 0, node)
    }
  }
  append(...n) { this.insert(this.children.length, n) }
  prepend(...n) { this.insert(0, n) }
  replaceChildren(...n) { this.children.forEach(c => { c.parent = null }); this.children = []; this.append(...n) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter(c => c !== this); this.parent = null }
  get textContent() { return this.tag === '#text' ? this.data : this.children.map(c => c.textContent).join('') }
  set textContent(t) { this.replaceChildren(...(t === '' ? [] : [t])) }
  all(test) { return this.children.flatMap(c => [...(test(c) ? [c] : []), ...c.all(test)]) }
  showModal() { this.open = true }
  // seperti browser: event "close" menyusul belakangan
  close() { if (this.open) { this.open = false; setTimeout(() => this.dispatchEvent(new Event('close')), 1) } }
  click() { if (!this.disabled) this.dispatchEvent(new Event('click')) }
  focus() {}
  scrollIntoView() {}
  getContext() { return ink }
  toDataURL() { return 'data:image/png;base64,' }
}
const storage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }
const byId = new Map()
const body = new Node('body')
const selectors = { 'dialog[open]': n => n.tag === 'dialog' && n.open }
globalThis.Node = Node
globalThis.document = Object.assign(new EventTarget(), {
  body, documentElement: new Node('html'), head: new Node('head'), hidden: false, visibilityState: 'visible',
  createElement: tag => new Node(tag), createElementNS: (_, tag) => new Node(tag),
  getElementById: id => { if (!byId.has(id)) byId.set(id, new Node('div')); return byId.get(id) },
  querySelector: () => null,
  querySelectorAll: s => (selectors[s] ? body.all(selectors[s]) : [])
})
globalThis.window = Object.assign(new EventTarget(), { document })
globalThis.localStorage = storage()
globalThis.sessionStorage = storage()
globalThis.location = { href: 'https://kiosk.test/admin/', hash: '#/frame', replace() {} }
globalThis.matchMedia = () => Object.assign(new EventTarget(), { matches: false })
globalThis.requestAnimationFrame = fn => setTimeout(fn, 0)
globalThis.IntersectionObserver = class { observe() {} disconnect() {} }
globalThis.setInterval = () => 0 // tanpa polling: tiap langkah dijalankan tes ini

let slowQuery = '' // pencarian sesi yang dijawab lambat
let statusDown = false // hanya getStatus yang gagal
let expired = false // server menolak token admin
globalThis.fetch = async (_, { body: text }) => {
  await sleep(1)
  const { action, query } = JSON.parse(text)
  if (action === 'listSessions' && slowQuery && query === slowQuery) await sleep(600)
  if (statusDown && action === 'getStatus') throw new Error('putus')
  const reply = expired && action !== 'adminLogin'
    ? JSON.stringify({ ok: false, error: { code: 'unauthorized', message: 'habis' } })
    : gas.doPost({ postData: { contents: text } }).text
  return { ok: true, json: async () => JSON.parse(reply) }
}

/* ---------- data ---------- */
gas.setup()
store.props.ADMIN_PASSWORD = 'tes'
const otherToken = call('adminLogin', { password: 'tes' }).data.adminToken
const other = (action, data) => { const r = call(action, Object.assign({ adminToken: otherToken }, data)); if (!r.ok) throw new Error(r.error.message); return r.data } // admin kedua
const chunk = (type, size) => Buffer.concat([Buffer.from([0, 0, 0, size]), Buffer.from(type), Buffer.alloc(size + 4)])
const pngOf = size => 'data:image/png;base64,' + Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', 13), chunk('IDAT', size), chunk('IEND', 0)]).toString('base64')
const png = pngOf(10)
const otherPng = pngOf(20)
const config = { width: 500, height: 500, slots: [{ x: 0, y: 0, w: 500, h: 500 }] }
const colors = { accent: '#111111', bg: '#ffffff' }
const frame = (name, sortOrder) => other('saveTemplate', { name, sortOrder, config, frameData: png })
const one = frame('Satu', 1)
const two = frame('Dua', 2)
frame('Tiga', 3)
const theme = other('saveTheme', { name: 'Wisuda', colors, templateIds: [one.id, two.id] })
other('activateTheme', { themeId: theme.id })
const stored = id => { // isi PNG yang tersimpan di Drive tiruan
  const file = [...store.files.values()].filter(f => f.name === `${id}.png` && !f.trashed).at(-1)
  return 'data:image/png;base64,' + Buffer.from(file.bytes.map(b => (b + 256) % 256)).toString('base64')
}
const saved = id => other('listTemplates').find(t => t.id === id)

/* ---------- alat bantu layar ---------- */
const $ = document.getElementById
const content = $('content')
const dialogs = () => body.all(selectors['dialog[open]'])
const top = () => dialogs().at(-1)
const button = (root, text) => root && root.all(n => n.tag === 'button' && n.textContent.trim() === text)[0]
const press = async (root, text) => { const b = button(root, text); if (!b) throw new Error(`Tombol "${text}" tidak ada`); b.click(); await sleep(5) }
const card = name => content.all(n => n.tag === 'article').find(a => a.all(n => n.tag === 'h3')[0].textContent === name)
const type = (input, value) => { input.value = value; input.dispatchEvent(new Event('input')) }
const nameInput = placeholder => top().all(n => n.tag === 'input' && n.attrs.placeholder && n.attrs.placeholder.startsWith(placeholder))[0]
const toastText = () => $('toasts').textContent
async function login() {
  $('login-password').value = 'tes'
  $('login-form').dispatchEvent(new Event('submit', { cancelable: true }))
  return until(() => $('login-view').hidden)
}

await import('../admin/js/app.js')
check('masuk → daftar frame tampil', await login() && await until(() => card('Satu') && card('Dua') && card('Tiga')))

/* ---------- 1. peringatan frame milik tema aktif ---------- */
await press(card('Satu'), 'Nonaktifkan')
check('mematikan frame tema aktif → ditanya dulu', !!top() && top().textContent.includes('dipakai tema aktif "Wisuda"') && top().textContent.includes('Tamu tidak bisa memilihnya lagi'))
await press(top(), 'Tidak jadi')
check('batal → frame tetap aktif', await until(() => !top()) && saved(one.id).active)

await press(card('Dua'), 'Nonaktifkan')
await press(top(), 'Nonaktifkan')
check('setuju → frame dinonaktifkan', await until(() => !saved(two.id).active && button(card('Dua'), 'Aktifkan')))
await press(card('Satu'), 'Hapus')
check('menghapus frame terakhir tema aktif → akibatnya disebut', top().textContent.includes('Tema itu tidak punya frame lain'))
await press(top(), 'Tidak jadi')
await until(() => !top())
await press(card('Tiga'), 'Nonaktifkan')
check('frame di luar tema aktif → tanpa peringatan', !top() && await until(() => button(card('Tiga'), 'Aktifkan')))

/* ---------- 2. editor bertahan setelah login ulang ---------- */
const openEditor = async name => { await press(card(name), 'Edit'); return until(top) }
await openEditor('Satu')
type(nameInput('mis. Strip'), 'Satu diubah')
const editor = top()
expired = true
await press(editor, 'Simpan frame')
check('sesi habis saat menyimpan → form login tampil, editor disembunyikan', await until(() => !$('login-view').hidden) && !top() && $('login-error').textContent.includes('Perubahan yang belum disimpan masih ada'))
await sleep(10) // event "close" yang menyusul tidak boleh membuang editornya
expired = false
await login()
check('masuk lagi → editor yang sama terbuka dengan perubahannya', await until(() => top() === editor) && nameInput('mis. Strip').value === 'Satu diubah')
await press(editor, 'Simpan frame')
check('perubahan bisa disimpan', await until(() => saved(one.id).name === 'Satu diubah') && await until(() => !top() && card('Satu diubah')))

await openEditor('Satu diubah')
expired = true
button(card('Dua'), 'Aktifkan').click() // permintaan lain yang ditolak, editornya belum diubah
await until(() => !$('login-view').hidden)
expired = false
await login()
await sleep(20)
check('editor tanpa perubahan tidak dibuka lagi', !top() && await until(() => card('Dua')))

/* ---------- 3. dua admin mengubah frame atau tema yang sama ---------- */
await openEditor('Satu diubah')
type(nameInput('mis. Strip'), 'Versi saya')
other('saveTemplate', { id: one.id, name: 'Versi admin lain', config, frameData: otherPng })
await press(top(), 'Simpan frame')
check('frame sudah diubah admin lain → ditanya, belum tertimpa', await until(() => dialogs().length === 2) && top().textContent.includes('sudah diubah sejak kamu membukanya') && saved(one.id).name === 'Versi admin lain')
await press(top(), 'Tidak jadi')
check('tidak jadi → editor tetap terbuka dengan perubahannya', await until(() => dialogs().length === 1) && nameInput('mis. Strip').value === 'Versi saya' && saved(one.id).name === 'Versi admin lain' && !button(top(), 'Simpan frame').disabled)
await press(top(), 'Simpan frame')
await until(() => dialogs().length === 2)
await press(top(), 'Timpa')
check('timpa → tersimpan, gambar tidak tercampur milik admin lain', await until(() => saved(one.id).name === 'Versi saya') && stored(one.id) === png && await until(() => !top() && card('Versi saya')))

other('saveTemplate', { id: one.id, name: 'Diubah lagi', config })
await press(card('Versi saya'), 'Nonaktifkan')
await press(top(), 'Nonaktifkan')
check('tombol nonaktifkan dari daftar lama tidak menimpa', await until(() => card('Diubah lagi')) && saved(one.id).active && toastText().includes('baru saja diubah admin lain'))

location.hash = '#/tema'
window.dispatchEvent(new Event('hashchange'))
await until(() => card('Wisuda'))
await openEditor('Wisuda')
type(nameInput('Nama acara'), 'Tema saya')
await sleep(5)
other('saveTheme', { id: theme.id, name: 'Tema admin lain', colors })
const themeName = () => other('listThemes').items[0].name
await press(top(), 'Simpan')
check('ganti nama tema → diberi tahu sesi lama tetap di acara lama', await until(() => dialogs().length === 2) && top().textContent.includes('tetap di acara "Wisuda"'))
await press(top(), 'Ganti nama')
check('tema sudah diubah admin lain → ditanya, belum tertimpa', await until(() => dialogs().length === 2) && themeName() === 'Tema admin lain')
await press(top(), 'Timpa')
check('tema ditimpa setelah setuju', await until(() => themeName() === 'Tema saya') && await until(() => !top()))
{
  const themes = () => other('listThemes').items
  const source = themes().find(t => t.id === theme.id)
  const count = themes().length
  await until(() => card(source.name))
  await press(card(source.name), 'Salin')
  check('salin tema → editor terisi, belum ada yang tersimpan', await until(() => !!top()) && nameInput('Nama acara').value === `${source.name} (salinan)` && themes().length === count)
  await press(top(), 'Simpan')
  await until(() => !top())
  const copy = themes().find(t => t.id !== source.id && t.name.endsWith('(salinan)'))
  check('salinan jadi tema baru yang sama isinya, tema aktif tidak berganti', !!copy && JSON.stringify([copy.colors, copy.options]) === JSON.stringify([source.colors, source.options]) && themes().length === count + 1 && other('listThemes').activeId === theme.id && themes().find(t => t.id === source.id).version === source.version)
}
check('HP: halaman Tema ada di menu Lainnya, tombolnya ditandai', $('nav-more-btn').classList.contains('is-active'))
$('nav-more-btn').click()
check('HP: tombol Lainnya membuka dan menutup menunya', $('nav-more').classList.contains('is-open') && $('nav-more-btn').attrs['aria-expanded'] === 'true' && ($('nav-more-btn').click(), !$('nav-more').classList.contains('is-open')))

/* ---------- 4. sesi yang tertahan ---------- */
const jpg = 'data:image/jpeg;base64,eA=='
const { deviceToken } = call('pairDevice', { code: other('createPairingCode').code, name: 'Kiosk Aula' }).data
const kiosk = (action, data) => call(action, Object.assign({ deviceToken }, data))
const guest = (id, kinds) => {
  const s = { sessionId: id, downloadToken: id.padEnd(32, 'x') }
  kiosk('createSession', { ...s, photoCount: 2 })
  kinds.forEach(k => kiosk('uploadFile', { ...s, data: jpg, ...(k === 'final' ? { kind: k } : { kind: 'photo', index: k }) }))
}
guest('sesi-lengkap', ['final', 0, 1])
guest('sesi-tertahan', [0])
const row = store.sheets.get(store.props.SPREADSHEET_ID).sheets.find(s => s.name === 'Sessions').data.find(r => r[0] === 'sesi-tertahan')
row[2] = new Date(Date.now() - 2 * 3600e3).toISOString() // berkas terakhir masuk dua jam lalu
const sessionCards = () => content.all(n => n.className === 'session-card').map(c => c.textContent)
location.hash = '#/sesi'
window.dispatchEvent(new Event('hashchange'))
check('daftar sesi: yang lama diam ditandai tertahan', await until(() => sessionCards().length === 2) && sessionCards().some(t => t.includes('sesi-tertahan') && t.includes('Tertahan')) && sessionCards().some(t => t.includes('sesi-lengkap') && t.includes('Selesai')), sessionCards().join(' | '))
const filterButton = content.all(n => n.tag === 'button' && n.textContent.startsWith('Belum lengkap'))[0]
filterButton.click()
check('saringan: sesi, kiosk, sejak kapan, dan yang kurang', await until(() => sessionCards().length === 1) && ['sesi-tertahan', 'Dari Kiosk Aula', 'Kurang foto 2 dan hasil akhir', '2 jam lalu'].every(t => sessionCards()[0].includes(t)), sessionCards()[0])
filterButton.click()
await until(() => sessionCards().length === 2)

const search = content.all(n => n.tag === 'input' && n.type === 'search')[0]
slowQuery = 'lengkap'
type(search, 'lengkap')
await sleep(370) // jeda ketik 350 ms: pencarian pertama sudah berangkat
type(search, 'tertahan')
await sleep(700)
check('jawaban pencarian lama tidak menimpa yang baru', sessionCards().length === 1 && sessionCards()[0].includes('sesi-tertahan'), sessionCards().join(' | '))
slowQuery = ''

type(search, '')
await sleep(370)
for (let i = 10; i < 40; i++) guest(`sesi-ramai-${i}`, [])
content.all(n => n.tag === 'button' && n.textContent.trim() === 'Muat ulang')[0].click()
await until(() => sessionCards().length === 24)
guest('sesi-baru-masuk', [])
button(content, 'Muat lebih banyak').click()
await until(() => sessionCards().length > 24)
const ids = sessionCards().map(t => t.match(/^(?:Belum ada foto)?(sesi-[a-z]+(?:-[a-z]+)*(?:-\d\d)?)/)[1])
check('sesi baru masuk saat memuat halaman berikutnya → tidak ada kartu ganda', new Set(ids).size === ids.length, `${ids.length} kartu, ${new Set(ids).size} sesi`)

content.all(n => n.tag === 'button' && n.textContent.trim() === 'Muat ulang')[0].click()
await until(() => sessionCards().length === 24)
slowQuery = 'tertahan'
type(search, 'tertahan')
await sleep(370)
button(content, 'Muat lebih banyak').click() // pencariannya belum dijawab
await sleep(700)
check('memuat halaman berikutnya tidak membatalkan pencarian yang ditunggu', sessionCards().length === 1 && sessionCards()[0].includes('sesi-tertahan'), `${sessionCards().length} kartu`)
slowQuery = ''

/* ---------- status dan peringatan ---------- */
const { startStatus, stopStatus } = await import('../admin/js/status.js')
const [bar, banner] = [new Node('div'), new Node('div')]
const linkTo = (box, text) => { const a = box.all(n => n.tag === 'a' && n.textContent.includes(text))[0]; return a && a.attrs.href }
kiosk('heartbeat', { info: { pendingUploads: 1, failedUploads: 1 } })
const refreshBar = startStatus(bar, banner)
await until(() => bar.children.length)
check('status membuka halaman terkait', linkTo(bar, 'Kiosk online') === '#/perangkat' && linkTo(bar, 'Menunggu upload') === '#/perangkat' && linkTo(bar, 'Antrean print') === '#/print' && linkTo(bar, 'Stasiun cetak') === '#/print', bar.textContent)
check('peringatan membuka halaman terkait', linkTo(banner, 'gagal diupload') === '#/perangkat', banner.textContent)
const uploads = bar.children[1]
await refreshBar()
check('status yang sama tidak ditulis ulang', bar.children[1] === uploads)
let focused = null
Node.prototype.focus = function () { focused = this }
document.activeElement = uploads
kiosk('heartbeat', { info: { pendingUploads: 3 } })
await refreshBar()
check('angka berubah → fokus keyboard tetap di status yang sama', bar.children[1] !== uploads && focused === bar.children[1] && focused.textContent === 'Menunggu upload: 3' && banner.hidden, bar.textContent)
/* ---------- live photo ---------- */
{
  location.hash = '#/pengaturan'
  window.dispatchEvent(new Event('hashchange'))
  const cardOf = () => content.all(n => n.tag === 'section' && n.textContent.startsWith('Live photo'))[0]
  await until(() => cardOf() && !cardOf().hidden)
  const toggle = () => cardOf().all(n => n.tag === 'input')[0]
  const first = toggle().checked
  toggle().checked = false
  toggle().dispatchEvent(new Event('change'))
  check('saklar live photo: menyala secara bawaan, bisa dimatikan', first === true && await until(() => other('getSettings').livePhoto === false))
  other('saveSettings', { settings: { livePhoto: true } })
  kiosk('heartbeat', { info: { pendingUploads: 0, pendingVideos: 2 } })
  location.hash = '#/perangkat'
  window.dispatchEvent(new Event('hashchange'))
  await refreshBar()
  check('live photo yang menyusul terlihat di Perangkat', await until(() => content.textContent.includes('2 sesi · jangan tutup kiosk dulu') && content.textContent.includes('Coba upload lagi')))
}
/* ---------- panduan "Siapkan acara" ---------- */
const steps = () => content.all(n => n.tag === 'li').map(li => ({ text: li.textContent, href: li.all(n => n.tag === 'a')[0].attrs.href }))
const step = title => steps().find(s => s.text.startsWith(title)) || { text: '' }
other('saveSettings', { settings: { printerEnabled: false } })
location.hash = '#/siapkan'
window.dispatchEvent(new Event('hashchange'))
await until(() => steps().length === 7)
check('panduan: tema aktif disebut', step('Tema acara').text.includes('"Tema saya" sedang aktif') && step('Tema acara').text.includes('Siap'), JSON.stringify(steps()))
check('panduan: printer dimatikan bukan pekerjaan yang tersisa', step('Printer').text.includes('Tidak dipakai') && step('Printer').href === '#/pengaturan', step('Printer').text)
check('panduan: PIN belum dipasang → diarahkan ke Pengaturan', step('PIN kiosk').text.includes('Perlu diatur') && step('PIN kiosk').href === '#/pengaturan')
check('panduan: kiosk online', step('Kiosk').text.includes('1 kiosk online'), step('Kiosk').text)
other('saveSettings', { settings: { printerEnabled: true } })
kiosk('heartbeat', { info: { cameraMissing: 'Webcam USB' } })
await refreshBar()
await until(() => step('Printer').text.includes('Stasiun cetak offline'))
check('panduan ikut berubah saat status berubah', step('Kiosk').text.includes('Bermasalah') && step('Kiosk').text.includes('Webcam USB') && step('Printer').text.includes('Stasiun cetak offline'))
const { setupSteps } = await import('../admin/js/views/setup.js')
const old = { settings: { autoPrint: false }, templates: [], themes: { activeId: '', items: [] }, status: { devices: [], admin: null, printQueue: {} } }
const at = new Date().toISOString()
const live = (settings, info, devices) => setupSteps({ ...old, settings, status: { devices, admin: { at, info: { printStation: true, ...info } }, printQueue: {} } })
const printer = (settings, info) => live(settings, info, []).find(s => s.title === 'Printer')
check('panduan printer: cetak otomatis mati → diarahkan ke Sesi foto atau Pengaturan', printer({ autoPrint: false }).text.includes('dari Sesi foto') && printer({ autoPrint: false }).href === '#/pengaturan')
check('panduan printer: otomatis, dijeda, dan error', printer({ autoPrint: true, autoPrintCopies: 2 }).text.includes('2 lembar') && printer({}, { paused: true }).state === 'todo' && printer({}, { lastError: 'Kertas habis' }).state === 'bad')
const mixed = live({}, {}, [{ id: 'a', name: 'Aula', heartbeat: { at, info: {} } }, { id: 'b', name: 'Lobi', heartbeat: null }]).at(-1)
check('panduan kiosk: satu dari dua offline → belum siap dan namanya disebut', mixed.state === 'todo' && mixed.text.includes('Offline: Lobi'))
check('panduan jalan dengan backend lama dan akun kosong', setupSteps(old).map(s => s.title).join() === 'Tema acara,Frame,Printer,Kiosk' && setupSteps(old).every(s => s.state === 'todo'))
statusDown = true
await refreshBar()
check('server putus → panduan memberi tahu keadaannya mungkin usang', content.textContent.includes('mungkin sudah berubah') && steps().length === 7)
window.dispatchEvent(new Event('hashchange'))
check('getStatus gagal saat membuka panduan → bisa dicoba lagi', await until(() => button(content, 'Coba lagi')))
statusDown = false
await press(content, 'Coba lagi')
check('coba lagi → panduan tampil', await until(() => steps().length === 7))
location.hash = '#/sesi'
window.dispatchEvent(new Event('hashchange'))
await until(() => sessionCards().length)
const again = content.all(n => n.tag === 'input' && n.type === 'search')[0]
type(again, 'tertahan')
await until(() => sessionCards().length === 1)

/* ---------- 5. menghapus sesi ---------- */
sessionCards() // hasil pencarian terakhir: sesi-tertahan
content.all(n => n.className === 'session-card')[0].click()
await until(() => top() && button(top(), 'Hapus sesi'))
const exists = () => call('getSession', { adminToken: otherToken, sessionId: 'sesi-tertahan' }).ok
await press(top(), 'Hapus sesi')
check('hapus sesi → ditanya dulu', dialogs().length === 2 && top().textContent.includes('sesi-tertahan') && exists())
check('sesi belum lengkap → diberi tahu yang tidak bisa dipulihkan', /belum terkirim \(.*foto.*TIDAK bisa dipulihkan/.test(top().textContent), top().textContent)
await press(top(), 'Tidak jadi')
check('batal → sesi tetap ada', await until(() => dialogs().length === 1) && exists())
const { getFolderById } = ctx.DriveApp
ctx.DriveApp.getFolderById = () => { throw new Error('Drive sibuk') }
await press(top(), 'Hapus sesi')
await press(top(), 'Hapus sesi')
const marked = await until(() => sessionCards().length === 1 && content.textContent.includes('Belum tuntas dihapus'))
ctx.DriveApp.getFolderById = getFolderById
top().all(n => n.className === 'icon-btn')[0].click()
await until(() => !top())
content.all(n => n.className === 'session-card')[0].click()
check('Drive gagal → sesi tetap di daftar dan bisa diselesaikan setelah ditutup', marked && await until(() => top() && button(top(), 'Selesaikan penghapusan')))
await press(top(), 'Selesaikan penghapusan')
await press(top(), 'Hapus sesi')
check('setuju → sesi terhapus dan hilang dari daftar', await until(() => !top() && sessionCards().length === 0) && !exists())

/* ---------- 6. pekerjaan panjang di dalam dialog ---------- */
{
  const { openModal } = await import('../admin/js/ui.js')
  let running = true
  const modal = openModal({ title: 'Unduhan', body: new Node('p'), isDirty: () => running, discardText: 'Unduhan masih berjalan.' })
  modal.tryClose()
  await sleep(5)
  const asked = dialogs().length === 2
  running = false
  if (modal.settled) modal.settled()
  check('selesai selagi konfirmasi tutup terbuka → konfirmasinya hilang, hasilnya tetap tampil', asked && await until(() => dialogs().length === 1) && top() === modal.dialog, dialogs().length)
  dialogs().reverse().forEach(d => d.close())
  await until(() => !top())

  // login berakhir di tengah membuang foto lama
  const { retentionCard } = await import('../admin/js/views/expired.js')
  const realFetch = globalThis.fetch
  const item = n => ({ id: 'lama-' + n, event: '', createdAt: at, photoCount: 1, thumb: null })
  let expiredLogin = false
  globalThis.fetch = async (url, options) => {
    const { action } = JSON.parse(options.body)
    if (action === 'listExpired' && !expiredLogin) return { json: async () => ({ ok: true, data: { retentionDays: 30, total: 2, nextAt: null, items: [item(1), item(2)] } }) }
    if (action === 'deleteSession') { expiredLogin = true; return { json: async () => ({ ok: false, error: { code: 'unauthorized', message: 'Sesi admin berakhir' } }) } }
    return realFetch(url, options)
  }
  const card = new Node('section')
  card.append(...retentionCard({ retentionDays: 30 }, () => {}).filter(Boolean))
  button(card, 'Lihat foto yang lewat batas').click()
  await until(() => top() && button(top(), 'Buang 2 sesi ini'))
  const list = top()
  await press(list, 'Buang 2 sesi ini')
  await press(top(), 'Buang')
  check('login berakhir saat membuang foto → bisa dilanjutkan, tidak macet di "Membuang…"', await until(() => button(list, 'Coba lagi')), list.textContent)
  globalThis.fetch = realFetch
}

stopStatus()
console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (admin)`)
process.exit(fails.length ? 1 : 0)
