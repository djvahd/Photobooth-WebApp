// views/setup.js — panduan "Siapkan acara": keadaan tiap langkah saat ini, dan link ke halaman yang mengaturnya.
import { adminApi } from '../auth.js'
import { onStatus, summarize } from '../status.js'
import { el, badge, emptyState, errorState, fmtDate, skeletons } from '../ui.js'

const BACKUP_LATE_MS = 2 * 24 * 60 * 60 * 1000
const README_BACKUP = 'https://github.com/djvahd/photobooth-webapp#cadangan-harian'

const BADGE = { ok: ['Siap', 'ok'], todo: ['Perlu diatur', 'warn'], bad: ['Bermasalah', 'bad'], off: ['Tidak dipakai', 'neutral'] }

// { settings, templates, themes, status } → langkah [{ title, state, text, href, action }]
export function setupSteps({ settings, templates, themes, status }) {
  const s = summarize(status)
  const theme = themes.items.find(t => t.id === themes.activeId)
  const active = templates.filter(t => t.active)
  const inTheme = theme ? active.filter(t => theme.templateIds.includes(t.id)) : []
  const styles = theme && theme.options ? theme.options.styles.length : 0
  const steps = []

  steps.push({
    title: 'Tema acara', href: '#/tema', action: 'Buka Tema acara',
    ...(theme
      ? { state: 'ok', text: `"${theme.name}" sedang aktif.` }
      : { state: 'todo', text: 'Belum ada tema aktif. Kiosk memakai tampilan standar tanpa nama acara.' })
  })

  const frames = { title: 'Frame', href: '#/frame', action: 'Buka Frame' }
  if (status.themeFramesMissing) Object.assign(frames, { state: 'bad', href: '#/tema', action: 'Buka Tema acara', text: 'Semua frame pilihan tema aktif sudah dihapus atau dinonaktifkan. ' + (active.length ? 'Kiosk memakai frame aktif lain.' : 'Kiosk memakai frame bawaan.') })
  else if (inTheme.length || styles) {
    const parts = [inTheme.length && `${inTheme.length} frame`, styles && `${styles} gaya siap pakai`].filter(Boolean)
    Object.assign(frames, { state: 'ok', text: `Tamu memilih dari ${parts.join(' dan ')} pilihan tema.` })
  } else if (active.length) Object.assign(frames, { state: 'ok', text: `Tamu memilih dari semua frame aktif (${active.length}).` })
  else Object.assign(frames, { state: 'todo', text: 'Belum ada frame aktif. Kiosk memakai frame bawaan.' })
  steps.push(frames)

  const printer = { title: 'Printer', href: '#/print', action: 'Buka Antrean print' }
  if (s.printerOff) Object.assign(printer, { state: 'off', href: '#/pengaturan', action: 'Buka Pengaturan', text: 'Pencetakan dimatikan. Tamu tetap mendapat QR.' })
  else if (!s.station.online) Object.assign(printer, { state: 'todo', text: 'Stasiun cetak offline. Nyalakan di laptop yang tersambung ke printer, atau matikan "Pakai printer" di Pengaturan kalau acara ini tidak mencetak.' })
  else if (s.station.paused) Object.assign(printer, { state: 'todo', text: 'Printer dijeda. Lanjutkan sebelum acara mulai.' })
  else if (s.station.lastError) Object.assign(printer, { state: 'bad', text: `Error terakhir: ${s.station.lastError}. Setelah dibetulkan, cetak satu foto percobaan.` })
  else if (settings.autoPrint) Object.assign(printer, { state: 'ok', text: `Stasiun cetak siap. Setiap sesi dicetak otomatis, ${settings.autoPrintCopies} lembar.` })
  else Object.assign(printer, { state: 'ok', href: '#/pengaturan', action: 'Buka Pengaturan', text: 'Stasiun cetak siap, tapi cetak otomatis mati. Cetak tiap foto dari Sesi foto (buka sesinya, lalu Cetak), atau nyalakan cetak otomatis di Pengaturan.' })
  steps.push(printer)

  if (settings.kioskPinSet !== undefined) { // backend lama belum mengenal PIN
    steps.push({
      title: 'PIN kiosk', href: '#/pengaturan', action: 'Buka Pengaturan',
      ...(settings.kioskPinSet
        ? { state: 'ok', text: 'PIN terpasang.' }
        : { state: 'todo', text: 'Belum ada PIN. Siapa pun di depan kiosk bisa membuka pengaturannya.' })
    })
  }

  const trouble = s.kiosks.filter(k => k.online).flatMap(k => [
    k.info.cameraMissing && `${k.name}: kamera "${k.info.cameraMissing}" tidak terhubung`,
    k.info.storageLow && `${k.name}: penyimpanan hampir penuh`,
    Number(k.info.failedUploads) && `${k.name}: ${k.info.failedUploads} sesi gagal diupload`
  ].filter(Boolean))
  const offline = s.kiosks.filter(k => !k.online).map(k => k.name)
  steps.push({
    title: 'Kiosk', href: '#/perangkat', action: 'Buka Perangkat',
    ...(!s.kiosks.length ? { state: 'todo', text: 'Belum ada kiosk. Hubungkan perangkat pertama.' }
      : !s.kiosksOnline ? { state: 'todo', text: 'Tidak ada kiosk yang online. Buka halaman kiosk di perangkatnya.' }
        : trouble.length ? { state: 'bad', text: [...trouble, offline.length && `Offline: ${offline.join(', ')}`].filter(Boolean).join('. ') + '.' }
          : offline.length ? { state: 'todo', text: `Offline: ${offline.join(', ')}. Buka halaman kiosk di perangkat itu, atau cabut aksesnya kalau tidak dipakai.` }
          : { state: 'ok', text: `${s.kiosksOnline} kiosk online. Coba satu sesi foto sampai QR-nya terbuka di HP.` })
  })

  if (s.drive) {
    const advice = ' Kosongkan sampah Drive, Gmail, atau Google Foto di akun itu, atau hapus sesi lama.'
    steps.push({
      title: 'Ruang Google Drive', href: 'https://drive.google.com/drive/quota', action: 'Buka Google Drive',
      state: { ok: 'ok', low: 'todo', bad: 'bad' }[s.drive.level],
      text: s.drive.text + (s.drive.level === 'ok' ? '' : advice)
    })
  }

  if (status.lastBackup !== undefined) { // backend lama belum membuat cadangan
    const late = Date.now() - new Date(status.lastBackup).getTime() > BACKUP_LATE_MS
    steps.push({
      title: 'Cadangan data', href: README_BACKUP, action: 'Lihat caranya',
      ...(!status.lastBackup ? { state: 'todo', text: 'Belum ada cadangan otomatis. Jalankan fungsi pasangTrigger sekali di editor Apps Script.' }
        : late ? { state: 'bad', text: `Cadangan terakhir ${fmtDate(status.lastBackup)}. Seharusnya dibuat setiap hari; periksa trigger di editor Apps Script.` }
          : { state: 'ok', text: `Data sesi, tema, dan pengaturan dicadangkan setiap hari. Terakhir ${fmtDate(status.lastBackup)}.` })
    })
  }
  return steps
}

