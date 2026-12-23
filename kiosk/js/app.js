// app.js — alur kiosk:
//   (pairing) → Awal → Studio (pilih layout + kamera) → Review/Ulangi → QR → Awal
import { CONFIG } from './config.js'
import { api } from '../../shared/api.js'
import { getDevice, setDevice, clearDevice, kioskApi } from './device.js'
import { outbox } from './db.js'
import { saveDraft, clearDraft, readDraft } from './draft.js'
import { kick, onUploadState, getUploadState, refreshCounts, retryFailed } from './uploader.js'
import {
  startCamera, stopCamera, capturePhoto, cameraErrorMessage, listCameras, currentDeviceId,
  getCameraChoice, setCameraChoice, missingCamera, onCameraLost, onCamerasChanged
} from './camera.js'
import { composeImage } from './compose.js'
import { loadTemplates, fetchTemplates, themeTemplates, getFrameSrc, preloadFrames } from './templates.js'
import { NO_FILTER, lookOptions } from './looks.js'
import { renderFilterBar, startLivePreview } from './look-bar.js'
import { editDecor } from './decor.js'
import { NO_THEME, cachedTheme, updateTheme, storeTheme, sameTheme } from './theme.js'
import { applyTheme } from '../../shared/theme.js'
import qrcode from '../../shared/vendor/qrcode.mjs'

const $ = id => document.getElementById(id)
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

const SCREENS = ['pair', 'home', 'camera', 'review', 'done']
const video = $('video')
const stage = video.parentElement

let currentScreen = null
let screenTimers = []   // dibersihkan setiap pindah layar
let flowId = 0          // naik setiap pindah layar, untuk membatalkan alur async yang basi

// data sesi yang sedang berjalan
let session = null
let stopPreview = () => {} // pratinjau filter di layar kamera

/* =========================
   NAVIGASI
========================= */

function show(name) {
  clearTimers()
  flowId++
  stopPreview()
  if ($('discard-dialog').open) $('discard-dialog').close()
  if ($('decor-dialog').open) $('decor-dialog').close()
  SCREENS.forEach(s => { $('screen-' + s).hidden = s !== name })
  currentScreen = name
  document.body.dataset.screen = name
}

function clearTimers() {
  screenTimers.forEach(t => clearTimeout(t))
  screenTimers = []
}

function after(ms, fn) {
  screenTimers.push(setTimeout(fn, ms))
}

// hitung mundur teks di layar, lalu panggil onDone
function countdownText(el, seconds, onDone) {
  let left = seconds
  el.textContent = left
  const tick = () => {
    left--
    el.textContent = Math.max(left, 0)
    if (left <= 0) onDone()
    else after(1000, tick)
  }
  after(1000, tick)
}

document.addEventListener('click', e => {
  const target = e.target.closest('[data-action="home"]')
  if (target) goHome()
})

/* =========================
   PAIRING
========================= */

function showPair(message) {
  stopCamera(video)
  show('pair')
  const err = $('pair-error')
  err.hidden = !message
  err.textContent = message || ''
  $('pair-code').value = ''
  $('pair-code').focus()
}

$('pair-form').addEventListener('submit', async e => {
  e.preventDefault()
  const code = $('pair-code').value.replace(/\D/g, '')
  const name = $('pair-name').value.trim() || 'Kiosk'
  const err = $('pair-error')
  const btn = $('pair-submit')

  if (code.length !== 6) {
    err.textContent = 'Kode pairing harus 6 digit'
    err.hidden = false
    return
  }

  btn.disabled = true
  btn.textContent = 'Menghubungkan…'
  try {
    const result = await api('pairDevice', { code, name })
    revoked = false
    setDevice(result.deviceToken, result.name)
    retryFailed() // termasuk sesi lama yang ditolak sebelum pairing ulang
    goHome()
  } catch (error) {
    err.textContent = error.message
    err.hidden = false
  } finally {
    btn.disabled = false
    btn.textContent = 'Hubungkan'
  }
})

let revoked = false // akses dicabut saat tamu sedang berfoto; pairing menunggu sesinya selesai

function handleUnauthorized() {
  if (session && session.photos.some(Boolean)) {
    revoked = true
    return
  }
  revoked = false
  clearDevice()
  showPair('Akses kiosk ini dicabut atau belum terdaftar. Hubungkan ulang dengan kode baru dari admin.')
}

/* =========================
   HALAMAN AWAL
========================= */

let shownTheme = null          // yang sedang tampil
let latestTheme = NO_THEME     // yang terbaru dari server; baru dipakai di layar awal

