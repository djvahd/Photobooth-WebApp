// app.js — halaman admin: login, menu, routing (#/sesi, #/print, …), status.
import { hidePreloader } from '../../shared/preloader.js'
import { getToken, login, onUnauthorized } from './auth.js'
import { startStatus, stopStatus, onStatus, summarize } from './status.js'
import { station, startStation, stopStation, setPrinterOff, onStationChange } from './printer.js'
import { suspendModals, resumeModals } from './ui.js'
import { startMode } from './theme.js'
import * as sessionsView from './views/sessions.js'
import * as eventsView from './views/events.js'
import * as printView from './views/print.js'
import * as devicesView from './views/devices.js'
import * as framesView from './views/frames.js'
import * as themesView from './views/themes.js'
import * as settingsView from './views/settings.js'
import * as setupView from './views/setup.js'

const ROUTES = {
  sesi: sessionsView,
  print: printView,
  perangkat: devicesView,
  siapkan: setupView,
  acara: eventsView,
  frame: framesView,
  tema: themesView,
  pengaturan: settingsView
}

const MORE_ROUTES = ['siapkan', 'acara', 'frame', 'tema', 'pengaturan'] // di HP ada di dalam menu Lainnya

const $ = id => document.getElementById(id)
let currentView = null
let appStarted = false
let refreshStatus = () => {}

/* =========================
   LOGIN
========================= */

function showLogin(message) {
  const kept = suspendModals() // dialog yang terbuka akan menutupi form login
  if (kept) message = `${message || 'Silakan masuk lagi.'} Perubahan yang belum disimpan masih ada dan dibuka lagi setelah masuk. Jangan muat ulang halaman ini.`
  stopStatus()
  stopStation()
  appStarted = false
  if (currentView && currentView.destroy) currentView.destroy()
  currentView = null

  $('app-view').hidden = true
  $('login-view').hidden = false
  $('login-error').hidden = !message
  $('login-error').textContent = message || ''
  $('login-password').value = ''
  $('login-password').focus()
}

$('login-form').addEventListener('submit', async e => {
  e.preventDefault()
  const btn = $('login-submit')
  btn.disabled = true
  btn.textContent = 'Memeriksa…'
  try {
    await login($('login-password').value)
    route()
    resumeModals(route) // daftar di belakangnya dimuat ulang setelah editor ditutup
  } catch (err) {
    $('login-error').textContent = err.message
    $('login-error').hidden = false
  } finally {
    btn.disabled = false
    btn.textContent = 'Masuk'
  }
})

onUnauthorized(() => showLogin('Sesi admin berakhir, silakan masuk lagi.'))

/* =========================
   APLIKASI
========================= */

function startApp() {
  if (appStarted) return
  appStarted = true
  $('login-view').hidden = true
  $('app-view').hidden = false

  refreshStatus = startStatus($('status-bar'), $('alert-banner'))
  devicesView.setStatusRefresher(refreshStatus)
  startStation()

  onStatus(status => {
    setPrinterOff(status.printerEnabled === false) // backend lama tidak mengirimnya = printer dipakai
    const s = summarize(status)
    const count = s.printQueue.queued + s.printQueue.printing
    const badge = $('nav-print-count')
    badge.hidden = !count
    badge.textContent = count
  })
}

// printer dimatikan → semua yang bertanda .print-only hilang
function renderPrinterSwitch() {
  const changed = document.body.classList.contains('printer-off') !== station.printerOff
  document.body.classList.toggle('printer-off', station.printerOff)
  if (changed && appStarted) refreshStatus()
  if (station.printerOff && currentView && routeName() === 'print') location.hash = '#/sesi'
}
onStationChange(renderPrinterSwitch)

const routeName = () => location.hash.replace(/^#\/?/, '').split('/')[0] || 'sesi'

function route() {
  if (!getToken()) return showLogin()
  startApp()

  const name = routeName()
  if (name === 'print' && station.printerOff) return location.replace('#/sesi')
  const view = ROUTES[name] || ROUTES.sesi

  document.querySelectorAll('.nav a').forEach(a => {
    const active = a.dataset.route === name
    a.classList.toggle('is-active', active)
    if (active) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  })
  $('nav-more-btn').classList.toggle('is-active', MORE_ROUTES.includes(name))

  if (currentView && currentView.destroy) currentView.destroy()
  const content = $('content')
  content.replaceChildren()
  content.scrollTop = 0
  currentView = view.mount(content)
}

window.addEventListener('hashchange', route)

/* =========================
   MENU "LAINNYA" (HP)
========================= */

function toggleMore(open) {
  $('nav-more').classList.toggle('is-open', open)
  $('nav-more-btn').setAttribute('aria-expanded', String(open))
}

$('nav-more-btn').addEventListener('click', () => toggleMore(!$('nav-more').classList.contains('is-open')))
document.addEventListener('click', e => {
  if (!e.target.closest('#nav-more-btn, .nav-more .mode-toggle')) toggleMore(false)
})
// keluar dengan Tab
$('nav-more').addEventListener('focusout', e => {
  if (e.relatedTarget && !e.relatedTarget.closest('#nav-more-btn, .nav-more')) toggleMore(false)
})
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape' || !$('nav-more').classList.contains('is-open')) return
  toggleMore(false)
  $('nav-more-btn').focus()
})

startMode()
renderPrinterSwitch()
route()
hidePreloader()