// tema dan saklar printer ikut dikirim status: kalau berubah, data panduan dimuat ulang
const changeKey = status => JSON.stringify([status.theme, status.themeFramesMissing, status.printerEnabled])

export function mount(root) {
  const summary = el('p', { class: 'muted', 'aria-live': 'polite', text: 'Memeriksa…' })
  const list = el('ol', { class: 'setup-list' })
  const box = el('div', { class: 'fade-swap' }, skeletons(6, { lines: 1 }))
  const again = el('button', { class: 'btn btn-outline', type: 'button', icon: 'arrow-clockwise', text: 'Periksa lagi', onclick: () => load() })
  let data = null
  let status = null
  let shown = ''
  let links = []
  let request = 0

  root.append(
    el('header', { class: 'view-head' }, el('div', {}, el('h1', { text: 'Siapkan acara' }), summary), again),
    box
  )

  function render() {
    const steps = setupSteps({ ...data, status })
    const left = steps.filter(s => s.state === 'todo' || s.state === 'bad').length
    summary.textContent = left ? `${left} dari ${steps.length} langkah masih perlu diperiksa.` : 'Semua langkah siap.'
    const sign = JSON.stringify(steps)
    if (sign !== shown) { // status dimuat tiap 15 detik; yang tidak berubah jangan diganti
      shown = sign
      const focused = links.indexOf(document.activeElement)
      links = steps.map(s => el('a', {
        class: 'btn btn-sm btn-outline', href: s.href, text: s.action,
        target: s.href.startsWith('#') ? null : '_blank', rel: s.href.startsWith('#') ? null : 'noopener'
      }))
      list.replaceChildren(...steps.map((s, i) => el('li', { class: 'card setup-step' },
        el('div', {}, el('h2', { text: s.title }), el('p', { class: 'muted', text: s.text })),
        badge(...BADGE[s.state]),
        links[i]
      )))
      if (links[focused]) links[focused].focus()
    }
    if (box.children[0] !== list) box.replaceChildren(list)
  }

  async function load() {
    const mine = ++request
    again.disabled = true
    if (!data) box.replaceChildren(...skeletons(6, { lines: 1 }))
    try {
      const [settings, templates, themes, now] = await Promise.all(['getSettings', 'listTemplates', 'listThemes', 'getStatus'].map(a => adminApi(a)))
      if (mine !== request) return
      data = { settings, templates, themes }
      status = now
      render()
    } catch (err) {
      if (mine !== request || err.code === 'unauthorized') return
      if (data) return stale()
      summary.textContent = ''
      box.replaceChildren(errorState(err, load))
    } finally {
      if (mine === request) again.disabled = false
    }
  }

  function stale() {
    if (data) summary.textContent = 'Tidak bisa terhubung ke server. Keadaan di bawah mungkin sudah berubah.'
  }

  load()
  const off = onStatus(next => {
    if (!data) return
    const changed = changeKey(next) !== changeKey(status)
    status = next
    if (changed) load()
    else render()
  }, stale)
  return { destroy: () => { request++; off() } }
}
