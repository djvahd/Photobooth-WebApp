// Gaya siap pakai: layout + bingkai + filter dalam satu pilihan.
//
// Bingkainya digambar kode ini (bukan file gambar), jadi tetap jalan offline dan teksnya mengikuti
// nama acara dan tanggal. Hurufnya memakai font bawaan perangkat: tidak ada font yang diunduh.
// Hasilnya template biasa (lihat gas/Templates.js); bingkai dipasang di BAWAH foto.

const SERIF = 'Georgia, "Times New Roman", serif'
const MONO = '"Courier New", Courier, monospace'
const SANS = 'Montserrat, "Segoe UI", system-ui, sans-serif'
const SCRIPT = '"Segoe Print", "Bradley Hand", "Comic Sans MS", cursive'
const INK = '#1a1a1a'

const slot = (x, y, w, h) => ({ x, y, w, h })
const rows = (n, x, y, w, h, gap) => Array.from({ length: n }, (_, i) => slot(x, y + i * (h + gap), w, h))

export const STYLES = [
  { id: 'strip', name: 'Strip klasik', filter: 'asli', width: 1080, height: 3240, slots: rows(4, 70, 70, 940, 640, 40), draw: drawStrip },
  {
    id: 'korea', name: '4-cut Korea', filter: 'glow', width: 1200, height: 1800,
    slots: [slot(50, 50, 535, 715), slot(615, 50, 535, 715), slot(50, 795, 535, 715), slot(615, 795, 535, 715)], draw: drawKorea
  },
  { id: 'koran', name: 'Koran jadul', filter: 'bw', width: 1200, height: 1700, slots: [slot(60, 500, 1080, 700), slot(60, 1260, 520, 380)], draw: drawNewspaper },
  { id: 'struk', name: 'Struk', filter: 'bw', width: 800, height: 2000, slots: rows(2, 60, 390, 680, 510, 30), draw: drawReceipt },
  { id: 'polaroid', name: 'Polaroid', filter: 'film', width: 1080, height: 1300, slots: [slot(60, 60, 960, 960)], draw: drawPolaroid },
  { id: 'minimalis', name: 'Potret minimalis', filter: 'asli', width: 1200, height: 1600, slots: [slot(150, 150, 900, 1150)], draw: drawMinimal }
]

const findStyle = id => STYLES.find(s => s.id === id)

/**
 * Template untuk satu gaya.
 * @param event { name, tagline, date (ISO), accent (#rrggbb) }; ikut tersimpan di template, jadi sesi
 *              yang dipulihkan setelah refresh memakai teks yang sama
 * @returns template, atau null kalau gaya tidak dikenal (mis. kiosk versi lama)
 */
export function styleTemplate(id, event) {
  const s = findStyle(id)
  if (!s) return null
  return {
    id: 'gaya-' + s.id,
    style: s.id,
    name: s.name,
    filter: s.filter,
    event,
    version: [s.id, event.name, event.tagline, event.accent, String(event.date).slice(0, 10)].join('|'),
    config: { width: s.width, height: s.height, outputWidth: s.width, frameLayer: 'below', background: '#ffffff', slots: s.slots, texts: [] }
  }
}

// gambar bingkai sebagai data URL
export function drawStyleFrame(template) {
  const s = findStyle(template.style)
  const canvas = document.createElement('canvas')
  canvas.width = s.width
  canvas.height = s.height
  s.draw(canvas.getContext('2d'), s, template.event)
  return canvas.toDataURL('image/png')
}

/* =========================
   ALAT GAMBAR
========================= */

function fillAll(ctx, s, color) {
  ctx.fillStyle = color
  ctx.fillRect(0, 0, s.width, s.height)
}

// dibagi dua baris yang panjangnya paling seimbang
function halves(ctx, text) {
  const words = text.split(' ')
  const wide = i => Math.max(ctx.measureText(words.slice(0, i).join(' ')).width, ctx.measureText(words.slice(i).join(' ')).width)
  let best = 1
  for (let i = 2; i < words.length; i++) if (wide(i) < wide(best)) best = i
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')]
}

