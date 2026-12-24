// Tombol Bagikan (menu bagikan HP) dan Story Instagram di halaman unduh.
import { photoBlob, driveImageBlob } from '../shared/photo-data.js'
import { BRAND } from '../shared/brand.js'
import { locale } from '../shared/i18n.js'
import { themeLogo } from '../shared/theme.js'
import { makeStory } from './story.js'

const $ = id => document.getElementById(id)
const canShare = file => { try { return !!navigator.canShare && navigator.canShare({ files: [file] }) } catch (err) { return false } }

const note = (id, text) => {
  $(id).textContent = text
  $(id).hidden = !text
}

// → 'ok' | 'batal' | 'ulangi' (browser meminta ketukan baru karena berkasnya lama disiapkan) | 'gagal'
async function openShareMenu(data) {
  try {
    await navigator.share(data)
    return 'ok'
  } catch (err) {
    if (err.name === 'AbortError') return 'batal'
    if (err.name === 'NotAllowedError') return 'ulangi'
    console.warn('Menu bagikan gagal:', err)
    return 'gagal'
  }
}

// HP yang tidak bisa membagikan berkas: link halaman ini yang dibagikan atau disalin
async function shareLink() {
  const url = location.href
  if (navigator.share) {
    const result = await openShareMenu({ url })
    if (result !== 'gagal') return result === 'ok' ? 'Browser ini tidak bisa membagikan fotonya langsung, jadi yang dibagikan link halaman ini.' : ''
  }
  try {
    await navigator.clipboard.writeText(url)
    return 'Browser ini tidak bisa membagikan foto. Link halaman ini sudah disalin; tempel di chat, atau unduh fotonya.'
  } catch (err) {
    return 'Browser ini tidak bisa membagikan foto. Unduh fotonya, lalu bagikan dari galeri HP-mu.'
  }
}

const probe = new File([''], 'foto.jpg', { type: 'image/jpeg' })

// → { prepare() }: dipanggil setelah foto utama tampil, supaya menu bagikan langsung terbuka saat ditekan
export function setupShare(token, data, theme) {
  const button = $('share-btn')
  const label = button.querySelector('span')
  let pending = null
  const getFile = () => {
    if (!pending) {
      pending = photoBlob(token, data.final).then(blob => new File([blob], blob.type === 'image/png' ? 'photobooth.png' : 'photobooth.jpg', { type: blob.type }))
      pending.catch(() => { pending = null }) // ketukan berikutnya mencoba lagi
    }
    return pending
  }

  note('share-note', '')
  button.onclick = async () => {
    note('share-note', '')
    button.disabled = true
    label.textContent = 'Menyiapkan…'
    let text = ''
    let next = 'Bagikan'
    try {
      const file = canShare(probe) && await getFile().catch(() => null)
      const result = file && canShare(file) ? await openShareMenu({ files: [file] }) : 'gagal'
      if (result === 'ulangi') next = 'Siap, ketuk lagi'
      if (result === 'gagal') text = await shareLink()
    } finally {
      button.disabled = false
      label.textContent = next
      note('share-note', text)
    }
  }

  setupStory(token, data, theme)
  return { prepare: () => { if (canShare(probe)) getFile().catch(() => {}) } }
}

/* =========================
   STORY INSTAGRAM
========================= */

let storyRun = 0 // naik saat dialog ditutup atau dibuka lagi: pembuatan yang lama dibuang
let storyUrl = ''

const PROGRESS = {
  photo: 'Mengambil foto…',
  load: 'Mengambil live photo…',
  record: 'Merekam 3 detik, jangan tutup halaman ini…'
}

async function logoBlob(theme) {
  const fallback = theme ? themeLogo({ colors: theme.colors }) : BRAND.EVENT_LOGO
  try {
    if (theme && theme.logo) return await driveImageBlob(theme.logo.id, 600)
    return await (await fetch(fallback)).blob()
  } catch (err) {
    return null // story tetap jadi, tanpa logo
  }
}

function setupStory(token, data, theme) {
  const dialog = $('story-dialog')
  $('story-btn').hidden = !data.photos.length
  $('story-btn').onclick = () => { dialog.showModal(); create() }
  $('story-close').onclick = () => dialog.close()
  $('story-retry').onclick = () => create()
  dialog.onclose = () => {
    storyRun++
    clearResult()
  }

  function clearResult() {
    $('story-result').replaceChildren()
    if (storyUrl) URL.revokeObjectURL(storyUrl)
    storyUrl = ''
  }

  function showStep(step, text = '') {
    $('story-busy').hidden = step !== 'busy'
    $('story-done').hidden = step !== 'done'
    $('story-failed').hidden = step !== 'failed'
    $('story-progress').textContent = text
  }

  async function create() {
    const run = ++storyRun
    const alive = () => run === storyRun
    clearResult()
    showStep('busy', PROGRESS.photo)
    try {
      const [photos, logo] = await Promise.all([Promise.all(data.photos.map((file, i) => photoBlob(token, file, i))), logoBlob(theme)])
      if (!alive()) return
      const story = await makeStory({
        token, photos, alive,
        hasVideo: data.photos.map((_, i) => !!(data.videos || [])[i]),
        event: {
          name: theme ? theme.name : BRAND.EVENT_NAME,
          colors: theme && theme.colors,
          logo,
          dateText: new Date(data.createdAt).toLocaleDateString(locale(), { dateStyle: 'long' })
        },
        onProgress: step => { if (alive()) showStep('busy', PROGRESS[step]) }
      })
      if (alive()) showResult(story)
    } catch (err) {
      console.error('Story gagal dibuat:', err)
      if (alive()) showStep('failed')
    }
  }

  function showResult({ blob, moving }) {
    const file = new File([blob], moving ? 'story.mp4' : 'story.jpg', { type: moving ? 'video/mp4' : 'image/jpeg' })
    storyUrl = URL.createObjectURL(blob)
    const media = document.createElement(moving ? 'video' : 'img')
    if (moving) Object.assign(media, { muted: true, loop: true, playsInline: true, autoplay: true })
    media.src = storyUrl
    $('story-result').replaceChildren(media)

    Object.assign($('story-save'), { href: storyUrl, download: file.name })
    const share = $('story-share')
    share.hidden = !canShare(file)
    $('story-hint').textContent = share.hidden
      ? 'Simpan dulu, lalu pilih dari galeri saat membuat Story di Instagram.'
      : 'Pilih Instagram di menu yang muncul, lalu Story.'
    share.onclick = async () => {
      const result = await openShareMenu({ files: [file] })
      if (result === 'gagal' || result === 'ulangi') $('story-hint').textContent = 'Menu bagikan tidak terbuka. Tekan Simpan, lalu unggah dari Instagram.'
    }
    showStep('done')
  }
}

