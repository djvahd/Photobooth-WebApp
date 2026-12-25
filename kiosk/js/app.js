// app.js — alur kiosk:
//   (pairing) → Awal → Pilih frame → Kamera → Review/Ulangi → QR → Awal
import { hidePreloader } from '../../shared/preloader.js'
import { CONFIG } from './config.js'
import { icon } from '../../shared/icon.js'
import { api } from '../../shared/api.js'
import { getDevice, setDevice, clearDevice, kioskApi } from './device.js'
import { outbox } from './db.js'
import { saveDraft, clearDraft, readDraft } from './draft.js'
import { kick, onUploadState, getUploadState, refreshCounts, retryFailed, handleRetryRequest } from './uploader.js'
import {
  startCamera, stopCamera, capturePhoto, cameraErrorMessage, listCameras, currentDeviceId,
  getCameraChoice, setCameraChoice, missingCamera, onCameraLost, onCamerasChanged
} from './camera.js'
import { composeImage } from './compose.js'
import { recordLive, mp4Type } from './live.js'
import { soundOn, setSound, unlockSound, tick, shutter } from './sound.js'
import { checkStorage, storageLow, markStorageLow } from './storage.js'
import { PIN_PATTERN } from '../../shared/pin.js'
import { storePin, pinIsSet, checkPin } from './pin.js'
import { exportOutbox, exportSession } from './export.js'
import { loadTemplates, fetchTemplates, themeTemplates, getFrameSrc, preloadFrames } from './templates.js'
import { NO_FILTER, lookOptions } from './looks.js'
import { renderFilterBar, startLivePreview } from './look-bar.js'
import { editDecor } from './decor.js'
import { NO_THEME, cachedTheme, updateTheme, storeTheme, sameTheme } from './theme.js'
import { applyTheme, themeLogo } from '../../shared/theme.js'
import { setLang, getLang, savedLang } from '../../shared/i18n.js'
import { PREVIEW, previewTheme, previewApi } from './preview.js'
import qrcode from '../../shared/vendor/qrcode.mjs'

const $ = id => document.getElementById(id)

const TAP_GUARD_MS = 400 // ketukan kedua dari ketuk ganda tidak boleh mengenai layar berikutnya
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

const SCREENS = ['pair', 'home', 'frames', 'camera', 'review', 'done']
const video = $('video')
const stage = video.parentElement

let currentScreen = null
let shownAt = -TAP_GUARD_MS
let screenTimers = []   // dibersihkan setiap pindah layar
let flowId = 0          // naik setiap pindah layar, untuk membatalkan alur async yang basi

// data sesi yang sedang berjalan
let session = null
let stopPreview = () => {} // pratinjau filter di layar kamera
let recording = null       // live photo yang sedang direkam

/* =========================
   NAVIGASI
========================= */

function show(name) {
  clearTimers()
  flowId++
  stopPreview()
  cancelRecording()
  if ($('discard-dialog').open) $('discard-dialog').close()
  if ($('decor-dialog').open) $('decor-dialog').close()
  if (name !== currentScreen) shownAt = performance.now()
  if (name !== currentScreen) document.body.dataset.dir = SCREENS.indexOf(name) < SCREENS.indexOf(currentScreen) ? 'back' : 'next' // arah geser di CSS
  SCREENS.forEach(s => { $('screen-' + s).hidden = s !== name })
  currentScreen = name
  hidePreloader()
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
  if (!e.isTrusted || performance.now() - shownAt >= TAP_GUARD_MS) return
  e.preventDefault()
  e.stopPropagation()
}, true)

document.addEventListener('click', e => {
  const target = e.target.closest('[data-action="home"]')
  if (target) goHome()
})

/* =========================
   PAIRING
========================= */

