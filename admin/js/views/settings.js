// views/settings.js — auto-print, notifikasi browser, akun.
import { adminApi, logout } from '../auth.js'
import { setPrinterOff } from '../printer.js'
import { el, fill, toast, errorState, confirmDialog, skeletons } from '../ui.js'
import { api } from '../../../shared/api.js'
import { retentionCard } from './expired.js'
import { PIN_PATTERN, makePin } from '../../../shared/pin.js'

export function mount(root) {
  const printCard = el('section', { class: 'card fade-swap' }, skeletons(1, { lines: 4 }))
  const liveCard = el('section', { class: 'card', hidden: true })
  const pinCard = el('section', { class: 'card', hidden: true })
  const retentionBox = el('section', { class: 'card', hidden: true })
  const emailCard = el('section', { class: 'card', hidden: true })
  const englishCard = el('section', { class: 'card', hidden: true })
  const galleryCard = el('section', { class: 'card', hidden: true })
  const notifCard = el('section', { class: 'card' })
  const accountCard = el('section', { class: 'card' })

  root.append(
    el('header', { class: 'view-head' }, el('h1', { text: 'Pengaturan' })),
    el('div', { class: 'settings-grid' }, printCard, liveCard, pinCard, englishCard, galleryCard, retentionBox, notifCard, emailCard, accountCard)
  )

  async function loadPrint() {
    let settings
    try {
      settings = await adminApi('getSettings')
    } catch (err) {
      if (err.code !== 'unauthorized') printCard.replaceChildren(errorState(err, loadPrint))
      return
    }

    renderPin(settings.kioskPinSet)
    renderLive(settings.livePhoto)
    renderEnglish(settings.english)
    renderGallery(settings)
    renderRetention(settings)
    renderEmail(settings)

    const auto = el('input', { type: 'checkbox', checked: settings.autoPrint })
    const copies = el('select', { class: 'input input-sm' },
      [1, 2, 3, 4, 5].map(n => el('option', { value: String(n), text: `${n} lembar`, selected: n === settings.autoPrintCopies })))
    const save = el('button', {
      class: 'btn btn-primary', type: 'button', text: 'Simpan',
      onclick: async () => {
        save.disabled = true
        try {
          await adminApi('saveSettings', { settings: { autoPrint: auto.checked, autoPrintCopies: Number(copies.value) } })
          toast('Pengaturan disimpan', 'ok')
        } catch (err) {
          toast(err.message, 'bad')
        } finally {
          save.disabled = false
        }
      }
    })

    const usePrinter = el('input', {
      type: 'checkbox', checked: settings.printerEnabled,
      onchange: async () => {
        const on = usePrinter.checked
        usePrinter.disabled = true
        try {
          if (!on && !await confirmPrinterOff()) return
          const result = await adminApi('saveSettings', { settings: { printerEnabled: on } })
          setPrinterOff(!result.printerEnabled)
          const cancelled = result.cancelledJobs ? ` ${result.cancelledJobs} job yang menunggu dibatalkan.` : ''
          toast((on ? 'Printer dipakai lagi.' : 'Pencetakan dimatikan.') + cancelled, 'ok')
        } catch (err) {
          toast(err.message, 'bad')
        } finally {
          loadPrint() // tampilkan keadaan yang benar-benar tersimpan
        }
      }
    })

    if (settings.printerEnabled === false) {
      return printCard.replaceChildren(
        el('h2', { text: 'Printer' }),
        el('label', { class: 'switch' }, usePrinter, el('span', { text: 'Pakai printer' })),
        el('p', { class: 'muted', text: 'Pencetakan mati. Foto tetap tersimpan dan tamu tetap mendapat QR.' })
      )
    }

    fill(printCard,
      // backend lama belum mengenal saklar ini
      settings.printerEnabled === undefined ? null : [
        el('h2', { text: 'Printer' }),
        el('label', { class: 'switch' }, usePrinter, el('span', { text: 'Pakai printer' })),
        el('p', { class: 'muted', text: 'Matikan kalau acara ini tidak mencetak foto. Tombol dan menu cetak akan hilang.' })
      ],
      el('h2', { text: 'Cetak otomatis' }),
      el('p', { class: 'muted', text: 'Setiap sesi yang selesai diupload langsung masuk antrean print, tanpa perlu klik Cetak.' }),
      el('label', { class: 'switch' }, auto, el('span', { text: 'Cetak otomatis setiap sesi' })),
      el('div', { class: 'row' }, el('span', { text: 'Jumlah per sesi' }), copies),
      el('div', { class: 'row' }, save)
    )
  }

  function renderLive(on) {
    liveCard.hidden = on === undefined // backend lama belum mengenal live photo
    const toggle = el('input', {
      type: 'checkbox', checked: on,
      onchange: async () => {
        const wanted = toggle.checked
        toggle.disabled = true
        try {
          renderLive((await adminApi('saveSettings', { settings: { livePhoto: wanted } })).livePhoto)
          toast(`Live photo ${wanted ? 'dinyalakan' : 'dimatikan'}. Kiosk mengikutinya dalam sekitar 1 menit.`, 'ok')
        } catch (err) {
          toast(err.message, 'bad')
          renderLive(on)
        }
      }
    })
    fill(liveCard,
      el('h2', { text: 'Live photo' }),
      el('label', { class: 'switch' }, toggle, el('span', { text: 'Rekam live photo' })),
      el('p', { class: 'muted', text: 'Kiosk merekam video pendek tanpa suara selama hitung mundur, dan memberi tahu tamu sebelum mulai. Video dikirim paling akhir, jadi foto dan cetak tidak menunggunya.' }))
  }

  function renderEnglish(on) {
    englishCard.hidden = on === undefined // backend lama
    const toggle = el('input', {
      type: 'checkbox', checked: on,
      onchange: async () => {
        const wanted = toggle.checked
        toggle.disabled = true
        try {
          renderEnglish((await adminApi('saveSettings', { settings: { english: wanted } })).english)
          toast(`Pilihan bahasa Inggris ${wanted ? 'ditampilkan' : 'disembunyikan'}. Kiosk mengikutinya dalam sekitar 1 menit.`, 'ok')
        } catch (err) {
          toast(err.message, 'bad')
          renderEnglish(on)
        }
      }
    })
    fill(englishCard,
      el('h2', { text: 'Bahasa Inggris' }),
      el('label', { class: 'switch' }, toggle, el('span', { text: 'Tampilkan pilihan bahasa Inggris' })),
      el('p', { class: 'muted', text: 'Tamu bisa mengganti bahasa di layar awal kiosk dan di halaman unduh. Kiosk kembali ke bahasa Indonesia untuk tamu berikutnya.' }))
  }

  function renderGallery({ gallery, galleryKey }) {
    galleryCard.hidden = gallery === undefined // backend lama
    const link = new URL('../galeri/', location.href).href.split('#')[0] + '#k=' + galleryKey
    const toggle = el('input', {
      type: 'checkbox', checked: gallery,
      onchange: async () => {
        const wanted = toggle.checked
        toggle.disabled = true
        try {
          renderGallery(await adminApi('saveSettings', { settings: { gallery: wanted } }))
          toast(wanted ? 'Galeri dinyalakan. Kiosk mulai menanyakan persetujuan dalam sekitar 1 menit.' : 'Galeri dimatikan. Link lamanya tidak bisa dibuka lagi.', 'ok')
        } catch (err) {
          toast(err.message, 'bad')
          renderGallery({ gallery, galleryKey })
        }
      }
    })
    fill(galleryCard,
      el('h2', { text: 'Galeri layar besar' }),
      el('label', { class: 'switch' }, toggle, el('span', { text: 'Nyalakan galeri' })),
      el('p', { class: 'muted', text: 'Menampilkan foto acara yang sedang aktif di TV atau proyektor. Hanya foto yang disetujui tamu di kiosk, dari 24 jam terakhir. Untuk mengeluarkan satu foto, buka sesinya di Sesi foto.' }),
      gallery ? el('div', { class: 'row' },
        el('a', { class: 'btn btn-primary', href: link, target: '_blank', rel: 'noopener', icon: 'arrow-square-out', text: 'Buka galeri' }),
        el('button', {
          class: 'btn btn-outline', type: 'button', icon: 'copy', text: 'Salin link',
          onclick: () => navigator.clipboard.writeText(link).then(() => toast('Link disalin', 'ok'), () => toast('Gagal menyalin link', 'bad'))
        })) : null)
  }

  function renderRetention(settings) {
    retentionBox.hidden = settings.retentionDays === undefined // backend lama
    if (!retentionBox.hidden) fill(retentionBox, ...retentionCard(settings, renderRetention))
  }

  function renderEmail({ alertEmail, alertCheckedAt }) {
    emailCard.hidden = alertEmail === undefined // backend lama
    const input = el('input', { class: 'input', type: 'email', maxlength: '120', autocomplete: 'email', placeholder: 'nama@contoh.com', 'aria-label': 'Alamat email peringatan', value: alertEmail || '' })
    const run = async (button, job) => {
      button.disabled = true
      try {
        await job()
      } catch (err) {
        toast(err.message, 'bad')
      } finally {
        button.disabled = false
      }
    }
    const save = el('button', {
      class: 'btn btn-primary', type: 'button', text: 'Simpan',
      onclick: () => run(save, async () => {
        const saved = await adminApi('saveSettings', { settings: { alertEmail: input.value.trim() } })
        toast(saved.alertEmail ? 'Alamat email disimpan' : 'Email peringatan dimatikan', 'ok')
        renderEmail({ alertCheckedAt, ...saved })
      })
    })
    const test = el('button', {
      class: 'btn btn-outline', type: 'button', text: 'Kirim email percobaan',
      onclick: () => run(test, async () => {
        await adminApi('testAlert')
        toast('Email percobaan dikirim. Cek juga folder spam.', 'ok')
      })
    })
    fill(emailCard,
      el('h2', { text: 'Email peringatan' }),
      el('p', { class: 'muted', text: 'Dikirim saat kiosk terputus lebih dari 10 menit, cetakan gagal, atau foto menunggu dicetak padahal laptop printer mati. Paling banyak 6 email sehari. Kosongkan alamatnya untuk mematikan.' }),
      input,
      el('div', { class: 'row' }, save, alertEmail ? test : null),
      alertEmail && !alertCheckedAt ? el('p', { class: 'error-text', text: 'Pemeriksaan otomatis belum jalan. Jalankan pasangTrigger di Apps Script (file Backup.gs), lalu tunggu 10 menit.' }) : null)
  }

  function renderPin(isSet) {
    pinCard.hidden = isSet === undefined // backend lama belum mengenal PIN
    const input = el('input', { class: 'input', inputmode: 'numeric', maxlength: '8', autocomplete: 'off', placeholder: '4 sampai 8 angka', 'aria-label': 'PIN kiosk baru' })
    const send = async (button, pin, message) => {
      button.disabled = true
      try {
        const saved = await adminApi('saveSettings', { settings: { kioskPin: pin && await makePin(pin) } })
        toast(message, 'ok')
        renderPin(saved.kioskPinSet)
      } catch (err) {
        toast(err.message, 'bad')
        button.disabled = false
      }
    }
    const save = el('button', {
      class: 'btn btn-primary', type: 'button', text: isSet ? 'Ganti PIN' : 'Pasang PIN',
      onclick: () => (PIN_PATTERN.test(input.value.trim()) ? send(save, input.value.trim(), 'PIN disimpan. Kiosk menerimanya dalam sekitar 1 menit.') : toast('PIN harus 4 sampai 8 angka', 'bad'))
    })
    const remove = el('button', {
      class: 'btn btn-outline', type: 'button', text: 'Hapus PIN',
      onclick: async () => { if (await confirmDialog('Hapus PIN kiosk? Siapa pun di depan kiosk bisa membuka pengaturan dan menyalin foto yang belum terkirim.', { okText: 'Hapus PIN', danger: true })) send(remove, null, 'PIN dihapus') }
    })
    input.addEventListener('keydown', e => { if (e.key === 'Enter' && !save.disabled) save.click() })
    fill(pinCard,
      el('h2', { text: 'PIN kiosk' }),
      el('p', { class: 'muted', text: 'Diminta saat membuka pengaturan kiosk dan menyalin foto dari layar pairing. Tetap berlaku saat kiosk offline.' }),
      el('p', isSet ? { class: 'ok-text', icon: 'check', text: 'PIN terpasang' } : { class: 'muted', text: 'Belum ada PIN' }),
      input,
      el('div', { class: 'row' }, save, isSet ? remove : null),
      el('p', { class: 'muted small', text: 'Lupa PIN? Pasang yang baru di sini. Kiosk menerimanya begitu terhubung ke internet, dan foto tetap terkirim tanpa PIN.' }))
  }

  async function confirmPrinterOff() {
    const { queued } = (await adminApi('getStatus')).printQueue
    return confirmDialog(queued
      ? `Matikan pencetakan? ${queued} job yang masih menunggu akan dibatalkan dan tidak tercetak saat printer dinyalakan lagi.`
      : 'Matikan pencetakan? Tidak ada job yang sedang menunggu.', { okText: 'Matikan', danger: true })
  }

  function renderNotif() {
    const supported = 'Notification' in window
    const permission = supported ? Notification.permission : 'unsupported'
    notifCard.replaceChildren(
      el('h2', { text: 'Notifikasi' }),
      el('p', { class: 'muted', text: 'Tampilkan notifikasi browser saat kiosk offline, upload gagal, atau print bermasalah.' }),
      permission === 'granted' ? el('p', { class: 'ok-text', icon: 'check', text: 'Notifikasi aktif di browser ini' })
        : permission === 'denied' ? el('p', { class: 'error-text', text: 'Notifikasi diblokir. Izinkan lewat ikon gembok di address bar.' })
          : permission === 'unsupported' ? el('p', { class: 'muted', text: 'Browser ini tidak mendukung notifikasi.' })
            : el('button', {
              class: 'btn btn-outline', type: 'button', icon: 'bell', text: 'Aktifkan notifikasi',
              onclick: async () => { await Notification.requestPermission(); renderNotif() }
            })
    )
  }

  async function renderAccount() {
    let version = '…'
    accountCard.replaceChildren(
      el('h2', { text: 'Akun' }),
      el('p', { class: 'muted', text: 'Password admin diatur di Apps Script: Project Settings → Script Properties → ADMIN_PASSWORD.' }),
      el('button', {
        class: 'btn btn-outline', type: 'button', icon: 'sign-out', text: 'Keluar',
        onclick: async () => { await logout(); location.hash = '' ; location.reload() }
      })
    )
    try {
      version = (await api('ping')).version
    } catch (err) {
      version = 'tidak terjangkau'
    }
    accountCard.append(el('p', { class: 'muted small', text: `Versi backend: ${version}` }))
  }

  loadPrint()
  renderNotif()
  renderAccount()
  return { destroy() {} }
}