function showTheme() {
  if (shownTheme === latestTheme) return
  try {
    applyTheme(latestTheme.theme)
  } catch (err) {
    console.error('Tema tidak bisa dipakai:', err)
    latestTheme = NO_THEME
    applyTheme(null)
  }
  shownTheme = latestTheme
  const { theme, logo } = shownTheme

  const name = theme ? theme.name : CONFIG.EVENT_NAME
  const logoSrc = theme ? logo : CONFIG.EVENT_LOGO
  $('event-name').textContent = name
  $('event-tagline').textContent = theme ? theme.tagline : CONFIG.EVENT_TAGLINE
  document.title = name
  $('brand-logo').hidden = !logoSrc
  if (logoSrc) $('brand-logo-img').src = logoSrc
  $('studio-name').textContent = name
  $('studio-logo').hidden = !logoSrc
  if (logoSrc) $('studio-logo').src = logoSrc
}

let themeRequest = 0

async function receiveTheme(theme) {
  const mine = ++themeRequest
  const next = await updateTheme(latestTheme, theme)
  if (next === latestTheme) return
  if (!sameTheme(next.theme, latestTheme.theme)) {
    // tema dan frame-nya berganti bersama: kalau daftar frame belum bisa dimuat, tunggu heartbeat berikutnya
    let list
    try {
      list = await fetchTemplates()
    } catch (err) {
      return
    }
    await preloadFrames(themeTemplates(list, next.theme))
    if (mine !== themeRequest) return
    templatesCache = list
  }
  if (mine !== themeRequest) return
  latestTheme = next
  storeTheme(next)
  if (currentScreen === 'home') showTheme() // di tengah sesi tamu: goHome yang memasangnya
}

let templatesCache = null
let templatesLoading = null // permintaan yang sedang berjalan, dipakai bersama

function warmTemplates() {
  templatesLoading = loadTemplates().then(list => {
    templatesCache = list
    preloadFrames(themeTemplates(list, latestTheme.theme))
    return list
  })
  templatesLoading.catch(err => {
    if (err.code === 'unauthorized') handleUnauthorized()
  })
  return templatesLoading
}

function goHome() {
  if (!getDevice()) return showPair()
  stopCamera(video)
  if (session) clearDraft() // tanpa sesi: cadangan yang gagal dipulihkan tidak ikut terhapus
  session = null
  if (revoked) return handleUnauthorized()
  setFlash(false)
  showTheme()
  show('home')

  // siapkan template di belakang layar supaya layar berikutnya cepat
  warmTemplates()
  sendHeartbeat()
  checkCamera()
}

$('start-btn').addEventListener('click', () => {
  enterFullscreen()
  openStudio()
})

/* =========================
   STUDIO: PILIH LAYOUT
========================= */

let layouts = []        // frame yang bisa dipilih tamu di sesi ini
let layoutPicked = false // tamu sudah memilih sendiri → pemotretan boleh mulai otomatis

async function openStudio() {
  show('camera')
  const myFlow = flowId
  layouts = []
  layoutPicked = false
  guestLook = {}
  session = null
  $('layout-panel').hidden = true
  $('guide').open = matchMedia('(min-width: 901px) and (orientation: landscape)').matches
  setMode('loading')

  after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, goHome)

  let list
  try {
    // belum siap: tunggu permintaan yang sudah berjalan (jangan buat yang baru)
    list = templatesCache || await (templatesLoading || warmTemplates())
  } catch (error) {
    if (myFlow !== flowId || error.code === 'unauthorized') return // unauthorized: sudah ditangani warmTemplates
    return showStudioError(error.message, openStudio)
  }
  if (myFlow !== flowId) return
  list = themeTemplates(list, shownTheme.theme)

  // layout pertama yang frame-nya bisa dimuat langsung terpilih, supaya tamu segera melihat kamera
  for (const template of list) {
    try {
      const frameSrc = await getFrameSrc(template)
      if (myFlow !== flowId) return
      session = newSession(template, frameSrc)
      break
    } catch (error) {
      if (myFlow !== flowId) return
      if (error.code === 'unauthorized') return handleUnauthorized()
    }
  }
  if (!session) return showStudioError('Frame belum bisa dimuat. Periksa internet, lalu coba lagi.', openStudio)

  layouts = list
  renderLayouts()
  openCamera(session.photos.map((_, i) => i))
}