// teks di sekitar y: diperkecil sampai muat, lalu dua baris, dan baru dipotong "…" kalau masih terlalu panjang
function line(ctx, text, x, y, { size, font, weight = 400, color = INK, align = 'center', max }) {
  const minSize = size * 0.5
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  let px = size
  const apply = () => { ctx.font = `${weight} ${px}px ${font}` }
  apply()
  while (max && px > minSize && ctx.measureText(text).width > max) {
    px -= 2
    apply()
  }
  const fits = t => !max || ctx.measureText(t).width <= max
  const lines = fits(text) || !text.includes(' ') ? [text] : halves(ctx, text)
  while (lines.length > 1 && px > size * 0.35 && !lines.every(fits)) {
    px -= 2
    apply()
  }
  lines.forEach((shown, i) => {
    while (shown.length > 1 && !fits(shown)) shown = shown.replace(/…$/, '').slice(0, -1) + '…'
    ctx.fillText(shown, x, y + (i - (lines.length - 1) / 2) * px * 1.15)
  })
}

function rule(ctx, x1, y, x2, width, dash = []) {
  ctx.save()
  ctx.strokeStyle = INK
  ctx.lineWidth = width
  ctx.setLineDash(dash)
  ctx.beginPath()
  ctx.moveTo(x1, y)
  ctx.lineTo(x2, y)
  ctx.stroke()
  ctx.restore()
}

// paragraf rata kiri, diperkecil sampai muat di antara y dan bottom
function paragraph(ctx, text, x, y, width, bottom, size, font) {
  ctx.fillStyle = INK
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  let lines
  for (; ; size--) {
    ctx.font = `400 ${size}px ${font}`
    lines = ['']
    for (const word of text.split(' ')) {
      const next = (lines[lines.length - 1] + ' ' + word).trim()
      if (ctx.measureText(next).width > width) lines.push(word)
      else lines[lines.length - 1] = next
    }
    if (size <= 16 || y + (lines.length - 1) * size * 1.4 <= bottom) break
  }
  lines.forEach((t, i) => ctx.fillText(t, x, y + i * size * 1.4))
}