function showPair(message) {
  if (PREVIEW) return previewFailed()
  stopCamera(video)
  setLang('id')
  show('pair')
  const err = $('pair-error')
  err.hidden = !message
  err.textContent = message || ''
  $('pair-export-info').hidden = true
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
  const logoSrc = theme ? themeLogo(theme, logo) : CONFIG.EVENT_LOGO
  $('event-name').textContent = name
  $('event-tagline').textContent = theme ? theme.tagline : CONFIG.EVENT_TAGLINE
  document.title = name
  $('brand-logo').hidden = !logoSrc
  if (logoSrc) $('brand-logo-img').src = logoSrc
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
  setLang('id') // tamu berikutnya mulai dari bahasa Indonesia
  if (!getDevice()) return showPair()
  stopCamera(video)
  if (session) clearDraft() // tanpa sesi: cadangan yang gagal dipulihkan tidak ikut terhapus
  session = null
  if (revoked) return handleUnauthorized()
  showTheme()
  show('home')
  renderLangButton()

  // siapkan template di belakang layar supaya layar berikutnya cepat
  warmTemplates()
  sendHeartbeat()
  checkCamera()
  watchStorage()
}

async function watchStorage() {
  const before = storageLow()
  if (await checkStorage() === before) return
  renderStatus(getUploadState())
  sendHeartbeat()
}

function renderLangButton() {
  $('lang-btn').hidden = !config.english
  $('lang-btn').querySelector('span').textContent = getLang() === 'en' ? 'Bahasa Indonesia' : 'English'
}

$('lang-btn').addEventListener('click', () => {
  setLang(getLang() === 'en' ? 'id' : 'en')
  renderLangButton()
  // ditinggal tanpa memulai: jangan biarkan tamu berikutnya mendapat bahasa Inggris
  clearTimers()
  if (getLang() === 'en') after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, goHome)
})

$('start-btn').addEventListener('click', () => {
  enterFullscreen()
  unlockSound()
  openFrames()
})

/* =========================
   PILIH FRAME
========================= */

async function openFrames() {
  show('frames')
  const myFlow = flowId
  const grid = $('frame-grid')
  const err = $('frames-error')
  err.hidden = true
  $('frames-loading').hidden = true
  grid.replaceChildren()
  guestLook = {}

  after(CONFIG.IDLE_TIMEOUT_SECONDS * 1000, goHome)

  let list = templatesCache
  if (!list) {
    // belum siap: tunggu permintaan yang sudah berjalan (jangan buat yang baru) sambil memberi tahu tamu
    $('frames-loading').hidden = false
    try {
      list = await (templatesLoading || warmTemplates())
    } catch (error) {
      $('frames-loading').hidden = true
      if (myFlow !== flowId) return
      if (error.code === 'unauthorized') return // sudah ditangani warmTemplates
      err.textContent = error.message
      err.hidden = false
      return
    }
    $('frames-loading').hidden = true
  }
  if (myFlow !== flowId) return
  list = themeTemplates(list, shownTheme.theme)

  // hanya satu frame → langsung ke kamera
  if (list.length === 1) return selectTemplate(list[0])

  const slid = new Promise(resolve => setTimeout(resolve, 450)) // menyusun pratinjau membuat animasi layar tersendat
  for (const template of list) {
    const card = document.createElement('button')
    card.type = 'button'
    card.className = 'frame-card'

    const thumb = document.createElement('div')
    thumb.className = 'frame-thumb is-waiting'
    const img = document.createElement('img')
    img.alt = ''
    thumb.append(img)

    const name = document.createElement('span')
    name.className = 'frame-name'
    name.translate = false
    name.textContent = template.name

    const count = document.createElement('span')
    count.className = 'frame-count'
    count.textContent = `${template.config.slots.length} foto`

    card.append(thumb, name, count)
    card.addEventListener('click', () => selectTemplate(template, card))
    grid.append(card)

    // pratinjau dengan kotak bernomor
    getFrameSrc(template)
      .then(src => slid.then(() => src))
      .then(src => composeImage(template, [], src, { width: 320, placeholders: true, type: 'image/png' }))
      .then(dataUrl => { img.src = dataUrl })
      .catch(() => { thumb.textContent = 'Pratinjau tidak tersedia' })
      .finally(() => thumb.classList.remove('is-waiting'))
  }
}