function newSession(template, frameSrc) {
  const now = new Date()
  return {
    // dibuat di awal supaya sesi yang dipulihkan setelah crash tidak tersimpan dua kali
    sessionId: newSessionId(now),
    downloadToken: randomToken(),
    startedAt: now.toISOString(),
    template,
    theme: shownTheme.theme,
    look: firstLook(template),
    frameSrc,
    photos: new Array(template.config.slots.length).fill(null),
    final: null
  }
}

/* filter dan fish eye: satu pilihan untuk semua foto di sesi ini */
let guestLook = {} // yang diketuk tamu; dibawa saat layout diganti

function firstLook(template) {
  const options = lookOptions(shownTheme.theme, template)
  // gaya siap pakai membawa filternya sendiri; frame biasa meneruskan pilihan tamu
  const own = template.filter && template.filter !== NO_FILTER
  return { filter: !own && options.filters.includes(guestLook.filter) ? guestLook.filter : options.filter, fisheye: options.fisheye && !!guestLook.fisheye }
}

const lookOf = s => Object.assign({ date: s.startedAt }, s.look)

let drawThumbs = () => {}

function renderStudioLooks() {
  drawThumbs = renderFilterBar($('filter-bar'), {
    options: lookOptions(session.theme, session.template),
    look: lookOf(session),
    onChange: change => {
      if (mode !== 'ready') return
      Object.assign(session.look, change)
      Object.assign(guestLook, change)
      armStart() // tamu masih memilih: jangan difoto dulu
    }
  })
  // mengulang foto: filter diganti di layar review, karena berlaku untuk semua foto
  if (session.photos.some(Boolean)) $('filter-bar').hidden = true
}

function renderLayouts() {
  $('layout-list').replaceChildren(...layouts.map(template => {
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'layout-card'
    card.dataset.id = template.id

    const thumb = document.createElement('span')
    thumb.className = 'layout-thumb'
    const img = document.createElement('img')
    img.alt = ''
    thumb.append(img)

    const name = document.createElement('span')
    name.className = 'layout-name'
    name.textContent = template.name

    const count = document.createElement('span')
    count.className = 'layout-count'
    count.textContent = `${template.config.slots.length} foto`

    card.append(thumb, name, count)
    card.addEventListener('click', () => pickLayout(template))

    // pratinjau dengan kotak bernomor
    getFrameSrc(template)
      .then(src => composeImage(template, [], src, { width: 320, placeholders: true, type: 'image/png' }))
      .then(dataUrl => { img.src = dataUrl })
      .catch(() => { thumb.textContent = 'Pratinjau tidak tersedia' })
    return card
  }))
  markLayout(session.template)
}

function markLayout(template, loading) {
  for (const card of $('layout-list').children) {
    const active = card.dataset.id === template.id
    card.setAttribute('aria-pressed', active)
    card.classList.toggle('is-loading', active && !!loading)
  }
}

let pickRequest = 0 // naik setiap ketukan; hanya pilihan terakhir yang dipakai

async function pickLayout(template) {
  if (mode !== 'ready') return
  const myFlow = flowId
  const mine = ++pickRequest
  clearTimers() // jangan mulai memotret dengan layout lama selagi yang baru dimuat
  after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, goHome)
  $('shoot-btn').disabled = true
  markLayout(template, true)

  let frameSrc
  let failed = null
  try {
    frameSrc = await getFrameSrc(template)
  } catch (error) {
    failed = error
  }
  if (myFlow !== flowId || mine !== pickRequest) return
  $('shoot-btn').disabled = false
  if (failed) {
    if (failed.code === 'unauthorized') return handleUnauthorized()
    markLayout(session.template)
    armStart()
    $('camera-hint').textContent = 'Layout itu belum bisa dimuat (periksa internet). Pilih yang lain.'
    return
  }

  layoutPicked = true
  session = newSession(template, frameSrc)
  pendingShots = session.photos.map((_, i) => i)
  markLayout(template)
  renderStudioLooks()
  showShot(0)
  armStart()
}

/* =========================
   STUDIO: KAMERA
========================= */

let pendingShots = [] // foto yang belum diambil di layar kamera ini
let mode = 'loading'  // loading | ready | shooting | error

function setMode(next) {
  mode = next
  const photos = session ? session.photos : []
  $('screen-camera').dataset.mode = next
  $('camera-loading').hidden = next !== 'loading'
  $('camera-error').hidden = next !== 'error'
  $('countdown').hidden = true
  $('layout-panel').inert = next !== 'ready'
  $('camera-actions').inert = next !== 'ready'
  $('filter-bar').inert = next !== 'ready'
  $('shoot-btn').disabled = next !== 'ready'
  // sebagian foto sudah diambil: "Kembali" akan membuangnya, jadi tidak ditawarkan
  $('camera-back').hidden = next === 'shooting' || next === 'error' || (photos.some(Boolean) && !photos.every(Boolean))
  if (next !== 'ready') $('camera-hint').textContent = ''
}

