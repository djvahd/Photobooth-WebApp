// Story Instagram 1080×1920 dari foto-foto satu sesi, dibuat di HP tamu.
// Bergerak (MP4 3 detik dari live photo) kalau bisa; selain itu gambar diam (JPG).
import { loadLiveVideo } from '../shared/live-video.js'
import { mp4Type } from '../shared/mp4.js'
import { themeVars } from '../shared/theme.js'

const W = 1080
const H = 1920
// tertutup nama akun di atas, dan kolom balasan di bawah
const SAFE_TOP = 250
const SAFE_BOTTOM = 340
const HEAD = 280   // logo dan nama acara
const FOOT = 90    // tanggal
const CARD_WIDTH = 940
const PAD = 32
const GAP = 24
const LOGO = 150

const SECONDS = 3
const FPS = 30
const MIN_FRAMES = SECONDS * 8 // lebih sedikit dari ini: HP-nya tidak sanggup, hasilnya patah-patah
const STEP_TIMEOUT_MS = 5000
const DEFAULT_COLORS = { accent: '#2b2b2b', bg: '#ffffff', ink: '' }

// → { card: {x,y,w,h}, cells: [{x,y,w,h}] }: foto disusun sebesar mungkin di antara nama acara dan tanggal
export function storyLayout(count, aspect) {
  const top = SAFE_TOP + HEAD
  const height = H - SAFE_BOTTOM - FOOT - top
  let best = null
  for (let cols = 1; cols <= Math.min(3, count); cols++) {
    const rows = Math.ceil(count / cols)
    const w = Math.min((CARD_WIDTH - 2 * PAD - (cols - 1) * GAP) / cols, (height - 2 * PAD - (rows - 1) * GAP) / rows * aspect)
    if (!best || w > best.w + 1) best = { cols, rows, w, h: w / aspect }
  }
  const { cols, rows, w, h } = best
  const card = { w: cols * w + (cols - 1) * GAP + 2 * PAD, h: rows * h + (rows - 1) * GAP + 2 * PAD }
  card.x = (W - card.w) / 2
  card.y = top + (height - card.h) / 2
  const cells = Array.from({ length: count }, (_, i) => {
    const row = Math.floor(i / cols)
    const inRow = Math.min(cols, count - row * cols) // baris terakhir yang tidak penuh ditaruh di tengah
    const rowWidth = inRow * w + (inRow - 1) * GAP
    return { x: (W - rowWidth) / 2 + (i % cols) * (w + GAP), y: card.y + PAD + row * (h + GAP), w, h }
  })
  return { card, cells }
}

const sizeOf = s => [s.videoWidth || s.width, s.videoHeight || s.height]

function drawCover(g, source, { x, y, w, h }) {
  const [sw, sh] = sizeOf(source)
  const k = Math.max(w / sw, h / sh)
  g.drawImage(source, (sw - w / k) / 2, (sh - h / k) / 2, w / k, h / k, x, y, w, h)
}

function roundRect(g, { x, y, w, h }, r) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}

const makeCanvas = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })

// dikecilkan lalu dibesarkan bertahap: Safari tidak mendukung ctx.filter
function drawBlurred(g, source) {
  let small = makeCanvas(18, 32)
  drawCover(small.getContext('2d'), source, { x: 0, y: 0, w: 18, h: 32 })
  for (const k of [4, 16]) {
    const next = makeCanvas(18 * k, 32 * k)
    const n = next.getContext('2d')
    n.imageSmoothingQuality = 'high'
    n.drawImage(small, 0, 0, next.width, next.height)
    small = next
  }
  g.imageSmoothingQuality = 'high'
  g.drawImage(small, 0, 0, W, H)
}

function fitText(g, text, size, weight, maxWidth) {
  const font = s => `${weight} ${s}px Montserrat, system-ui, sans-serif`
  for (g.font = font(size); size > 34 && g.measureText(text).width > maxWidth;) g.font = font(size -= 2)
  while (text.length > 4 && g.measureText(text).width > maxWidth) text = text.replace(/.…?$/u, '…')
  return text
}

// semua yang tidak bergerak
function drawBase(images, { name, dateText, colors, logo, layout }) {
  const vars = themeVars(colors)
  const canvas = makeCanvas(W, H)
  const g = canvas.getContext('2d')
  drawBlurred(g, images[0])
  g.globalAlpha = 0.7
  g.fillStyle = vars['--bg']
  g.fillRect(0, 0, W, H)
  g.globalAlpha = 1

  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillStyle = vars['--ink']
  let nameY = SAFE_TOP + HEAD / 2
  if (logo) {
    const k = Math.min(500 / logo.width, LOGO / logo.height)
    g.drawImage(logo, (W - logo.width * k) / 2, SAFE_TOP, logo.width * k, logo.height * k)
    nameY = SAFE_TOP + LOGO + 62
  }
  g.fillText(fitText(g, name, 64, 700, CARD_WIDTH), W / 2, nameY)
  g.fillText(fitText(g, dateText, 38, 600, CARD_WIDTH), W / 2, layout.card.y + layout.card.h + FOOT / 2 + 8)

  // bingkai acara
  g.save()
  g.shadowColor = 'rgba(0, 0, 0, 0.35)'
  g.shadowBlur = 50
  g.shadowOffsetY = 18
  g.fillStyle = vars['--accent']
  roundRect(g, layout.card, 40)
  g.fill()
  g.restore()
  return canvas
}

