// download.js — tamu membuka link dari QR: /download/#t=<token>
// Token ada di bagian "#", jadi tidak terkirim ke server hosting / tidak masuk log.
import { icon } from '../shared/icon.js'
import { api } from '../shared/api.js'
import { BRAND } from '../shared/brand.js'
import { applyTheme, themeLogo } from '../shared/theme.js'
import { setLang, getLang, locale } from '../shared/i18n.js'
import { setupLive } from './live.js'
import { setupShare } from './share.js'
import { needsGif, photosToGif } from './gif.js'
import { hidePreloader } from '../shared/preloader.js'

const $ = id => document.getElementById(id)

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22,64}$/
const POLL_MS = 5000                 // cek ulang saat foto belum siap
const LATE_MS = 60 * 1000            // setelah ini tamu diberi tahu halamannya boleh ditutup
const MAX_WAIT_MS = 10 * 60 * 1000   // setelah ini tampilkan "belum tersedia"
const LIVE_POLL_MS = 15 * 1000         // live photo menyusul setelah fotonya
const LIVE_FRESH_MS = 24 * 60 * 60 * 1000 // sesi lebih lama dari ini tidak ditunggu lagi
const STATES = ['loading', 'processing', 'slow', 'error', 'ready']

let pollTimer = null
let live = null
let finalShown = null // selesai saat foto final tampil (atau gagal)
let gifJob = 0
let gifUrl = null

function showState(name) {
  STATES.forEach(s => { $('state-' + s).hidden = s !== name })
}

function readToken() {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('t')
  const fromQuery = new URLSearchParams(location.search).get('t')
  const token = fromHash || fromQuery
  return token && TOKEN_PATTERN.test(token) ? token : null
}

function showError(title, text, canRetry) {
  $('error-title').textContent = title
  $('error-text').textContent = text
  $('error-retry').hidden = !canRetry
  showState('error')
}

const PROCESSING = {
  sending: ['Fotomu sedang dikirim', 'Halaman ini menampilkan fotomu begitu siap. Biarkan tetap terbuka ya.'],
  late: ['Fotomu belum sampai', 'Kiriman dari photobooth sedang lambat. Halaman ini boleh ditutup; simpan link-nya dan buka lagi nanti.'],
  offline: ['Belum bisa terhubung', 'Periksa internet di HP-mu. Halaman ini mencoba lagi otomatis.']
}

function showProcessing(kind, detail) {
  const [title, text] = PROCESSING[kind]
  $('processing-title').textContent = title
  $('processing-text').textContent = text
  $('processing-detail').textContent = detail
  showState('processing')
}

async function load(token, startedAt) {
  clearTimeout(pollTimer)

  let data
  try {
    data = await api('getDownload', { token }, { timeoutMs: 30000 })
  } catch (err) {
    if (readToken() !== token) return
    if (err.network) {
      // koneksi HP bermasalah: coba lagi diam-diam
      showProcessing('offline', 'Mencoba lagi…')
      pollTimer = setTimeout(() => load(token, startedAt), POLL_MS)
      return
    }
    if (err.code === 'deleted') return showError('Foto ini sudah dihapus', 'Foto dari sesi ini sudah dihapus oleh penyelenggara dan tidak bisa dibuka lagi.', false)
    console.error('Foto gagal diminta:', err)
    showError('Fotomu belum bisa dibuka', 'Ada gangguan di server. Tunggu sebentar, lalu ketuk Coba lagi. Link ini tetap berlaku.', true)
    return
  }

  if (readToken() !== token) return // link sudah berganti selama menunggu jawaban
  if (data.theme) showTheme(data.theme)

  if (data.status === 'complete') {
    render(data, token)
    waitForLive(data, token, Date.now())
    return
  }

  showProcessing(Date.now() - startedAt < LATE_MS ? 'sending' : 'late', data.expected
    ? `${data.received} dari ${data.expected} file sudah diterima`
    : 'Menunggu foto dari photobooth…')

  if (Date.now() - startedAt < MAX_WAIT_MS) {
    pollTimer = setTimeout(() => load(token, startedAt), POLL_MS)
  } else {
    showState('slow')
  }
}

// Fotonya sudah tampil; hanya live photo yang masih ditunggu. Kiosk bisa saja batal mengirimnya, jadi ada batasnya.
function waitForLive(data, token, startedAt) {
  const waiting = data.videosPending > 0 && Date.now() - Date.parse(data.createdAt) < LIVE_FRESH_MS && Date.now() - startedAt < MAX_WAIT_MS
  live.update(data.videos || [], waiting) // backend lama tidak mengirim videos
  if (needsGif(data.photos, data.videos || [], waiting)) showGif(data.photos)
  if (!waiting) return
  pollTimer = setTimeout(async () => {
    const next = await api('getDownload', { token }, { timeoutMs: 30000 }).catch(() => null)
    if (readToken() === token) waitForLive(next && next.status === 'complete' ? next : data, token, startedAt)
  }, LIVE_POLL_MS)
}

// Pengganti live photo. Dirakit di HP tamu; kalau gagal, bagiannya tidak muncul dan foto lain tidak terpengaruh.
async function showGif(photos) {
  const job = ++gifJob
  const alive = () => job === gifJob // false begitu link berganti
  try {
    await finalShown // jangan berebut koneksi dengan foto final
    const blob = await photosToGif(photos, alive)
    if (!alive()) return
    if (gifUrl) URL.revokeObjectURL(gifUrl)
    gifUrl = URL.createObjectURL(blob)
    $('gif-img').src = gifUrl
    $('gif-download').href = gifUrl
    $('gif-section').hidden = false
  } catch (err) {
    console.warn('GIF tidak bisa dirakit:', err)
  }
}