// kotak foto di frame: menentukan bagian gambar kamera yang dilihat tamu dan yang dipotret
function slotAspect(index) {
  const slot = session.template.config.slots[index]
  return slot.w / slot.h
}

let shownShot = 0

function showShot(index) {
  shownShot = index
  stage.style.setProperty('--shot', slotAspect(index))
  $('shot-progress').textContent = session.photos[index]
    ? `Ulangi foto ${index + 1}`
    : `Foto ${index + 1} dari ${session.photos.length}`
}

async function openCamera(indices) {
  show('camera')
  pendingShots = indices
  const myFlow = flowId

  // layout hanya bisa diganti sebelum ada foto
  const canPick = layouts.length > 1 && !session.photos.some(Boolean)
  $('layout-panel').hidden = !canPick
  $('guide-layout').hidden = !canPick
  setMode('loading')
  showShot(indices[0])

  // kamera tidak kunjung siap (mis. izin tidak dijawab) → jangan macet di layar ini
  after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, leaveCamera)

  try {
    await startCamera(video)
  } catch (err) {
    if (myFlow === flowId) showCameraError(err, indices)
    return
  }
  cameraReady(myFlow)
}

function cameraReady(myFlow) {
  if (myFlow !== flowId) {
    if (currentScreen !== 'camera') stopCamera(video) // layar sudah ditinggalkan: matikan kamera
    return
  }
  setMode('ready')
  renderSwitchButton()
  renderStudioLooks()
  stopPreview()
  stopPreview = startLivePreview(video, $('camera-fx'), () => ({ look: lookOf(session), aspect: slotAspect(shownShot), drawThumbs }))
  armStart()
}

// Mulai otomatis hanya kalau tidak ada lagi yang harus dipilih tamu;
// kalau tidak, kiosk yang ditinggalkan akan memotret ruangan kosong.
function armStart() {
  clearTimers()
  const hint = $('camera-hint')
  if ($('layout-panel').hidden || layoutPicked) {
    const left = document.createElement('b')
    hint.replaceChildren('Otomatis mulai dalam ', left, ' detik')
    countdownText(left, CONFIG.AUTO_START_SECONDS, begin)
  } else {
    hint.textContent = 'Pilih layout, lalu tekan tombol bulat'
    after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, goHome)
  }
}

function begin() {
  if (mode === 'ready' && !$('shoot-btn').disabled) shoot(pendingShots, flowId)
}

$('shoot-btn').addEventListener('click', begin)
$('camera-back').addEventListener('click', leaveCamera)

let flashOn = false // layar menyala putih tepat sebelum memotret, sebagai lampu

function setFlash(on) {
  flashOn = on
  $('flash-btn').setAttribute('aria-pressed', on)
  $('flash-btn').textContent = on ? 'Kilat: nyala' : 'Kilat: mati'
}

$('flash-btn').addEventListener('click', () => setFlash(!flashOn))

async function renderSwitchButton() {
  const cameras = await listCameras().catch(() => [])
  $('switch-btn').hidden = cameras.length < 2
}

// Hanya untuk sesi ini: pilihan operator di pengaturan kiosk tidak berubah.
$('switch-btn').addEventListener('click', async () => {
  if (mode !== 'ready' || $('shoot-btn').disabled) return
  const myFlow = flowId
  const before = currentDeviceId()
  clearTimers()
  after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, leaveCamera)
  setMode('loading')
  try {
    const cameras = await listCameras()
    if (myFlow !== flowId) return
    const next = cameras[(cameras.findIndex(c => c.deviceId === before) + 1) % cameras.length]
    await startCamera(video, next)
  } catch (err) {
    if (myFlow === flowId) openCamera(pendingShots) // kamera itu tidak bisa dipakai: kembali ke yang biasa
    return
  }
  cameraReady(myFlow)
})

// ulangi foto: foto lain sudah ada, jadi kembali ke review; selain itu ke awal
function leaveCamera() {
  if (session && session.photos.every(Boolean)) openReview()
  else goHome()
}

function showCameraError(err, indices) {
  stopCamera(video)
  showStudioError(cameraErrorMessage(err), () => openCamera(indices))
}