const dateText = (event, options) => {
  const d = new Date(event.date)
  return isNaN(d.getTime()) ? '' : d.toLocaleDateString('id-ID', options)
}
const longDate = event => dateText(event, { day: 'numeric', month: 'long', year: 'numeric' })
const shortDate = event => dateText(event, { day: '2-digit', month: '2-digit', year: 'numeric' }).replace(/\//g, '.')

/* =========================
   BINGKAI
========================= */

function drawStrip(ctx, s, event) {
  fillAll(ctx, s, INK)
  const last = s.slots[s.slots.length - 1]
  const top = last.y + last.h
  const middle = top + (s.height - top) / 2
  line(ctx, event.name, s.width / 2, middle - 50, { size: 92, font: SANS, weight: 700, color: '#ffffff', max: 900 })
  line(ctx, longDate(event), s.width / 2, middle + 55, { size: 46, font: SANS, color: '#d6d6d6', max: 900 })
}

function drawKorea(ctx, s, event) {
  fillAll(ctx, s, '#ffffff')
  line(ctx, event.name, s.width / 2, 1625, { size: 84, font: SANS, weight: 700, max: 1060 })
  line(ctx, shortDate(event), s.width / 2, 1715, { size: 40, font: SANS, color: '#5f6368', max: 1000 })
}

function drawNewspaper(ctx, s, event) {
  fillAll(ctx, s, '#f3ecda')
  const middle = s.width / 2
  line(ctx, 'KABAR BAHAGIA', middle, 125, { size: 128, font: SERIF, weight: 700, max: 1080 })
  rule(ctx, 60, 212, 1140, 6)
  line(ctx, 'EDISI KHUSUS', 60, 242, { size: 28, font: SERIF, align: 'left', max: 380 })
  line(ctx, longDate(event).toUpperCase(), 1140, 242, { size: 28, font: SERIF, align: 'right', max: 640 })
  rule(ctx, 60, 272, 1140, 2)
  line(ctx, event.name, middle, 365, { size: 104, font: SERIF, weight: 700, max: 1080 })
  line(ctx, event.tagline || 'Hari yang akan dikenang semua yang hadir', middle, 452, { size: 38, font: SERIF, weight: 'italic 400', max: 1080 })
  line(ctx, 'Suasana hangat tertangkap kamera di lokasi acara.', middle, 1226, { size: 25, font: SERIF, max: 1080 })
  paragraph(ctx, `Senyum lebar mewarnai ${event.name}. Para tamu datang bersama orang-orang tersayang, berbagi cerita, `
    + 'dan mengabadikan momen di depan kamera. "Seru sekali, mau foto lagi," kata seorang tamu sambil tertawa. '
    + 'Hingga berita ini dicetak, tawa masih terdengar dari segala arah.', 620, 1280, 520, 1640, 29, SERIF)
}

function drawReceipt(ctx, s, event) {
  fillAll(ctx, s, '#fdfdfb')
  const left = 60
  const right = s.width - 60
  const middle = s.width / 2
  const row = (a, b, y, weight) => {
    line(ctx, a, left, y, { size: 36, font: MONO, weight, align: 'left', max: 440 })
    line(ctx, b, right, y, { size: 36, font: MONO, weight, align: 'right', max: 230 })
  }
  line(ctx, event.name.toUpperCase(), middle, 105, { size: 64, font: MONO, weight: 700, max: 680 })
  if (event.tagline) line(ctx, event.tagline, middle, 175, { size: 34, font: MONO, max: 680 })
  rule(ctx, left, 225, right, 3, [14, 10])
  row('TANGGAL', shortDate(event), 270)
  row('KASIR', 'PHOTOBOOTH', 325)

  const last = s.slots[s.slots.length - 1]
  let y = last.y + last.h + 45
  rule(ctx, left, y, right, 3, [14, 10])
  row('2X SENYUM', 'GRATIS', y + 50)
  row('1X KENANGAN', 'GRATIS', y + 105)
  rule(ctx, left, y + 150, right, 3, [14, 10])
  row('TOTAL', 'BAHAGIA', y + 200, 700)
  y += 250

  // hiasan mirip kode batang; polanya tetap dan tidak bisa dipindai
  ctx.fillStyle = INK
  const bars = [3, 1, 2, 1, 1, 3, 2, 2, 1, 1, 4, 1, 1, 2, 3, 1, 2, 1, 1, 1, 3, 2, 1, 2, 1, 4, 1, 1, 2, 2, 1, 3, 1, 1, 2, 1, 3]
  const unit = 480 / bars.reduce((a, b) => a + b, 0)
  let x = middle - 240
  bars.forEach((n, i) => {
    if (i % 2 === 0) ctx.fillRect(x, y, n * unit, 90)
    x += n * unit
  })
  line(ctx, 'TERIMA KASIH SUDAH DATANG', middle, y + 130, { size: 32, font: MONO, max: 680 })
}

function drawPolaroid(ctx, s, event) {
  fillAll(ctx, s, '#fbfaf6')
  line(ctx, event.name, s.width / 2, 1125, { size: 80, font: SCRIPT, max: 940 })
  line(ctx, longDate(event), s.width / 2, 1220, { size: 42, font: SCRIPT, color: '#5f6368', max: 940 })
}

function drawMinimal(ctx, s, event) {
  fillAll(ctx, s, '#ffffff')
  line(ctx, event.name, 150, 1390, { size: 58, font: SANS, weight: 600, align: 'left', max: 900 })
  line(ctx, longDate(event), 150, 1460, { size: 34, font: SANS, color: '#5f6368', align: 'left', max: 900 })
  ctx.fillStyle = event.accent
  ctx.fillRect(150, 1335, 70, 6)
}
