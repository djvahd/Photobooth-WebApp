// Pilihan filter di layar: baris thumbnail, dan pratinjau kamera dengan filter terpasang.
import { FILTERS, applyLook, hasLook } from './looks.js'
import { cropToAspect } from './camera.js'

const THUMB = { width: 108, height: 72 }
const THUMB_EVERY_MS = 300
const FRAME_MS = 33           // paling cepat 30 gambar per detik
const SLOW_MS = 22            // lebih lama dari ini per gambar: resolusi pratinjau diturunkan
const PREVIEW_SIZES = [960, 720, 540, 400] // sisi terpanjang (px)

/**
 * Isi baris filter. Kurang dari dua pilihan → baris disembunyikan, tamu tidak ditanya.
 * @returns fungsi (source, width, height) yang menggambar ulang semua thumbnail dari foto atau video itu
 */
export function renderFilterBar(bar, { filters, look, onPick }) {
  bar.hidden = filters.length < 2
  if (bar.hidden) {
    bar.replaceChildren()
    return () => {}
  }

  const thumbs = filters.map(id => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'filter-chip'
    button.setAttribute('aria-pressed', id === look.filter)
    const canvas = document.createElement('canvas')
    canvas.width = THUMB.width
    canvas.height = THUMB.height
    const name = document.createElement('span')
    name.textContent = FILTERS.find(f => f.id === id).name
    button.append(canvas, name)
    button.addEventListener('click', () => {
      for (const other of bar.children) other.setAttribute('aria-pressed', other === button)
      onPick(id)
    })
    return { id, button, ctx: canvas.getContext('2d', { willReadFrequently: true }) }
  })
  bar.replaceChildren(...thumbs.map(t => t.button))

  return (source, width, height) => {
    const c = cropToAspect(width, height, THUMB.width / THUMB.height)
    for (const { id, ctx } of thumbs) {
      ctx.drawImage(source, c.x, c.y, c.w, c.h, 0, 0, THUMB.width, THUMB.height)
      applyLook(ctx, Object.assign({}, look, { filter: id }))
    }
  }
}

/**
 * Pratinjau kamera dengan filter: canvas menutupi video hanya kalau ada filter atau efek.
 * @param read  () => { look, aspect, drawThumbs }; dibaca tiap gambar, jadi pilihan baru langsung terlihat
 * @returns fungsi untuk menghentikannya
 */
export function startLivePreview(video, canvas, read) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  let size = 0
  let average = 0
  let last = 0
  let lastThumbs = 0
  let request = 0

  function frame(now) {
    request = requestAnimationFrame(frame)
    const vw = video.videoWidth
    const vh = video.videoHeight
    if (!vw || !vh || now - last < FRAME_MS - 4) return
    last = now

    const { look, aspect, drawThumbs } = read()
    try {
      if (now - lastThumbs > THUMB_EVERY_MS) {
        lastThumbs = now
        drawThumbs(video, vw, vh)
      }
      if (!hasLook(look)) {
        canvas.hidden = true
        return
      }

      const started = performance.now()
      const c = cropToAspect(vw, vh, aspect)
      const scale = Math.min(1, PREVIEW_SIZES[size] / Math.max(c.w, c.h))
      const w = Math.round(c.w * scale)
      const h = Math.round(c.h * scale)
      if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h })
      ctx.drawImage(video, c.x, c.y, c.w, c.h, 0, 0, w, h)
      applyLook(ctx, look)
      canvas.hidden = false

      // perangkat lambat: turunkan resolusi pratinjau; hasil akhirnya tidak terpengaruh
      average = average * 0.9 + (performance.now() - started) * 0.1
      if (average > SLOW_MS && size < PREVIEW_SIZES.length - 1) {
        size++
        average = 0
      }
    } catch (err) {
      // pratinjau filter gagal: tamu tetap melihat kamera dan tetap bisa difoto
      console.error('Pratinjau filter gagal:', err)
      stop()
    }
  }

  function stop() {
    cancelAnimationFrame(request)
    canvas.hidden = true
  }

  request = requestAnimationFrame(frame)
  return stop
}