function showStudioError(text, retry) {
  stopPreview()
  clearTimers()
  setMode('error')
  $('camera-error-text').textContent = text
  $('camera-retry').onclick = retry
  $('camera-leave').textContent = session && session.photos.every(Boolean) ? 'Pakai foto sebelumnya' : 'Kembali ke awal'
  $('camera-leave').onclick = leaveCamera
  after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, leaveCamera)
}

// kamera dicabut saat dipakai: langsung beralih ke kamera lain, foto yang sudah diambil tetap ada
onCameraLost(() => {
  if (currentScreen === 'camera' && pendingShots.length) openCamera(pendingShots)
})

// kamera dipasang lagi: coba otomatis, tanpa menunggu tombol "Coba lagi"
onCamerasChanged(() => {
  checkCamera()
  if (currentScreen !== 'camera' || !session) return
  if (mode === 'error') openCamera(pendingShots)
  else renderSwitchButton()
})

let cameraMissing = null // nama kamera pilihan operator yang tidak terpasang

async function checkCamera() {
  const missing = await missingCamera()
  if (missing === cameraMissing) return
  cameraMissing = missing
  renderStatus(getUploadState())
  sendHeartbeat()
}

async function shoot(indices, myFlow) {
  clearTimers()
  setMode('shooting')

  for (let n = 0; n < indices.length; n++) {
    const index = indices[n]
    pendingShots = indices.slice(n)
    showShot(index)

    await bigCountdown(CONFIG.COUNTDOWN_SECONDS, myFlow)
    if (myFlow !== flowId) return

    try {
      if (flashOn) {
        $('flash').classList.add('is-lit')
        await wait(CONFIG.FLASH_MS)
        if (myFlow !== flowId) return
      }
      session.photos[index] = capturePhoto(video, CONFIG.PHOTO_MAX_SIZE, CONFIG.PHOTO_QUALITY, slotAspect(index))
    } catch (err) {
      // kamera terputus di tengah sesi: foto yang sudah diambil tetap disimpan
      return showCameraError(err, indices.slice(n))
    } finally {
      $('flash').classList.remove('is-lit')
    }
    pendingShots = indices.slice(n + 1) // foto ini sudah aman, jangan diulang kalau kamera lepas sekarang
    saveDraft(session)
    flash()
    await wait(CONFIG.BETWEEN_SHOTS_MS)
    if (myFlow !== flowId) return
  }

  openReview()
}

async function bigCountdown(seconds, myFlow) {
  const el = $('countdown')
  el.hidden = false
  for (let s = seconds; s > 0; s--) {
    if (myFlow !== flowId) return
    const num = document.createElement('span')
    num.textContent = s
    el.replaceChildren(num)
    await wait(1000)
  }
  el.hidden = true
  el.replaceChildren()
}

function flash() {
  const el = $('flash')
  el.classList.remove('is-on')
  void el.offsetWidth // ulang animasi
  el.classList.add('is-on')
}

/* =========================
   REVIEW
========================= */

async function openReview() {
  show('review')
  const myFlow = flowId
  const list = $('review-photos')
  list.replaceChildren()

  session.photos.forEach((src, i) => {
    const item = document.createElement('div')
    item.className = 'review-photo'

    const img = document.createElement('img')
    img.src = src
    img.alt = `Foto ${i + 1}`
    img.style.aspectRatio = Math.max(slotAspect(i), 0.75)

    const num = document.createElement('span')
    num.className = 'num'
    num.textContent = i + 1

    const retake = document.createElement('button')
    retake.type = 'button'
    retake.className = 'btn'
    retake.textContent = '↺ Ulangi'
    retake.addEventListener('click', () => openCamera([i]))

    item.append(img, num, retake)
    list.append(item)
  })

  $('review-final').removeAttribute('src')
  const drawReviewThumbs = renderFilterBar($('review-filter-bar'), {
    options: lookOptions(session.theme, session.template),
    look: lookOf(session),
    onChange: change => {
      if (finishing) return
      session.look = Object.assign({}, session.look, change)
      saveDraft(session)
      drawFirst()
      renderFinal(myFlow)
    }
  })
  $('decor-btn').hidden = !(session.theme && session.theme.options && session.theme.options.stickers)
  const first = new Image()
  const drawFirst = () => { if (myFlow === flowId) drawReviewThumbs(first, first.naturalWidth, first.naturalHeight) }
  first.onload = drawFirst
  first.src = session.photos[0]
  renderFinal(myFlow)
}

let composing = 0 // naik setiap kali hasil akhir disusun; hanya yang terakhir dipakai

