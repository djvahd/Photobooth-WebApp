// gallery.js — galeri layar besar: /galeri/#k=<kunci>, link-nya dari admin (Pengaturan).
// Hanya menampilkan foto yang disetujui tamu di kiosk; penyaringannya di backend (gas/Gallery.js).
import { hidePreloader } from '../shared/preloader.js'
import { api } from '../shared/api.js'
import { applyTheme, themeLogo } from '../shared/theme.js'
import { pickPage } from './pages.js'

const REFRESH_MS = 30 * 1000
const PAGE_MS = 8 * 1000
const FADE_MS = 500
const IMAGE_TIMEOUT_MS = 15 * 1000 // gambar yang menggantung tidak boleh menahan pembaruan daftar

const $ = id => document.getElementById(id)
const wall = $('wall')
const loaded = new Map() // id → <img> yang sudah termuat
const shownAt = new Map() // id → giliran terakhir tampil
let photos = []
let page = []
let turn = 0

const say = text => {
  $('message').textContent = text
  if (text) wall.querySelectorAll('.skeleton').forEach(s => s.remove()) // tidak ada foto yang akan datang sebentar lagi
}

function readKey() {
  const key = new URLSearchParams(location.hash.slice(1)).get('k')
  return /^[0-9a-f]{32}$/.test(key || '') ? key : null
}

// alamat cadangan sama dengan halaman unduh
function loadImage({ id, url }) {
  return new Promise(resolve => {
    const img = new Image()
    setTimeout(() => resolve(null), IMAGE_TIMEOUT_MS) // dicoba lagi di pembaruan berikutnya
    img.alt = ''
    img.referrerPolicy = 'no-referrer'
    img.onload = () => resolve(img)
    img.onerror = () => {
      img.onerror = () => resolve(null)
      img.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w1080`
    }
    img.src = url
  })
}

function setPhotos(next) {
  photos = next
  const ids = new Set(photos.map(p => p.id))
  for (const id of loaded.keys()) if (!ids.has(id)) loaded.delete(id)
  // foto yang sedang tampil dikeluarkan dari galeri: jangan tunggu giliran berikutnya
  if (page.some(id => !ids.has(id))) showPage()
}

let themeSign = ''
function showTheme(theme) {
  const sign = JSON.stringify(theme)
  if (sign === themeSign) return
  themeSign = sign
  try {
    applyTheme(theme)
  } catch (err) {
    applyTheme(null) // warna tidak terbaca: tampilan standar
  }
  $('event-name').textContent = theme ? theme.name : 'Photobooth'
  document.title = `Galeri · ${theme ? theme.name : 'Photobooth'}`
  $('logo').src = (theme && (theme.logo ? theme.logo.small : themeLogo(theme))) || '../shared/logo.svg'
}

async function refresh() {
  const key = readKey()
  if (!key) return say('Link galeri tidak lengkap. Buka lagi dari halaman admin, menu Pengaturan.')
  try {
    const data = await api('getGallery', { key }, { timeoutMs: 20000 })
    if (key !== readKey()) return
    showTheme(data.theme)
    setPhotos(data.photos) // yang dikeluarkan hilang dulu, baru yang baru dimuat
    // satu per satu, supaya koneksi acara tidak dihabiskan galeri
    for (const photo of data.photos) {
      if (loaded.has(photo.id)) continue
      const img = await loadImage(photo)
      if (!img) continue
      loaded.set(photo.id, img)
      if (!page.length) { say(''); showPage() }
    }
    say(loaded.size ? '' : data.photos.length ? 'Fotonya belum bisa dimuat. Halaman ini mencoba lagi sendiri.' : 'Belum ada foto. Setelah berfoto, centang “Tampilkan di layar besar” di photobooth.')
  } catch (err) {
    if (err.code === 'not_found') {
      setPhotos([])
      say('Link galeri ini tidak aktif. Buka link terbaru dari halaman admin, menu Pengaturan.')
    } else if (!loaded.size) { // gangguan sesaat: foto yang ada tetap tampil
      say(err.network ? 'Belum bisa terhubung ke server. Halaman ini mencoba lagi sendiri.' : 'Galeri belum bisa dibuka. Halaman ini mencoba lagi sendiri.')
    }
  }
}

let changing = 0
function showPage() {
  const mine = ++changing
  const ready = photos.filter(p => loaded.has(p.id)).map(p => {
    const img = loaded.get(p.id)
    return { id: p.id, aspect: img.naturalWidth / img.naturalHeight, last: shownAt.get(p.id) || 0 }
  })
  const next = pickPage(ready, wall.clientWidth / wall.clientHeight, 0.02 * innerWidth / wall.clientHeight)
  if (!next.length && !page.length) return // foto pertama belum ada: bentuk kosongnya tetap tampil
  if (next.length && next.length === page.length && next.every(id => page.includes(id))) return
  page = next
  turn++
  page.forEach(id => shownAt.set(id, turn))
  wall.classList.add('is-changing')
  setTimeout(() => {
    if (mine !== changing) return
    wall.replaceChildren(...page.map(id => loaded.get(id)).filter(Boolean))
    wall.classList.remove('is-changing')
  }, wall.children.length ? FADE_MS : 0)
}

async function loop() {
  await refresh()
  setTimeout(loop, REFRESH_MS)
}

// layar tidak tidur selama galeri tampil
const keepAwake = () => { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').catch(() => {}) }
document.addEventListener('visibilitychange', keepAwake)
document.addEventListener('click', () => { if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {}) })
window.addEventListener('hashchange', refresh)

keepAwake()
hidePreloader()
loop()
setInterval(showPage, PAGE_MS)
