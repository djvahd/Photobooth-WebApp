// Tes mode offline kiosk (kiosk/sw.js): salinan utuh, versi baru, dan API yang tidak pernah disimpan.
import fs from 'node:fs'
import vm from 'node:vm'

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const root = new URL('../', import.meta.url)
const read = path => fs.readFileSync(new URL(path, root), 'utf8')

/* ---------- 1. files.json berisi semua berkas yang dibutuhkan kiosk ---------- */
{
  const base = new URL('kiosk/', root)
  const listed = new Set(JSON.parse(read('kiosk/files.json')).map(f => new URL(f === './' ? 'index.html' : f, base).href))
  const needed = new Set([new URL('index.html', base).href])
  for (const url of needed) { // Set boleh bertambah selama diulang
    if (!/\.(html|js|css)$/.test(url)) continue
    const text = fs.readFileSync(new URL(url), 'utf8')
    const found = [
      ...text.matchAll(/(?:from |import |import\(|new URL\()'(\.[^']+)'/g),
      ...text.matchAll(/(?:src|href)="((?!https?:|#)[^"#]+)/g),
      ...text.matchAll(/url\(['"]?((?!data:|#)[^'")]+)/g)
    ].map(m => new URL(m[1], url).href)
    found.filter(f => !f.endsWith('/')).forEach(f => needed.add(f)) // '../download/' = alamat untuk tamu
  }
  needed.add(new URL('assets/frame.png', base).href)
  const missing = [...needed].filter(f => !listed.has(f))
  check('files.json memuat semua berkas kiosk', !missing.length && needed.size > 20, missing.join() || `${needed.size} berkas`)
  check('files.json tidak memuat berkas yang tidak ada', [...listed].every(f => fs.existsSync(new URL(f))))
}

/* ---------- 2. service worker di browser tiruan ---------- */
const ORIGIN = 'https://kiosk.test'
const PAGE = ORIGIN + '/kiosk/'
const stores = new Map()
let quotaFull = false
const caches = {
  keys: async () => [...stores.keys()],
  delete: async n => stores.delete(n),
  async open(n) {
    if (!stores.has(n)) stores.set(n, new Map())
    const m = stores.get(n)
    return {
      match: async url => m.get(url) && m.get(url).clone(),
      async put(url, res) { if (quotaFull) throw new Error('QuotaExceededError'); m.set(url, res.clone()) }
    }
  }
}

let site = {}
let net = 'ok' // ok | mati | macet
const asked = []
async function fetch(req) {
  const url = req.url || req
  asked.push(url)
  if (net === 'mati') throw new TypeError('Failed to fetch')
  if (net === 'macet') return new Promise(() => {})
  const body = site[new URL(url).pathname]
  if (body === undefined) return new Response('404', { status: 404 })
  const type = url === PAGE || body.startsWith('<') ? 'text/html' : 'text/javascript'
  return new Response(body, { headers: { 'Content-Type': type } })
}
const release = v => ({ '/kiosk/files.json': '["./","js/app.js"]', '/kiosk/': `<html>${v}`, '/kiosk/js/app.js': `app ${v}` })

const handlers = {}
const self = {
  registration: { scope: PAGE }, location: { origin: ORIGIN }, skipWaiting() {}, clients: { claim: async () => {} },
  addEventListener: (type, fn) => { handlers[type] = fn }
}
vm.runInNewContext(read('kiosk/sw.js'), {
  self, caches, fetch, URL, AbortSignal, Uint8Array, Date, console,
  setTimeout: fn => setTimeout(fn, 30) // batas tunggu halaman dipercepat
})

async function fire(type, extra) {
  const waits = []
  let answer
  handlers[type](Object.assign({ waitUntil: p => waits.push(p), respondWith: p => { answer = p } }, extra))
  return { answered: answer !== undefined, response: await answer, settled: Promise.allSettled(waits) }
}
const request = (url, opts) => Object.assign({ url: ORIGIN + url, method: 'GET', mode: 'no-cors' }, opts)
async function openPage(id, url = '/kiosk/') {
  const r = await fire('fetch', { request: request(url, { mode: 'navigate' }), resultingClientId: id })
  return { text: r.response && await r.response.text(), settled: r.settled }
}
const load = async (id, url = '/kiosk/js/app.js') => (await (await fire('fetch', { request: request(url), clientId: id })).response).text()

site = release('v1')
await (await fire('install')).settled
net = 'mati'
check('internet mati total: halaman dan berkasnya terbuka', (await openPage('a')).text === '<html>v1' && await load('a') === 'app v1')
check('alamat dengan tambahan ?… tetap terbuka saat offline', (await openPage('a', '/kiosk/?cam=real')).text === '<html>v1')

net = 'ok'
site = release('v2')
check('online lagi: versi baru langsung dipakai saat dibuka', (await openPage('b')).text === '<html>v2' && await load('b') === 'app v2')
check('halaman yang masih terbuka tetap memakai versinya sendiri', await load('a') === 'app v1')

site = release('v3')
await (await fire('message', { data: 'perbarui' })).settled
net = 'mati'
check('versi baru disiapkan begitu online, tanpa membuka ulang', await load('b') === 'app v2' && (await openPage('c')).text === '<html>v3')
check('salinan lama dibersihkan', stores.size === 2, [...stores.keys()].join())

net = 'ok'
site = Object.assign(release('v4'), { '/kiosk/js/app.js': undefined })
check('versi yang tidak lengkap tidak dipakai', (await openPage('d')).text === '<html>v3')
site = Object.assign(release('v4'), { '/kiosk/js/app.js': '<html>login wifi' })
check('halaman login wifi tidak tersimpan sebagai berkas', (await openPage('d')).text === '<html>v3' && await load('d') === 'app v3')
{
  let n = 0
  site = Object.defineProperty(release('v4'), '/kiosk/js/app.js', { get: () => `app ${n++}` })
  check('situs yang sedang diterbitkan tidak tercampur', (await openPage('d')).text === '<html>v3')
}
quotaFull = true
site = release('v5')
check('penyimpanan penuh: salinan lama tetap dipakai', (await openPage('e')).text === '<html>v3' && await load('e') === 'app v3')
quotaFull = false
net = 'macet'
check('internet macet: halaman tidak menunggu terus', (await openPage('f')).text === '<html>v3')
net = 'ok'

const api = await fire('fetch', { request: request('/__api', { method: 'POST' }), clientId: 'f' })
const drive = await fire('fetch', { request: { url: 'https://drive.google.com/thumbnail?id=1', method: 'GET', mode: 'no-cors' }, clientId: 'f' })
const admin = await fire('fetch', { request: request('/admin/', { mode: 'navigate' }), resultingClientId: 'g' })
check('API, gambar Drive, dan admin tidak lewat service worker', !api.answered && !drive.answered && !admin.answered)
site['/__file/x'] = 'foto'
await load('f', '/__file/x')
check('berkas di luar daftar tidak pernah disimpan', [...stores.values()].every(m => [...m.keys()].every(u => /\/kiosk\/($|files\.json$|js\/app\.js$)/.test(u))))

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (offline)`)
process.exit(fails.length ? 1 : 0)