async function renderFinal(myFlow) {
  const mine = ++composing
  const confirmBtn = $('confirm-btn')
  clearTimers() // waktu habis di tengah penyusunan akan menyimpan hasil yang lama
  confirmBtn.disabled = true
  $('decor-btn').disabled = true
  $('review-final').classList.add('is-stale')
  reviewError('')

  let result
  try {
    result = await composeFinal(session)
  } catch (error) {
    if (myFlow !== flowId || mine !== composing) return
    reviewError('Foto gagal diproses. Ulangi salah satu foto, atau panggil petugas.')
    after(CONFIG.REVIEW_TIMEOUT_SECONDS * 1000, goHome)
    return
  }
  if (myFlow !== flowId || mine !== composing) return
  session.final = result.final
  if (result.withoutFrame) reviewError('Frame gagal dimuat, jadi foto disimpan tanpa frame.')
  else if (result.missing) reviewError(`${result.missing} gagal dipasang, jadi foto disimpan tanpa ${result.missing.toLowerCase()}.`)

  $('review-final').src = session.final
  $('review-final').classList.remove('is-stale')
  confirmBtn.disabled = false
  $('decor-btn').disabled = false
  confirmBtn.onclick = () => finishSession(true)
  startReviewTimer()
}

// stiker dan coretan. Hitung mundur review berhenti selama menghias; dialognya menutup sendiri kalau ditinggal.
$('decor-btn').addEventListener('click', async () => {
  if (finishing || !session.final) return
  const myFlow = flowId
  clearTimers()
  $('screen-review').inert = true
  try {
    const { final: base } = await composeFinal(Object.assign({}, session, { decor: [] }))
    session.decor = await editDecor($('decor-dialog'), { base, items: session.decor || [], idleSeconds: CONFIG.REVIEW_TIMEOUT_SECONDS })
    saveDraft(session)
  } catch (err) {
    console.error('Layar hias gagal dibuka:', err)
  } finally {
    $('screen-review').inert = false
  }
  if (myFlow === flowId) renderFinal(myFlow)
})

async function composeFinal(s) {
  const { template, photos, frameSrc } = s
  let missing = '' // 'Filter' atau 'Hiasan' yang gagal dipasang
  const onProblem = (err, what) => {
    console.error(`${what} gagal dipasang:`, err)
    missing = what
  }
  const compose = src => composeImage(template, photos, src, { quality: CONFIG.FINAL_QUALITY, look: lookOf(s), decor: s.decor, onProblem })
  try {
    return { final: await compose(frameSrc), withoutFrame: false, missing }
  } catch (err) {
    console.error('Frame gagal dipasang:', err)
    // lebih baik foto tanpa frame daripada tamu kehilangan fotonya
    return { final: await compose(null), withoutFrame: true, missing }
  }
}

function startReviewTimer() {
  clearTimers()
  countdownText($('review-timer'), CONFIG.REVIEW_TIMEOUT_SECONDS, () => finishSession(false))
}

function reviewError(text) {
  $('review-error').textContent = text
  $('review-error').hidden = !text
}

/* =========================
   SELESAI → simpan ke antrean upload + tampilkan QR
========================= */

let finishing = false

// saved = tamu menekan Simpan; false = waktu habis: foto disimpan, tapi tidak dicetak otomatis
async function finishSession(saved) {
  if (finishing || !session || !session.final) return
  finishing = true
  session.wantsPrint = session.wantsPrint || saved // tetap berlaku kalau penyimpanan harus diulang
  $('confirm-btn').disabled = true
  $('discard-btn').disabled = true
  $('review-filter-bar').inert = true
  $('decor-btn').disabled = true

  try {
    await queueSession(session, session.wantsPrint)
    stopCamera(video)
    showDone(CONFIG.DOWNLOAD_PAGE + '#t=' + session.downloadToken)
  } catch (err) {
    // penyimpanan perangkat penuh/bermasalah: jangan tampilkan QR untuk foto yang belum tersimpan
    console.error('Sesi gagal disimpan:', err)
    reviewError('Foto belum tersimpan karena penyimpanan perangkat bermasalah. Coba lagi, atau panggil petugas.')
    startReviewTimer()
  } finally {
    finishing = false
    $('confirm-btn').disabled = false
    $('discard-btn').disabled = false
    $('review-filter-bar').inert = false
    $('decor-btn').disabled = false
  }
}

// pindahkan sesi ke antrean upload; cadangannya baru dihapus setelah itu berhasil
async function queueSession(s, autoPrint) {
  await outbox.put({
    sessionId: s.sessionId,
    downloadToken: s.downloadToken,
    templateId: s.template.builtin ? '' : s.template.id,
    createdAt: s.startedAt,
    theme: s.theme || null,
    photos: s.photos,
    final: s.final,
    autoPrint,
    created: false,
    uploaded: s.photos.map(() => false),
    finalUploaded: false,
    failed: false,
    lastError: null
  })
  clearDraft()
  refreshCounts().catch(() => {})
  kick(0)
}