// gambar dari Drive; kalau URL thumbnail gagal, coba URL cadangan sekali
// selama dimuat, wadahnya (is-waiting) menampilkan bingkai kosong, bukan ikon gambar rusak
function driveImage(img, url, file, size, onFail) {
  const box = img.parentElement
  const settle = () => box.classList.remove('is-waiting')
  box.classList.add('is-waiting')
  img.src = url
  img.onload = settle
  img.onerror = () => {
    img.onerror = () => { settle(); if (onFail) onFail() }
    img.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(file.id)}=w${size}`
  }
}

function render(data, token) {
  gifJob++
  $('gif-section').hidden = true
  const finalImg = $('final-img')
  finalImg.fetchPriority = 'high'
  finalImg.hidden = false
  $('final-error').hidden = true
  driveImage(finalImg, data.final.medium, data.final, 1080, () => {
    finalImg.hidden = true
    $('final-error').hidden = false
  })
  $('final-download').href = data.final.download

  if (data.createdAt) {
    const date = new Date(data.createdAt)
    $('taken-at').textContent = 'Diambil ' + date.toLocaleString(locale(), { dateStyle: 'long', timeStyle: 'short' })
  }

  if (data.english) $('lang-btn').hidden = false
  // backend lama tidak mengirimnya; kosong = tidak dibatasi
  $('expires-at').hidden = !data.expiresAt
  if (data.expiresAt) $('expires-at').textContent = `Unduh sebelum ${new Date(data.expiresAt).toLocaleDateString(locale(), { dateStyle: 'long' })}. Setelah itu fotonya bisa dihapus penyelenggara.`

  // foto satuan baru dimuat setelah foto final tampil, supaya tidak berebut koneksi
  const startPhotos = []
  let finalSettled = false
  let finalDone
  finalShown = new Promise(resolve => { finalDone = resolve })
  const releasePhotos = () => {
    if (finalSettled) return
    finalSettled = true
    startPhotos.forEach(fn => fn())
    finalDone()
  }
  finalImg.addEventListener('load', releasePhotos, { once: true })
  finalImg.addEventListener('error', releasePhotos, { once: true })

  const grid = $('photo-grid')
  grid.replaceChildren()
  const cards = data.photos.map((file, i) => {
    const card = document.createElement('div')
    card.className = 'photo-card'

    const img = document.createElement('img')
    img.alt = `Foto ${i + 1}`
    img.loading = 'lazy'
    const load = () => driveImage(img, file.thumb, file, 600, () => media.classList.add('is-broken'))
    if (finalSettled) load()
    else startPhotos.push(load)

    const link = document.createElement('a')
    link.href = file.download
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.append(icon('download-simple'), ` Foto ${i + 1}`)

    const media = document.createElement('div')
    media.className = 'photo-media is-waiting'
    const broken = document.createElement('p')
    broken.className = 'photo-error muted small'
    broken.textContent = 'Foto tidak bisa ditampilkan di sini.'
    media.append(img, broken) // img tetap yang pertama (live.js)
    card.append(media, link)
    grid.append(card)
    return { media, link, file }
  })
  if (live) live.stop()
  live = setupLive(token, cards)
  const share = setupShare(token, data, data.theme)
  finalImg.addEventListener('load', share.prepare, { once: true })
  $('photos-section').hidden = data.photos.length === 0

  showState('ready')
}

function setupBranding() {
  $('event-name').textContent = BRAND.EVENT_NAME
  document.title = `Fotomu · ${BRAND.EVENT_NAME}`
  if (BRAND.EVENT_LOGO) {
    $('brand-logo-img').src = BRAND.EVENT_LOGO
    $('brand-logo').hidden = false
  }
}

// tema saat sesi ini dibuat, bukan tema yang sedang aktif
let themed = false

function showTheme(theme) {
  if (themed) return // halaman ini mengecek ulang berkala
  themed = true
  try {
    applyTheme(theme)
  } catch (err) {
    return // warna tidak terbaca: tampilan standar, foto tetap tampil
  }
  $('event-name').textContent = theme.name
  document.title = `Fotomu · ${theme.name}`
  const logo = themeLogo(theme)
  $('brand-logo').hidden = !logo && !theme.logo
  if (logo) $('brand-logo-img').src = logo
  if (theme.logo) driveImage($('brand-logo-img'), theme.logo.small, theme.logo, 400)
}

// l=en di link: tamu memakai bahasa Inggris di kiosk
function showLang() {
  const english = new URLSearchParams(location.hash.slice(1)).get('l') === 'en'
  setLang(english ? 'en' : 'id')
  $('lang-btn').textContent = english ? 'Bahasa Indonesia' : 'English'
  if (english) $('lang-btn').hidden = false
}

$('lang-btn').addEventListener('click', () => {
  const params = new URLSearchParams(location.hash.slice(1))
  if (getLang() === 'en') params.delete('l')
  else params.set('l', 'en')
  location.replace('#' + params) // hashchange memuat ulang isinya, termasuk tanggal
})

function start() {
  gifJob++ // GIF dari link sebelumnya berhenti dirakit
  showLang()
  const token = readToken()
  if (!token) {
    showError('Link tidak lengkap', 'Pindai ulang QR di layar photobooth, atau buka link lengkapnya tanpa ada bagian yang terpotong.', false)
    return
  }
  showState('loading')
  load(token, Date.now())
}

$('slow-retry').addEventListener('click', start)
$('error-retry').addEventListener('click', start)
window.addEventListener('hashchange', start)

setupBranding()
start()
hidePreloader()