async function selectTemplate(template, card) {
  if (card) card.classList.add('is-loading')
  else $('frames-loading').hidden = false // satu-satunya frame: tidak ada kartu yang bisa ditandai
  const myFlow = flowId
  try {
    const frameSrc = await getFrameSrc(template)
    if (myFlow !== flowId) return // tamu sudah kembali ke awal saat frame dimuat
    session = newSession(template, frameSrc)
    openCamera(session.photos.map((_, i) => i))
  } catch (error) {
    if (card) card.classList.remove('is-loading')
    if (myFlow !== flowId) return
    if (error.code === 'unauthorized') return handleUnauthorized()
    $('frames-loading').hidden = true
    $('frames-error').textContent = card
      ? 'Frame ini belum bisa dimuat (periksa internet). Pilih frame lain, atau panggil petugas.'
      : 'Frame belum bisa dimuat karena koneksi bermasalah. Ketuk Kembali lalu coba lagi, atau panggil petugas.'
    $('frames-error').hidden = false
  }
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
    videos: [], // live photo per foto; kosong kalau tidak direkam
    final: null
  }
}

/* filter dan fish eye: satu pilihan untuk semua foto di sesi ini */
let guestLook = {} // yang diketuk tamu; dibawa saat frame diganti

function firstLook(template) {
  const options = lookOptions(shownTheme.theme, template)
  // gaya siap pakai membawa filternya sendiri; frame biasa meneruskan pilihan tamu
  const own = template.filter && template.filter !== NO_FILTER
  return { filter: !own && options.filters.includes(guestLook.filter) ? guestLook.filter : options.filter, fisheye: options.fisheye && !!guestLook.fisheye }
}

const lookOf = s => Object.assign({ date: s.startedAt }, s.look)

let drawThumbs = () => {}

function renderCameraLooks() {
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

/* =========================
   KAMERA
========================= */

let pendingShots = [] // foto yang belum diambil di layar kamera ini
let mode = 'loading'  // loading | ready | shooting | error

function setMode(next) {
  mode = next
  $('screen-camera').dataset.mode = next // judul dan baris filter mengikuti ini di CSS
  $('camera-loading').hidden = next !== 'loading'
  $('camera-actions').hidden = next !== 'ready'
  $('camera-error').hidden = next !== 'error'
  $('countdown').hidden = true
}

// kotak foto di frame: menentukan bagian gambar kamera yang dilihat tamu dan yang dipotret
function slotAspect(index) {
  const slot = session.template.config.slots[index]
  return slot.w / slot.h
}

/* live photo: hanya kalau dinyalakan admin, backend dan browsernya mendukung, dan ruangnya cukup */
let liveOn = false // ditetapkan saat pemberitahuannya tampil, jadi tamu tidak pernah direkam tanpa tahu

function announceLive() {
  liveOn = config.livePhoto && !storageLow() && !!mp4Type()
  $('live-note').hidden = !liveOn
}

function cancelRecording() {
  if (recording) recording.cancel()
  recording = null
}

// dipasang setelah fotonya aman; boleh datang belakangan atau tidak sama sekali
async function attachLive(clip, index) {
  const owner = session
  const photo = owner.photos[index]
  const blob = await clip.stop()
  if (!blob || session !== owner || owner.queued || owner.photos[index] !== photo) return
  owner.videos[index] = blob
  saveDraft(owner)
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
  if (myFlow !== flowId) {
    if (currentScreen !== 'camera') stopCamera(video) // layar sudah ditinggalkan: matikan kamera
    return
  }
  setMode('ready')
  announceLive()
  renderCameraLooks()
  stopPreview = startLivePreview(video, $('camera-fx'), () => ({ look: lookOf(session), aspect: slotAspect(shownShot), drawThumbs }))
  armStart()
}

function armStart() {
  clearTimers()
  countdownText($('auto-start'), CONFIG.AUTO_START_SECONDS, begin)
}

function begin() {
  if (mode === 'ready') shoot(pendingShots, flowId)
}

$('shoot-btn').addEventListener('click', () => { unlockSound(); begin() }) // sesi yang dipulihkan tidak lewat tombol Mulai

// ulangi foto: foto lain sudah ada, jadi kembali ke review; selain itu ke awal
function leaveCamera() {
  if (session && session.photos.every(Boolean)) openReview()
  else goHome()
}

function showCameraError(err, indices) {
  cancelRecording()
  stopPreview()
  stopCamera(video)
  clearTimers()
  setMode('error')
  $('camera-error-text').textContent = cameraErrorMessage(err)
  $('camera-retry').onclick = () => openCamera(indices)
  $('camera-leave').textContent = session.photos.every(Boolean) ? 'Pakai foto sebelumnya' : 'Kembali ke awal'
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
  if (currentScreen === 'camera' && mode === 'error') openCamera(pendingShots)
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
    recording = liveOn ? recordLive(video, { aspect: slotAspect(index) }) : null

    await bigCountdown(CONFIG.COUNTDOWN_SECONDS, myFlow)
    if (myFlow !== flowId) return

    try {
      session.photos[index] = capturePhoto(video, CONFIG.PHOTO_MAX_SIZE, CONFIG.PHOTO_QUALITY, slotAspect(index))
    } catch (err) {
      // kamera terputus di tengah sesi: foto yang sudah diambil tetap disimpan
      return showCameraError(err, indices.slice(n))
    }
    session.gallery = false // orang di foto baru bisa berbeda: persetujuannya ditanya lagi
    session.videos = Object.assign([], session.videos, { [index]: null }) // video foto yang diulang tidak berlaku lagi
    pendingShots = indices.slice(n + 1) // foto ini sudah aman, jangan diulang kalau kamera lepas sekarang
    saveDraft(session)
    shutter()
    flash()
    if (recording) attachLive(recording, index)
    recording = null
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
    tick()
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
    retake.append(icon('arrow-counter-clockwise'), 'Ulangi')
    retake.addEventListener('click', () => openCamera([i]))

    item.append(img, num, retake)
    list.append(item)
  })

  $('review-final').removeAttribute('src')
  $('review-gallery').hidden = !config.gallery
  $('gallery-ok').checked = !!session.gallery
  showSaveFailed(false)
  $('decor-btn').hidden = !(session.theme && session.theme.options && session.theme.options.stickers)
  renderReviewLooks(myFlow)
  renderFinal(myFlow)
}