// Batal: sesi dibuang, tidak disimpan. Hitung mundur tetap jalan selama konfirmasi terbuka.
$('discard-btn').addEventListener('click', () => $('discard-dialog').showModal())
$('discard-no').addEventListener('click', () => $('discard-dialog').close())
$('discard-yes').addEventListener('click', () => {
  $('discard-dialog').close()
  if (currentScreen === 'review' && !finishing) goHome()
})

function showDone(url) {
  show('done')
  const qr = qrcode(0, 'M')
  qr.addData(url)
  qr.make()
  // SVG dibuat dari URL milik sendiri (bukan input pengguna)
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true })
  countdownText($('done-timer'), CONFIG.DONE_TIMEOUT_SECONDS, goHome)
}

// contoh: 20261007-143005-k3x9qa
function newSessionId(d) {
  const p = n => String(n).padStart(2, '0')
  const date = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`
  const time = `${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
  const alphabet = 'abcdefghijkmnpqrstuvwxyz23456789'
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), b => alphabet[b % alphabet.length]).join('')
  return `${date}-${time}-${rand}`
}

// 32 karakter acak (192 bit) untuk link download
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(24))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

/* =========================
   STATUS & HEARTBEAT
========================= */

function renderStatus(state) {
  // chip hanya muncul kalau ada masalah; kondisi normal (termasuk sedang upload) disembunyikan
  const chip = $('status-chip')
  chip.classList.remove('is-ok', 'is-warn', 'is-bad')
  chip.hidden = false

  if (!navigator.onLine) {
    chip.classList.add('is-bad')
    chip.textContent = state.pending ? `Offline · ${state.pending} sesi menunggu upload` : 'Offline · foto tetap tersimpan'
  } else if (state.failed) {
    chip.classList.add('is-bad')
    chip.textContent = `${state.failed} sesi gagal diupload`
  } else if (state.pending && state.lastError) {
    chip.classList.add('is-warn')
    chip.textContent = `${state.pending} sesi menunggu upload · server belum terjangkau`
  } else if (cameraMissing) {
    chip.classList.add('is-warn')
    chip.textContent = `Kamera "${cameraMissing}" tidak terhubung · memakai kamera lain`
  } else {
    chip.hidden = true
  }

  if (state.unauthorized && getDevice()) handleUnauthorized()
}

// status dari admin, dibawa balasan heartbeat; backend lama tidak mengirimnya
const AUTO_PRINT_KEY = 'pb.kiosk.autoPrint' // tetap diketahui setelah refresh saat offline
let config = { autoPrint: localStorage.getItem(AUTO_PRINT_KEY) === '1' }

async function sendHeartbeat() {
  if (!getDevice()) return
  const state = getUploadState()
  try {
    const beat = await kioskApi('heartbeat', {
      info: {
        screen: currentScreen,
        online: navigator.onLine,
        pendingUploads: state.pending,
        failedUploads: state.failed,
        lastError: state.lastError,
        cameraMissing
      }
    }, { timeoutMs: 20000 })
    config = beat.config || {}
    localStorage.setItem(AUTO_PRINT_KEY, config.autoPrint ? '1' : '0')
    renderPrintNote()
    await receiveTheme(config.theme || null)
  } catch (err) {
    if (err.code === 'unauthorized') handleUnauthorized()
  }
}

// keterangan cetak hanya tampil kalau cetak otomatis memang menyala
function renderPrintNote() {
  $('review-print-note').hidden = !config.autoPrint
  $('review-print-warn').hidden = !config.autoPrint
}

/* =========================
   PENGATURAN (tekan lama 5 detik pada judul halaman awal)
========================= */

