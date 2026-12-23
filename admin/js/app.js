// app.js — halaman admin: login, menu, routing (#/sesi, #/print, …), status.
import { adminApi, getToken, login, onUnauthorized } from './auth.js'
import { startStatus, stopStatus, onStatus, summarize } from './status.js'
import { station, startStation, stopStation, setPrinterOff, onStationChange } from './printer.js'
import { closeAllModals, confirmDialog, toast } from './ui.js'
import { showCachedTheme, setTheme, clearTheme } from './theme.js'
import { applyTheme } from '../../shared/theme.js'
import * as sessionsView from './views/sessions.js'
import * as printView from './views/print.js'
import * as devicesView from './views/devices.js'
import * as framesView from './views/frames.js'
import * as themesView from './views/themes.js'
import * as settingsView from './views/settings.js'

const ROUTES = {
  sesi: sessionsView,
  print: printView,
  perangkat: devicesView,
  frame: framesView,
  tema: themesView,
  pengaturan: settingsView
}

const $ = id => document.getElementById(id)
let currentView = null
let appStarted = false
let refreshStatus = () => {}

/* =========================
   LOGIN
========================= */

function showLogin(message) {
  stopStatus()
  stopStation()
  appStarted = false
  if (currentView && currentView.destroy) currentView.destroy()
  currentView = null
  closeAllModals() // dialog yang terbuka akan menutupi form login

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
  } catch (err) {
    $('login-error').textContent = err.message
    $('login-error').hidden = false
  } finally {
    btn.disabled = false
    btn.textContent = 'Masuk'
  }
})

onUnauthorized(() => {
  const unsaved = document.querySelector('dialog[open]') ? ' Isian di jendela yang tadi terbuka belum tersimpan.' : ''
  showLogin('Sesi admin berakhir, silakan masuk lagi.' + unsaved)
})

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
    setTheme(status.theme || null)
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
    a.classList.toggle('is-active', a.dataset.route === name)
  })

  if (currentView && currentView.destroy) currentView.destroy()
  const content = $('content')
  content.replaceChildren()
  content.scrollTop = 0
  currentView = view.mount(content)
}

window.addEventListener('hashchange', route)

// Dua tombol ini berwarna tetap. Yang di menu mengembalikan tampilan DULU, baru bertanya,
// supaya dialognya terbaca walau warna temanya kacau.
$('theme-reset').addEventListener('click', async () => {
  applyTheme(null)
  if (await confirmDialog('Kembali ke tampilan standar? Tema acara dinonaktifkan di kiosk, halaman unduh, dan admin. Temanya tetap tersimpan.', { okText: 'Ya, tampilan standar' })) {
    try {
      await adminApi('activateTheme', { themeId: '' })
      clearTheme()
      if (currentView && currentView.reload) currentView.reload()
      return
    } catch (err) {
      toast(err.message, 'bad')
    }
  }
  showCachedTheme()
})
$('login-theme-reset').addEventListener('click', clearTheme)

showCachedTheme()
renderPrinterSwitch()
route()