// tidak tercentang sampai tamu sendiri yang mencentangnya
$('gallery-ok').addEventListener('change', () => {
  if (!session) return
  session.gallery = $('gallery-ok').checked
  saveDraft(session)
})

function renderReviewLooks(myFlow) {
  const first = new Image()
  const drawThumbs = renderFilterBar($('review-filter-bar'), {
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
  const drawFirst = () => {
    if (myFlow !== flowId) return
    try {
      drawThumbs(first, first.naturalWidth, first.naturalHeight)
    } catch (err) {
      console.error('Pratinjau filter gagal digambar:', err) // hasil akhir tetap harus disusun
    }
  }
  first.onload = drawFirst
  first.src = session.photos[0]
}

let lastGood = null // hasil terakhir yang berhasil, beserta foto, filter, dan hiasannya
let composing = 0 // naik setiap kali hasil akhir disusun; hanya yang terakhir dipakai

async function renderFinal(myFlow) {
  const mine = ++composing
  const confirmBtn = $('confirm-btn')
  clearTimers() // waktu habis di tengah penyusunan akan menyimpan hasil yang lama
  confirmBtn.disabled = true
  $('decor-btn').disabled = true
  $('review-final').classList.add('is-stale')
  reviewError('')

  const result = await composeFinal(session)
  if (myFlow !== flowId || mine !== composing) return
  // filter atau hiasan baru gagal: kembali ke hasil sebelumnya, asalkan fotonya masih sama
  if (result.notMerged && lastGood && lastGood.session === session && lastGood.photos.every((p, i) => p === session.photos[i])) {
    session.look = lastGood.look
    session.decor = lastGood.decor
    saveDraft(session)
    renderReviewLooks(myFlow)
    showFinal(lastGood.final)
    reviewError('Perubahan tadi gagal diproses, jadi hasil sebelumnya yang dipakai.')
    return
  }
  if (!result.notMerged) lastGood = { session, final: result.final, photos: session.photos.slice(), look: session.look, decor: structuredClone(session.decor) }
  if (result.notMerged) reviewError('Foto gagal digabung, jadi hasilnya hanya foto pertama. Semua fotomu tetap tersimpan satu per satu.')
  else if (result.withoutFrame) reviewError('Frame gagal dimuat, jadi foto disimpan tanpa frame.')
  else if (result.missing) reviewError(`${result.missing} gagal dipasang, jadi foto disimpan tanpa ${result.missing.toLowerCase()}.`)
  showFinal(result.final)
}

function showFinal(final) {
  session.final = final
  $('review-final').src = final
  $('review-final').classList.remove('is-stale')
  $('decor-btn').disabled = false
  const confirmBtn = $('confirm-btn')
  confirmBtn.disabled = false
  confirmBtn.onclick = () => finishSession(true)
  startReviewTimer()
}

// stiker dan coretan. Hitung mundur review berhenti selama menghias; dialognya menutup sendiri kalau ditinggal.
$('decor-btn').addEventListener('click', async () => {
  if (finishing || !session.final) return
  const myFlow = flowId
  clearTimers()
  $('screen-review').inert = true
  let opened = false
  try {
    const { final: base, notMerged } = await composeFinal(Object.assign({}, session, { decor: [] }))
    if (notMerged) throw new Error('Foto gagal digabung') // hiasan akan salah letak di atas foto mentah
    // disimpan tiap perubahan, supaya refresh di tengah menghias tidak menghilangkannya
    const save = items => {
      if (myFlow !== flowId) return
      session.decor = items
      saveDraft(session)
    }
    opened = true
    await editDecor($('decor-dialog'), { base, items: session.decor || [], idleSeconds: CONFIG.REVIEW_TIMEOUT_SECONDS, onChange: save })
  } catch (err) {
    console.error('Layar hias gagal dibuka:', err)
  } finally {
    $('screen-review').inert = false
  }
  if (myFlow !== flowId) return
  if (opened) return renderFinal(myFlow)
  reviewError('Layar hias tidak bisa dibuka. Fotomu tetap aman.')
  startReviewTimer()
})

async function composeFinal(s) {
  const { template, photos, frameSrc } = s
  let missing = '' // 'Filter' atau 'Hiasan' yang gagal dipasang
  const onProblem = (err, what) => {
    console.error(`${what} gagal dipasang:`, err)
    missing = missing && missing !== what ? 'Filter dan hiasan' : what
  }
  const compose = (src, extras) => composeImage(template, photos, src, Object.assign({ quality: CONFIG.FINAL_QUALITY, onProblem }, extras))
  const extras = { look: lookOf(s), decor: s.decor }
  try {
    return { final: await compose(frameSrc, extras), withoutFrame: false, missing }
  } catch (err) {
    console.error('Frame gagal dipasang:', err)
    // lebih baik foto tanpa frame daripada tamu kehilangan fotonya
    // dan kalau itu pun gagal, fotonya saja
    try {
      return { final: await compose(null, extras).catch(() => compose(null)), withoutFrame: true, missing }
    } catch (error) {
      // tidak bisa digabung sama sekali: foto pertama jadi hasil akhir, supaya semua foto tetap terkirim
      console.error('Foto gagal digabung:', error)
      return { final: photos[0], notMerged: true }
    }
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
    if (!PREVIEW) await queueSession(session, session.wantsPrint)
    stopCamera(video)
    showDone(CONFIG.DOWNLOAD_PAGE + '#t=' + session.downloadToken + (getLang() === 'en' ? '&l=en' : ''))
  } catch (err) {
    // penyimpanan perangkat penuh/bermasalah: jangan tampilkan QR untuk foto yang belum tersimpan
    console.error('Sesi gagal disimpan:', err)
    markStorageLow()
    renderStatus(getUploadState())
    sendHeartbeat()
    reviewError('Foto belum tersimpan karena penyimpanan perangkat bermasalah. Coba lagi, atau panggil petugas.')
    if ($('review-export').hidden) $('review-export-info').hidden = true
    showSaveFailed(true)
    startReviewTimer()
  } finally {
    finishing = false
    $('confirm-btn').disabled = false
    $('discard-btn').disabled = false
    $('review-filter-bar').inert = false
    $('decor-btn').disabled = false
  }
}

function showSaveFailed(failed) {
  $('review-export').hidden = !failed
  $('review-again').hidden = !failed
  $('review-auto').hidden = failed
}

// Sesi yang gagal disimpan: petugas menyalin fotonya ke file. Sesinya tetap di layar ini dan tetap
// dicoba lagi, karena browser tidak memberi tahu apakah filenya benar-benar tertulis.
$('review-export-btn').addEventListener('click', () => {
  if (!session || !session.final) return
  const info = $('review-export-info')
  info.hidden = false
  try {
    downloadFile(exportSession(session), `foto-${session.sessionId}.zip`)
    info.textContent = 'Foto disalin ke file ZIP di folder unduhan. Buka dan periksa dulu filenya sebelum menekan Batal. Selama belum tersimpan, tamu tidak mendapat QR, jadi kirim fotonya langsung.'
  } catch (err) {
    console.error('Foto gagal disalin:', err)
    info.textContent = 'Foto gagal disalin. Coba lagi, atau foto layar ini.'
  }
})

// pindahkan sesi ke antrean upload; cadangannya baru dihapus setelah itu berhasil
async function queueSession(s, autoPrint) {
  const item = {
    sessionId: s.sessionId,
    downloadToken: s.downloadToken,
    templateId: s.template.builtin ? '' : s.template.id,
    createdAt: s.startedAt,
    theme: s.theme || null,
    photos: s.photos,
    final: s.final,
    videos: s.videos || [],
    gallery: !!(autoPrint && s.gallery), // persetujuan hanya berlaku kalau tamu sendiri yang menekan Simpan
    autoPrint,
    created: false,
    uploaded: s.photos.map(() => false),
    finalUploaded: false,
    failed: false,
    lastError: null
  }
  await outbox.save(item)
  s.queued = true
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
  $('done-limit').hidden = !config.retentionDays
  $('done-limit-days').textContent = config.retentionDays || ''
  // SVG dibuat dari URL milik sendiri (bukan input pengguna)
  $('qr').innerHTML = qr.createSvgTag({ cellSize: 8, margin: 0, scalable: true })
  if (PREVIEW) $('done-note').textContent = 'Ini pratinjau: foto tidak disimpan, jadi QR ini tidak membuka apa pun.'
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

// layar QR: menurut sesi tamu ini sendiri, karena error bisa berasal dari sesi lain di antrean
async function renderDoneNote(state) {
  if (!session || PREVIEW) return
  const { sessionId } = session
  const waiting = (await outbox.list()).find(i => i.sessionId === sessionId && !i.photosDone)
  if (!session || session.sessionId !== sessionId) return
  $('done-note').textContent = !waiting
    ? 'Fotomu sudah terkirim dan bisa langsung dibuka.'
    : waiting.failed
      ? 'Fotomu belum terkirim dan perlu dibantu petugas. Fotomu aman di kiosk ini dan muncul di link itu setelah terkirim. Simpan link-nya dulu ya.'
    : !navigator.onLine || state.lastError
      ? 'Pengiriman dari sini sedang terganggu, jadi fotomu belum terkirim. Fotomu aman di kiosk ini dan muncul di link itu setelah terkirim. Simpan link-nya dulu ya.'
      : 'Foto sedang diunggah. Kalau belum muncul, buka lagi link-nya beberapa saat kemudian.'
}

function renderStatus(state) {
  // chip hanya muncul kalau ada masalah; kondisi normal (termasuk sedang upload) disembunyikan
  const chip = $('status-chip')
  chip.classList.remove('is-ok', 'is-warn', 'is-bad')
  chip.hidden = false

  if (storageLow()) {
    chip.classList.add('is-bad')
    chip.textContent = 'Penyimpanan perangkat hampir penuh · panggil petugas'
  } else if (!navigator.onLine) {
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

  renderDoneNote(state).catch(() => {})

  // kiosk belum terhubung: foto yang tertahan disebut di layar pairing
  const waiting = state.pending + state.failed
  $('pair-pending').hidden = !waiting
  $('pair-pending-text').textContent = `${waiting} sesi foto belum terkirim. Fotonya aman di perangkat ini dan dikirim otomatis setelah kiosk terhubung lagi. Jangan hapus data browser.`

  if (state.unauthorized && getDevice()) handleUnauthorized()
}

// status dari admin, dibawa balasan heartbeat; backend lama tidak mengirimnya
const AUTO_PRINT_KEY = 'pb.kiosk.autoPrint' // tetap diketahui setelah refresh saat offline
const LIVE_KEY = 'pb.kiosk.livePhoto'
const EXTRAS_KEY = 'pb.kiosk.extras' // pengaturan lain: { retentionDays, gallery, english }
let config = { ...readExtras(), autoPrint: localStorage.getItem(AUTO_PRINT_KEY) === '1', livePhoto: localStorage.getItem(LIVE_KEY) === '1' }

function readExtras() {
  try {
    return JSON.parse(localStorage.getItem(EXTRAS_KEY)) || {}
  } catch (err) {
    return {}
  }
}

async function sendHeartbeat() {
  if (!getDevice() || PREVIEW) return
  const state = getUploadState()
  try {
    const beat = await kioskApi('heartbeat', {
      info: {
        screen: currentScreen,
        online: navigator.onLine,
        pendingUploads: state.pending,
        failedUploads: state.failed,
        pendingVideos: state.videos, // sesi yang fotonya sudah terkirim, tinggal live photo
        lastError: state.lastError,
        cameraMissing,
        storageLow: storageLow()
      }
    }, { timeoutMs: 20000 })
    config = beat.config || {}
    localStorage.setItem(AUTO_PRINT_KEY, config.autoPrint ? '1' : '0')
    localStorage.setItem(LIVE_KEY, config.livePhoto ? '1' : '0')
    localStorage.setItem(EXTRAS_KEY, JSON.stringify({ retentionDays: config.retentionDays, gallery: config.gallery, english: config.english }))
    renderPrintNote()
    renderLangButton()
    storePin(config.pin)
    handleRetryRequest(config.retryUploads).catch(err => console.error('Permintaan coba lagi gagal dijalankan:', err))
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

// Menyalin foto yang belum terkirim ke satu file ZIP. Antrean tidak diubah.
async function copyWaitingPhotos(button, info) {
  info.hidden = false
  info.textContent = 'Menyiapkan file…'
  button.disabled = true
  try {
    const { blob, sessions, unreadable } = await exportOutbox()
    if (blob) downloadFile(blob, `foto-belum-terkirim-${newSessionId(new Date()).slice(0, 15)}.zip`)
    info.textContent = (blob ? `${sessions} sesi disalin ke file ZIP di folder unduhan. Antrean tidak berubah. Hapus file itu dari perangkat ini setelah dipindahkan, karena berisi foto tamu.` : 'Tidak ada foto yang bisa disalin.') +
      (unreadable ? ` ${unreadable} sesi tidak bisa dibaca.` : '')
  } catch (err) {
    console.error('Foto gagal disalin:', err)
    info.textContent = 'Foto gagal disalin. Antrean tidak berubah, coba lagi.'
  } finally {
    button.disabled = false
  }
}

function downloadFile(blob, name) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10 * 60 * 1000) // unduhan besar butuh waktu
}

$('pair-export').addEventListener('click', async () => {
  if (await askPin()) copyWaitingPhotos($('pair-export'), $('pair-export-info'))
})

// → true kalau petugas boleh lanjut: PIN benar, atau admin tidak memasang PIN
const PIN_IDLE_MS = 30000

function askPin() {
  if (!pinIsSet()) return true
  sendHeartbeat() // PIN mungkin baru diganti atau dihapus admin
  const dialog = $('pin-dialog')
  const input = $('pin-input')
  const error = $('pin-error')
  if (dialog.open) return false

  return new Promise(resolve => {
    let allowed = false
    let idle = null
    const touch = () => { // ditinggal: jangan menutupi layar awal untuk tamu
      clearTimeout(idle)
      idle = setTimeout(() => dialog.close(), PIN_IDLE_MS)
    }
    // kiosk yang belum terhubung tidak menerima perubahan PIN sebelum pairing ulang
    $('pin-help').textContent = 'Lupa PIN? Ganti atau hapus di halaman admin, menu Pengaturan. ' + (currentScreen === 'pair'
      ? 'Lalu hubungkan ulang kiosk ini dengan kode pairing; foto yang menunggu ikut terkirim.'
      : 'Kiosk menerimanya setelah terhubung ke internet.')
    input.value = ''
    error.hidden = true
    input.oninput = touch
    $('pin-cancel').onclick = () => dialog.close()
    $('pin-form').onsubmit = async e => {
      e.preventDefault()
      touch()
      if (!PIN_PATTERN.test(input.value)) { // salah ketik, jangan memakan jatah percobaan
        error.textContent = 'PIN terdiri dari 4 sampai 8 angka.'
        error.hidden = false
        return input.focus()
      }
      $('pin-submit').disabled = true
      let result = 'error'
      try {
        result = await checkPin(input.value)
      } catch (err) {
        console.error('PIN tidak bisa diperiksa:', err)
      }
      $('pin-submit').disabled = false
      if (result === 'ok') {
        allowed = dialog.open
        return dialog.close()
      }
      input.value = ''
      input.focus()
      error.textContent = { wrong: 'PIN salah. Coba lagi.', locked: 'Terlalu banyak percobaan. Tunggu 1 menit, lalu coba lagi.' }[result] || 'PIN tidak bisa diperiksa di browser ini.'
      error.hidden = false
    }
    dialog.addEventListener('close', () => {
      clearTimeout(idle)
      input.value = ''
      resolve(allowed)
    }, { once: true })
    dialog.showModal()
    touch()
  })
}

function setupSettings() {
  const dialog = $('settings')
  let pressTimer = null

  const start = () => { if (PREVIEW) return; pressTimer = setTimeout(async () => { if (await askPin() && currentScreen === 'home') openSettings() }, 5000) }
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
    $('set-pending').textContent = `${state.pending} sesi` + (state.videos ? ` · live photo dari ${state.videos} sesi menyusul` : '')
    $('set-failed').textContent = `${state.failed} sesi`
    $('set-storage').textContent = storageLow() ? 'Hampir penuh. Kosongkan ruang di perangkat ini.' : 'Cukup'
    $('set-export').hidden = !(state.pending + state.failed)
    $('set-export-info').hidden = true
    $('set-error').textContent = state.lastError || (!navigator.onLine ? 'Offline' : state.failed ? 'Ada sesi yang gagal terkirim' : 'Normal')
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

  const renderSound = () => { $('set-sound').textContent = soundOn() ? 'Matikan suara' : 'Nyalakan suara' }
  $('set-sound').addEventListener('click', () => {
    setSound(!soundOn())
    unlockSound()
    tick() // contoh; sunyi kalau baru dimatikan
    renderSound()
  })
  renderSound()

  $('set-export').addEventListener('click', () => copyWaitingPhotos($('set-export'), $('set-export-info')))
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
setInterval(() => {
  sendHeartbeat()
  if (currentScreen === 'home') watchStorage()
}, CONFIG.HEARTBEAT_SECONDS * 1000)
keepScreenOn()
// minta browser tidak menghapus foto yang belum terkirim saat penyimpanan menipis
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {})
// halaman kiosk disimpan di perangkat supaya bisa dibuka tanpa internet (lihat sw.js)
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(err => console.warn('Mode offline tidak aktif:', err))
  window.addEventListener('online', () => {
    const worker = navigator.serviceWorker.controller
    if (worker) worker.postMessage('perbarui') // versi baru disiapkan sekarang, dipakai saat halaman dibuka lagi
  })
}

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
  const missing = session.photos.map((photo, i) => (photo ? -1 : i)).filter(i => i >= 0)
  if (missing.length) openCamera(missing)
  else openReview()
  return true
}

// tema yang belum diaktifkan, dibuka dari admin
function previewFailed(text = 'Pratinjau perlu login admin di browser ini. Masuk ke halaman admin, lalu buka pratinjaunya lagi.') {
  show('none')
  $('preview-note').textContent = text
}

async function startPreview() {
  const note = $('preview-note').textContent
  $('preview-note').textContent = 'Memuat pratinjau…'
  $('preview-note').hidden = false
  clearDraft()
  try {
    const [found, settings] = await Promise.all([previewTheme(), previewApi('getSettings', {})])
    if (!found) return previewFailed('Tema ini sudah dihapus.')
    latestTheme = found
    config = { retentionDays: settings.retentionDays, gallery: settings.gallery, english: settings.english, livePhoto: settings.livePhoto, autoPrint: settings.printerEnabled !== false && settings.autoPrint }
  } catch (err) {
    return previewFailed(err.code === 'unauthorized' ? undefined : 'Pratinjau belum bisa dimuat. Periksa internet, lalu muat ulang halaman ini.')
  }
  $('preview-note').textContent = note
  renderPrintNote()
  goHome()
}

async function start() {
  if (PREVIEW) return startPreview()
  latestTheme = await cachedTheme()
  showTheme()
  let restored = false
  setLang(savedLang()) // halaman dimuat ulang di tengah sesi tamu; goHome mengembalikannya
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