function setupSettings() {
  const dialog = $('settings')
  let pressTimer = null

  const start = () => { pressTimer = setTimeout(openSettings, 5000) }
  const cancel = () => clearTimeout(pressTimer)
  const brand = $('home-brand')
  brand.addEventListener('pointerdown', start)
  brand.addEventListener('pointerup', cancel)
  brand.addEventListener('pointerleave', cancel)

  function openSettings() {
    const device = getDevice()
    const state = getUploadState()
    $('set-device').textContent = device ? device.name : '–'
    const camera = getCameraChoice()
    $('set-camera').textContent = camera ? camera.label + (cameraMissing ? ' (tidak terhubung)' : '') : 'Otomatis'
    $('set-pending').textContent = `${state.pending} sesi`
    $('set-failed').textContent = `${state.failed} sesi`
    $('set-error').textContent = state.lastError || (navigator.onLine ? 'Normal' : 'Offline')
    dialog.showModal()
  }

  const preview = $('camera-preview')
  const select = $('camera-select')
  let cameras = []

  // pick: undefined = pilihan tersimpan, null = otomatis
  async function showPreview(pick) {
    const info = $('camera-picker-info')
    info.textContent = 'Menyalakan kamera…'
    try {
      await startCamera(preview, pick)
      cameras = await listCameras() // nama kamera baru terbaca setelah diberi izin
      const active = cameras.find(c => c.deviceId === currentDeviceId())
      info.textContent = `${active ? active.label : 'Kamera'} · ${preview.videoWidth}×${preview.videoHeight}`
    } catch (err) {
      if (dialog.open && err.message !== 'Permintaan kamera dibatalkan') info.textContent = cameraErrorMessage(err)
    }
  }

  async function openPicker() {
    $('camera-picker').hidden = false
    $('set-choose-camera').hidden = true
    await showPreview()
    if (!dialog.open) return
    const choice = getCameraChoice()
    select.replaceChildren(new Option('Otomatis (kamera depan atau bawaan)', ''), ...cameras.map(c => new Option(c.label, c.deviceId)))
    const saved = choice && (cameras.find(c => c.deviceId === choice.deviceId) || cameras.find(c => c.label === choice.label))
    select.value = saved ? saved.deviceId : ''
  }

  const picked = () => cameras.find(c => c.deviceId === select.value) || null

  $('set-choose-camera').addEventListener('click', openPicker)
  onCamerasChanged(() => { if (dialog.open && !$('camera-picker').hidden) openPicker() })
  select.addEventListener('change', () => showPreview(picked()))
  $('camera-save').addEventListener('click', () => {
    setCameraChoice(picked())
    checkCamera()
    dialog.close()
  })
  dialog.addEventListener('close', () => {
    if (!$('camera-picker').hidden) stopCamera(preview)
    $('camera-picker').hidden = true
    $('set-choose-camera').hidden = false
  })

  $('set-close').addEventListener('click', () => dialog.close())
  $('set-retry').addEventListener('click', () => { retryFailed(); dialog.close() })
  $('set-fullscreen').addEventListener('click', () => { enterFullscreen(); dialog.close() })
}

/* =========================
   LAYAR PENUH & LAYAR TETAP MENYALA
========================= */

function enterFullscreen() {
  if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {})
  }
}

let wakeLock = null
async function keepScreenOn() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen')
    }
  } catch (err) {
    wakeLock = null
  }
}
document.addEventListener('visibilitychange', keepScreenOn)

/* =========================
   MULAI
========================= */

renderPrintNote()
setupSettings()
onUploadState(renderStatus)
window.addEventListener('online', () => renderStatus(getUploadState()))
window.addEventListener('offline', () => renderStatus(getUploadState()))
refreshCounts().then(() => kick(0))
setInterval(sendHeartbeat, CONFIG.HEARTBEAT_SECONDS * 1000)
keepScreenOn()
// minta browser tidak menghapus foto yang belum terkirim saat penyimpanan menipis
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {})

// lanjutkan sesi yang terputus karena refresh/crash; true = layar sudah diambil alih
async function restoreSession() {
  const draft = await readDraft({ canResume: !!getDevice() })
  if (!draft) return false

  const restored = Object.assign({}, draft.session, { final: null })
  try {
    restored.frameSrc = await getFrameSrc(restored.template)
  } catch (err) {
    restored.frameSrc = null // frame belum bisa dimuat: foto tetap diselamatkan tanpa frame
  }

  if (draft.mode === 'save') {
    restored.final = (await composeFinal(restored)).final
    await queueSession(restored, false)
    return false
  }

  session = restored
  layouts = []
  const missing = session.photos.map((photo, i) => (photo ? -1 : i)).filter(i => i >= 0)
  if (missing.length) openCamera(missing)
  else openReview()
  return true
}

async function start() {
  latestTheme = await cachedTheme()
  showTheme()
  let restored = false
  try {
    restored = await restoreSession()
  } catch (err) {
    console.error('Sesi sebelumnya gagal dipulihkan:', err)
  }
  if (!restored) {
    if (getDevice()) goHome()
    else showPair()
  } else {
    sendHeartbeat()
  }
}
start()
