// download.js — tamu membuka link dari QR: /download/#t=<token>
// Token ada di bagian "#", jadi tidak terkirim ke server hosting / tidak masuk log.
import { icon } from '../shared/icon.js'
import { api } from '../shared/api.js'
import { BRAND } from '../shared/brand.js'
import { applyTheme, themeLogo } from '../shared/theme.js'
import { photosToGif } from './gif.js'

const $ = id => document.getElementById(id)

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22,64}$/
const POLL_MS = 5000                 // cek ulang saat foto belum siap
const LATE_MS = 60 * 1000            // setelah ini tamu diberi tahu halamannya boleh ditutup
const MAX_WAIT_MS = 10 * 60 * 1000   // setelah ini tampilkan "belum tersedia"
const STATES = ['loading', 'processing', 'slow', 'error', 'ready']

let pollTimer = null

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

  if (data.theme) showTheme(data.theme)

  if (data.status === 'complete') {
    render(data)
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

// gambar dari Drive; kalau URL thumbnail gagal, coba URL cadangan sekali
function driveImage(img, url, file, size, onFail) {
  img.src = url
  img.onerror = () => {
    img.onerror = onFail || null
    img.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(file.id)}=w${size}`
  }
}

// GIF dirakit di HP tamu. Kalau gagal, bagiannya tidak muncul; foto lain tidak terpengaruh.
let gifUrl = null
let gifJob = 0

async function showGif(data) {
  const job = ++gifJob
  $('gif-section').hidden = true
  if (data.photos.length < 2) return
  try {
    const blob = await photosToGif(data.photos)
    if (job !== gifJob) return // link sudah berganti selama merakit
    if (gifUrl) URL.revokeObjectURL(gifUrl)
    gifUrl = URL.createObjectURL(blob)
    $('gif-img').src = gifUrl
    $('gif-download').href = gifUrl
    $('gif-download').download = 'photobooth.gif'
    $('gif-section').hidden = false
  } catch (err) {
    console.error('GIF gagal dirakit:', err)
  }
}

function render(data) {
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
    $('taken-at').textContent = 'Diambil ' + date.toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' })
  }

  // foto satuan baru dimuat setelah foto final tampil, supaya tidak berebut koneksi
  const startPhotos = []
  let finalSettled = false
  const releasePhotos = () => {
    if (finalSettled) return
    finalSettled = true
    startPhotos.forEach(fn => fn())
    showGif(data)
  }
  finalImg.addEventListener('load', releasePhotos, { once: true })
  finalImg.addEventListener('error', releasePhotos, { once: true })

  const grid = $('photo-grid')
  grid.replaceChildren()
  data.photos.forEach((file, i) => {
    const card = document.createElement('div')
    card.className = 'photo-card'

    const img = document.createElement('img')
    img.alt = `Foto ${i + 1}`
    img.loading = 'lazy'
    const load = () => driveImage(img, file.thumb, file, 600)
    if (finalSettled) load()
    else startPhotos.push(load)

    const link = document.createElement('a')
    link.href = file.download
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.append(icon('download-simple'), ` Foto ${i + 1}`)

    card.append(img, link)
    grid.append(card)
  })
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

function start() {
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
