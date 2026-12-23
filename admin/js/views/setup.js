// views/setup.js — panduan "Siapkan acara": keadaan tiap langkah saat ini, dan link ke halaman yang mengaturnya.
import { adminApi } from '../auth.js'
import { onStatus, summarize } from '../status.js'
import { el, badge, emptyState, errorState } from '../ui.js'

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
  if (status.themeFramesMissing) Object.assign(frames, { state: 'bad', href: '#/tema', action: 'Buka Tema acara', text: 'Semua frame pilihan tema aktif sudah dihapus atau dinonaktifkan. Kiosk memakai frame aktif lain.' })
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
  else if (s.station.lastError) Object.assign(printer, { state: 'bad', text: `Error terakhir: ${s.station.lastError}` })
  else Object.assign(printer, { state: 'ok', text: settings.autoPrint ? `Siap. Setiap sesi dicetak otomatis, ${settings.autoPrintCopies} lembar.` : 'Siap. Cetak otomatis mati, jadi foto dicetak dari halaman ini.' })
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
  steps.push({
    title: 'Kiosk', href: '#/perangkat', action: 'Buka Perangkat',
    ...(!s.kiosks.length ? { state: 'todo', text: 'Belum ada kiosk. Hubungkan perangkat pertama.' }
      : !s.kiosksOnline ? { state: 'todo', text: 'Tidak ada kiosk yang online. Buka halaman kiosk di perangkatnya.' }
        : trouble.length ? { state: 'bad', text: trouble.join('. ') + '.' }
          : { state: 'ok', text: `${s.kiosksOnline} dari ${s.kiosks.length} kiosk online. Coba satu sesi foto sampai QR-nya terbuka di HP.` })
  })
  return steps
}

export function mount(root) {
  const summary = el('p', { class: 'muted', 'aria-live': 'polite', text: 'Memeriksa…' })
  const list = el('ol', { class: 'setup-list' })
  const box = el('div', {}, emptyState('Memuat…'))
  let data = null
  let status = null
  let shown = ''

  root.append(
    el('header', { class: 'view-head' }, el('div', {}, el('h1', { text: 'Siapkan acara' }), summary)),
    box
  )

  function render() {
    if (!data || !status) return
    const steps = setupSteps({ ...data, status })
    const sign = JSON.stringify(steps)
    if (sign === shown) return // status dimuat tiap 15 detik; link yang sedang dipilih jangan diganti
    shown = sign
    const left = steps.filter(s => s.state === 'todo' || s.state === 'bad').length
    summary.textContent = left ? `${left} dari ${steps.length} langkah masih perlu diperiksa.` : 'Semua langkah siap.'
    list.replaceChildren(...steps.map(s => el('li', { class: 'card setup-step' },
      el('div', {}, el('h2', { text: s.title }), el('p', { class: 'muted', text: s.text })),
      badge(...BADGE[s.state]),
      el('a', { class: 'btn btn-sm btn-outline', href: s.href, text: s.action })
    )))
    box.replaceChildren(list)
  }

  async function load() {
    box.replaceChildren(emptyState('Memuat…'))
    try {
      const [settings, templates, themes] = await Promise.all([adminApi('getSettings'), adminApi('listTemplates'), adminApi('listThemes')])
      data = { settings, templates, themes }
      render()
    } catch (err) {
      if (err.code === 'unauthorized') return
      summary.textContent = ''
      box.replaceChildren(errorState(err, load))
    }
  }

  load()
  const off = onStatus(next => { status = next; render() })
  return { destroy: off }
}
