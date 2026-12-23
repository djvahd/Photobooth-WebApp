// Service worker kiosk: halaman tetap bisa dibuka dan dimuat ulang saat internet mati total.
//
// Semua berkas di files.json disimpan sebagai satu salinan utuh, supaya versi lama dan baru tidak
// pernah tercampur. Setiap halaman dibuka, versi baru diambil dulu; kalau internet mati atau terlalu
// lama, salinan terakhir yang dipakai. Halaman yang sedang terbuka tidak pernah diganti.
//
// Hanya berkas di files.json yang dijawab dari sini. Panggilan API dan gambar Drive tidak disentuh.
const PREFIX = 'kiosk-'
const LIST = new URL('files.json', self.registration.scope).href
const PAGE = self.registration.scope
const PAGE_WAIT_MS = 4000      // paling lama halaman menunggu versi baru sebelum memakai salinan
const FETCH_TIMEOUT_MS = 60000

const pinned = new Map() // clientId → nama salinan yang dipakai halaman itu sejak dibuka

// salinan utuh, dari yang terlama; daftar berkas ditulis paling akhir sebagai tanda selesai
async function snapshots() {
  const names = (await caches.keys()).filter(n => n.startsWith(PREFIX))
    .sort((a, b) => a.slice(PREFIX.length) - b.slice(PREFIX.length))
  const whole = await Promise.all(names.map(async n => !!await (await caches.open(n)).match(LIST)))
  return { names, whole: names.filter((_, i) => whole[i]) }
}

async function download(url) {
  const res = await fetch(url, { cache: 'no-cache', signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) })
  const html = (res.headers.get('Content-Type') || '').includes('text/html')
  // halaman error atau halaman login wifi jangan sampai tersimpan sebagai berkas kiosk
  if (!res.ok || res.redirected || html !== (url === PAGE)) throw new Error(`Berkas kiosk tidak valid: ${url}`)
  return { url, res, bytes: new Uint8Array(await res.clone().arrayBuffer()) }
}

async function downloadAll() {
  const list = await download(LIST)
  const urls = (await list.res.clone().json()).map(path => new URL(path, PAGE).href)
  return [...await Promise.all(urls.map(download)), list]
}

const sameBytes = (a, b) => a.length === b.length && a.every((v, i) => v === b[i])

async function sameAsCache(files, name) {
  const cache = await caches.open(name)
  const same = await Promise.all(files.map(async f => {
    const old = await cache.match(f.url)
    return !!old && sameBytes(f.bytes, new Uint8Array(await old.arrayBuffer()))
  }))
  return same.every(Boolean)
}

async function refresh() {
  let files = await downloadAll()
  const before = await snapshots()
  const latest = before.whole.at(-1)
  if (latest && await sameAsCache(files, latest)) return

  // situs bisa sedang diterbitkan: baru dipakai kalau dua kali unduh hasilnya sama
  const again = await downloadAll()
  if (again.length !== files.length || !again.every((f, i) => f.url === files[i].url && sameBytes(f.bytes, files[i].bytes))) {
    throw new Error('Situs sedang diperbarui')
  }
  files = again

  const last = before.names.length ? Number(before.names.at(-1).slice(PREFIX.length)) : 0
  const name = PREFIX + Math.max(Date.now(), last + 1) // tetap berurutan walau jam perangkat mundur
  try {
    const cache = await caches.open(name)
    for (const f of files) await cache.put(f.url, f.res)
  } catch (err) {
    await caches.delete(name) // penyimpanan penuh: salinan lama tetap dipakai
    throw err
  }
  // salinan sebelumnya disimpan untuk halaman yang masih memakainya
  await Promise.all(before.names.filter(n => n !== latest).map(n => caches.delete(n)))
}

let refreshing = null
function update() {
  if (!refreshing) refreshing = refresh().finally(() => { refreshing = null })
  return refreshing
}

async function answerPage(request, clientId, updated) {
  await Promise.race([updated, new Promise(r => setTimeout(r, PAGE_WAIT_MS))])
  const name = (await snapshots()).whole.at(-1)
  const page = name && await (await caches.open(name)).match(PAGE)
  if (!page) return fetch(request)
  if (clientId) pinned.set(clientId, name)
  return page
}

async function answerFile(request, clientId) {
  try {
    const name = pinned.get(clientId) || (await snapshots()).whole.at(-1)
    const hit = name && await (await caches.open(name)).match(request.url)
    if (hit) return hit
  } catch (err) {
    // penyimpanan bermasalah: ambil dari internet seperti biasa
  }
  return fetch(request)
}

self.addEventListener('install', e => {
  self.skipWaiting()
  e.waitUntil(update())
})
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('message', e => { if (e.data === 'perbarui') e.waitUntil(update().catch(() => {})) })

self.addEventListener('fetch', e => {
  const { request } = e
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    if (url.origin + url.pathname !== PAGE) return
    const updated = update().catch(() => {}) // gagal = tetap memakai salinan terakhir
    e.waitUntil(updated)
    e.respondWith(answerPage(request, e.resultingClientId, updated).catch(() => fetch(request)))
    return
  }
  e.respondWith(answerFile(request, e.clientId))
})