function drawCells(g, sources, layout) {
  layout.cells.forEach((cell, i) => {
    g.save()
    roundRect(g, cell, 18)
    g.clip()
    drawCover(g, sources[i], cell)
    g.restore()
  })
}

const timeout = (promise, ms, what) => {
  let timer
  return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what} terlalu lama`)), ms) })]).finally(() => clearTimeout(timer))
}

// semua live photo diputar bersama dari awal
async function startAll(videos) {
  await timeout(Promise.all(videos.map(async v => {
    v.pause()
    v.currentTime = 0
    await v.play()
  })), STEP_TIMEOUT_MS, 'Memutar live photo')
}

async function record(base, sources, layout, alive) {
  const canvas = makeCanvas(W, H)
  const g = canvas.getContext('2d', { alpha: false })
  const videos = sources.filter(s => s.videoWidth)
  const draw = () => { g.drawImage(base, 0, 0); drawCells(g, sources, layout) }
  await startAll(videos)
  draw()

  const stream = canvas.captureStream(FPS)
  const recorder = new MediaRecorder(stream, { mimeType: mp4Type(true), videoBitsPerSecond: 6_000_000 })
  const chunks = []
  recorder.ondataavailable = e => { if (e.data.size) chunks.push(e.data) }
  let frames = 0
  let timer
  try {
    const stopped = new Promise((resolve, reject) => {
      recorder.onstop = resolve
      recorder.onerror = () => reject(new Error('Perekam berhenti'))
    })
    recorder.start()
    await timeout(new Promise((resolve, reject) => {
      const started = performance.now()
      const step = () => {
        if (!alive()) return reject(new Error('Dibatalkan'))
        try {
          draw()
        } catch (err) {
          return reject(err)
        }
        frames++
        if (performance.now() - started >= SECONDS * 1000) resolve()
      }
      step()
      // bukan requestAnimationFrame: layar 120 Hz tidak perlu menggambar empat kali lebih sering
      timer = setInterval(step, 1000 / FPS)
    }), SECONDS * 1000 + STEP_TIMEOUT_MS, 'Merekam') // layar HP dimatikan: gambarnya berhenti
    recorder.stop()
    await timeout(stopped, STEP_TIMEOUT_MS, 'Menyimpan rekaman')
  } finally {
    clearInterval(timer)
    if (recorder.state !== 'inactive') recorder.stop()
    stream.getTracks().forEach(t => t.stop())
    videos.forEach(v => v.pause())
  }
  const blob = new Blob(chunks, { type: 'video/mp4' })
  if (!blob.size || frames < MIN_FRAMES) throw new Error(`Rekaman tidak layak: ${frames} gambar`)
  return blob
}

/**
 * @param token      token unduh sesi
 * @param photos     Blob foto, urut
 * @param hasVideo   [bool] per foto: ada live photo-nya
 * @param event      { name, colors, logo: Blob|null, dateText }
 * @param onProgress dipanggil dengan 'load' lalu 'record'
 * @param alive      () => false kalau tamu menutup dialognya
 * @returns { blob, moving }; hasil diam kalau tidak ada live photo atau HP tidak sanggup merekam
 */
export async function makeStory({ token, photos, hasVideo, event, onProgress = () => {}, alive = () => true }) {
  const open = blob => new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gambar tidak terbaca'))
    img.src = URL.createObjectURL(blob)
  })
  const images = await Promise.all(photos.map(open))
  const logo = event.logo ? await open(event.logo).catch(() => null) : null
  try {
    if (document.fonts) await timeout(document.fonts.load('700 64px Montserrat'), 2000, 'Font').catch(() => {})
    const layout = storyLayout(images.length, images[0].width / images[0].height)
    const base = drawBase(images, { ...event, colors: event.colors || DEFAULT_COLORS, logo, layout })

    if (hasVideo.some(Boolean) && mp4Type(true) && base.captureStream) {
      try {
        onProgress('load')
        // foto yang videonya gagal tetap tampil diam di samping yang bergerak
        const sources = await Promise.all(images.map((img, i) => (hasVideo[i] ? loadLiveVideo(token, i).catch(() => img) : img)))
        if (sources.some(s => s.videoWidth) && alive()) {
          onProgress('record')
          return { blob: await record(base, sources, layout, alive), moving: true }
        }
      } catch (err) {
        console.warn('Story bergerak gagal, dibuat diam:', err)
      }
    }

    drawCells(base.getContext('2d'), images, layout)
    const blob = await new Promise(resolve => base.toBlob(resolve, 'image/jpeg', 0.92))
    if (!blob) throw new Error('Story tidak bisa dibuat di HP ini')
    return { blob, moving: false }
  } finally {
    for (const img of [...images, logo]) if (img) URL.revokeObjectURL(img.src)
  }
}
