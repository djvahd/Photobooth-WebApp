// Stiker dan coretan di atas hasil foto.
//
// Hiasan disimpan sebagai data, bukan gambar: { items: [...] } dengan posisi dan ukuran relatif terhadap
// lebar hasil foto, jadi tampilan di layar dan hasil cetak sama. Semua stiker digambar kode ini sendiri.
//   stiker  : { type: 'sticker', id, x, y, size, turn }   turn dalam radian
//   coretan : { type: 'stroke', color, width, points: [x1, y1, x2, y2, …] }

export const PEN_COLORS = [
  ['Putih', '#ffffff'], ['Hitam', '#1a1a1a'], ['Merah', '#e5383b'], ['Kuning', '#ffc300'], ['Biru', '#1d72f3'], ['Merah muda', '#ff5fa2']
]
export const PEN_WIDTH = 0.014
export const STICKER_SIZE = { start: 0.24, min: 0.08, max: 0.8 }

// tiap stiker digambar di kotak 1 × 1 dengan titik tengah 0,0
export const STICKERS = [
  { id: 'hati', name: 'Hati', draw: ctx => cut(ctx, heart, '#ff3d6e') },
  { id: 'bintang', name: 'Bintang', draw: ctx => cut(ctx, c => star(c, 5, 0.46, 0.21), '#ffc300') },
  { id: 'kilau', name: 'Kilau', draw: ctx => cut(ctx, c => star(c, 4, 0.46, 0.12), '#7ad7ff') },
  { id: 'bunga', name: 'Bunga', draw: drawFlower },
  { id: 'mahkota', name: 'Mahkota', draw: drawCrown },
  { id: 'topi', name: 'Topi pesta', draw: drawHat },
  { id: 'kacamata', name: 'Kacamata', draw: drawGlasses },
  { id: 'yeay', name: 'Yeay!', draw: drawBubble }
]

/* =========================
   GAMBAR
========================= */

// width = lebar hasil foto dalam satuan ctx saat ini
export function drawDecor(ctx, items, width) {
  for (const item of items) {
    ctx.save()
    try {
      drawItem(ctx, item, width)
    } finally {
      ctx.restore()
    }
  }
}

function drawItem(ctx, item, width) {
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  if (item.type === 'stroke') return drawStroke(ctx, item, width)
  const sticker = STICKERS.find(s => s.id === item.id)
  if (!sticker) return // dari versi lebih baru
  ctx.translate(item.x * width, item.y * width)
  ctx.rotate(item.turn)
  ctx.scale(item.size * width, item.size * width)
  sticker.draw(ctx)
}

function drawStroke(ctx, { color, width: thick, points: p }, width) {
  ctx.strokeStyle = color
  ctx.lineWidth = thick * width
  ctx.beginPath()
  ctx.moveTo(p[0] * width, p[1] * width)
  // lengkung lewat titik tengah, supaya coretan jari tidak patah-patah
  for (let i = 2; i < p.length - 2; i += 2) {
    ctx.quadraticCurveTo(p[i] * width, p[i + 1] * width, (p[i] + p[i + 2]) / 2 * width, (p[i + 1] + p[i + 3]) / 2 * width)
  }
  ctx.lineTo(p[p.length - 2] * width, p[p.length - 1] * width) // satu titik saja = bulatan kecil
  ctx.stroke()
}

// bentuk berwarna dengan tepi putih seperti stiker kertas
function cut(ctx, path, color) {
  ctx.beginPath()
  path(ctx)
  ctx.closePath()
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 0.08
  ctx.stroke()
  ctx.fillStyle = color
  ctx.fill()
}

function heart(c) {
  c.moveTo(0, 0.4)
  c.bezierCurveTo(-0.62, 0, -0.42, -0.44, -0.18, -0.4)
  c.bezierCurveTo(-0.08, -0.39, 0, -0.3, 0, -0.22)
  c.bezierCurveTo(0, -0.3, 0.08, -0.39, 0.18, -0.4)
  c.bezierCurveTo(0.42, -0.44, 0.62, 0, 0, 0.4)
}

function star(c, tips, outer, inner) {
  for (let i = 0; i < tips * 2; i++) {
    const r = i % 2 ? inner : outer
    const a = Math.PI * i / tips - Math.PI / 2
    c.lineTo(Math.cos(a) * r, Math.sin(a) * r)
  }
}

function drawFlower(ctx) {
  cut(ctx, c => {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * i / 3
      c.moveTo(Math.cos(a) * 0.25 + 0.17, Math.sin(a) * 0.25)
      c.arc(Math.cos(a) * 0.25, Math.sin(a) * 0.25, 0.17, 0, Math.PI * 2)
    }
  }, '#ff8fc0')
  ctx.fillStyle = '#ffd23f'
  ctx.beginPath()
  ctx.arc(0, 0, 0.14, 0, Math.PI * 2)
  ctx.fill()
}

function drawCrown(ctx) {
  cut(ctx, c => {
    c.moveTo(-0.42, 0.28)
    c.lineTo(-0.46, -0.2)
    c.lineTo(-0.2, 0.02)
    c.lineTo(0, -0.34)
    c.lineTo(0.2, 0.02)
    c.lineTo(0.46, -0.2)
    c.lineTo(0.42, 0.28)
  }, '#ffc300')
  for (const [x, color] of [[-0.24, '#e5383b'], [0, '#1d72f3'], [0.24, '#2fa84f']]) {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, 0.16, 0.055, 0, Math.PI * 2)
    ctx.fill()
  }
}

function drawHat(ctx) {
  const cone = c => {
    c.moveTo(-0.32, 0.4)
    c.lineTo(0, -0.34)
    c.lineTo(0.32, 0.4)
  }
  cut(ctx, cone, '#8b5cf6')
  ctx.save()
  ctx.beginPath()
  cone(ctx)
  ctx.closePath()
  ctx.clip()
  ctx.strokeStyle = '#ffd23f'
  ctx.lineWidth = 0.07
  for (const y of [-0.05, 0.17, 0.39]) {
    ctx.beginPath()
    ctx.moveTo(-0.4, y + 0.08)
    ctx.lineTo(0.4, y - 0.08)
    ctx.stroke()
  }
  ctx.restore()
  cut(ctx, c => c.arc(0, -0.36, 0.09, 0, Math.PI * 2), '#ff5fa2')
}

function drawGlasses(ctx) {
  cut(ctx, c => {
    for (const x of [-0.24, 0.24]) {
      c.moveTo(x + 0.2, 0)
      c.arc(x, 0, 0.2, 0, Math.PI * 2)
    }
    c.moveTo(-0.08, -0.06)
    c.lineTo(0.08, -0.06)
    c.lineTo(0.08, 0.02)
    c.lineTo(-0.08, 0.02)
  }, '#1a1a1a')
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)'
  ctx.lineWidth = 0.035
  for (const x of [-0.24, 0.24]) {
    ctx.beginPath()
    ctx.moveTo(x - 0.09, 0.03)
    ctx.lineTo(x, -0.09)
    ctx.stroke()
  }
}

function drawBubble(ctx) {
  cut(ctx, c => {
    c.ellipse(0, -0.05, 0.47, 0.3, 0, Math.PI * 0.72, Math.PI * 2.6)
    c.lineTo(-0.3, 0.42)
  }, '#1d72f3')
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  // ukuran font di bawah 1px tidak didukung semua browser: gambar besar lalu perkecil
  ctx.scale(0.01, 0.01)
  ctx.font = '800 26px Montserrat, "Segoe UI", system-ui, sans-serif'
  ctx.fillText('Yeay!', 0, -4, 80)
}

/* =========================
   MENGUBAH HIASAN
========================= */

// stiker teratas di titik ini, atau -1
export function stickerAt(items, x, y) {
  for (let i = items.length - 1; i >= 0; i--) {
    const s = items[i]
    if (s.type === 'sticker' && Math.hypot(s.x - x, s.y - y) <= s.size * 0.55) return i
  }
  return -1
}

export function resizeSticker(sticker, factor) {
  sticker.size = Math.min(STICKER_SIZE.max, Math.max(STICKER_SIZE.min, sticker.size * factor))
}

/**
 * Layar menghias. Elemen dialognya ada di index.html (#decor-dialog).
 * @param opts { base: gambar hasil tanpa hiasan (data URL), items, idleSeconds, onChange(items) dipanggil setiap satu perubahan selesai }
 * @returns Promise berisi items yang baru; ditutup dengan cara apa pun, hiasan yang sudah dibuat tetap ikut
 */
export async function editDecor(dialog, { base, items: initial, idleSeconds, onChange }) {
  const image = new Image()
  image.src = base
  await image.decode()

  const $ = id => dialog.querySelector('#' + id)
  const items = structuredClone(initial)
  const canvas = $('decor-canvas')
  const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight))
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const ctx = canvas.getContext('2d')
  const bottom = canvas.height / canvas.width // batas bawah dalam satuan lebar

  // keadaan sebelum tiap perubahan, untuk Urungkan; hiasan lama bisa diurungkan satu per satu
  const past = items.map((_, i) => items.slice(0, i))
  // titik coretan tidak ikut disalin: coretan yang sudah jadi tidak pernah berubah
  const remember = () => past.push(items.map(item => Object.assign({}, item)))

  let pen = null       // warna yang dipakai, atau null = memindahkan stiker
  let selected = -1
  let drag = null      // { id, dx, dy } atau { id, stroke }
  let queued = false

  function paint() {
    if (queued) return
    queued = true
    requestAnimationFrame(() => {
      queued = false
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
      drawDecor(ctx, items, canvas.width)
      const s = items[selected]
      if (!s) return
      ctx.save()
      ctx.lineWidth = canvas.width * 0.004
      ctx.setLineDash([canvas.width * 0.015, canvas.width * 0.01])
      for (const [color, offset] of [['#1a1a1a', 0], ['#ffffff', canvas.width * 0.0125]]) {
        ctx.strokeStyle = color
        ctx.lineDashOffset = offset
        ctx.beginPath()
        ctx.arc(s.x * canvas.width, s.y * canvas.width, s.size * canvas.width * 0.58, 0, Math.PI * 2)
        ctx.stroke()
      }
      ctx.restore()
    })
  }

  function refresh() {
    $('decor-sticker-tools').inert = !items[selected]
    $('decor-undo').disabled = !past.length
    for (const b of $('decor-pens').children) b.setAttribute('aria-pressed', b.dataset.color === (pen || ''))
    paint()
  }

  const setPen = color => {
    pen = color
    if (pen) selected = -1
    refresh()
  }

  const button = (className, label, onclick) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = className
    b.setAttribute('aria-label', label)
    b.title = label
    b.onclick = onclick
    return b
  }

  $('decor-stickers').replaceChildren(...STICKERS.map(s => {
    const b = button('decor-sticker', s.name, () => {
      // sedikit bergeser tiap kali, supaya stiker berikutnya tidak menutupi yang sebelumnya
      const n = items.length % 5
      remember()
      items.push({ type: 'sticker', id: s.id, x: 0.4 + n * 0.05, y: Math.min(bottom * 0.4, 0.5) + n * 0.03, size: STICKER_SIZE.start, turn: 0 })
      pen = null
      selected = items.length - 1
      refresh()
      onChange(items)
    })
    const icon = document.createElement('canvas')
    icon.width = icon.height = 112
    drawDecor(icon.getContext('2d'), [{ type: 'sticker', id: s.id, x: 0.5, y: 0.5, size: 0.86, turn: 0 }], 112)
    b.append(icon)
    return b
  }))

  $('decor-pens').replaceChildren(...PEN_COLORS.map(([name, color]) => {
    const b = button('decor-pen', `Pena ${name.toLowerCase()}`, () => setPen(pen === color ? null : color))
    b.dataset.color = color
    b.style.background = color
    return b
  }))

  const change = fn => () => {
    if (!items[selected]) return
    remember()
    fn(items[selected])
    refresh()
    onChange(items)
  }
  $('decor-bigger').onclick = change(s => resizeSticker(s, 1.2))
  $('decor-smaller').onclick = change(s => resizeSticker(s, 1 / 1.2))
  $('decor-turn').onclick = change(s => { s.turn += Math.PI / 12 })
  $('decor-remove').onclick = change(() => { items.splice(selected, 1); selected = -1 })
  $('decor-undo').onclick = () => {
    if (!past.length) return
    items.splice(0, items.length, ...past.pop())
    selected = -1
    refresh()
    onChange(items)
  }

  const point = e => {
    const r = canvas.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width]
  }
  canvas.onpointerdown = e => {
    if (drag) return // jari kedua diabaikan
    const [x, y] = point(e)
    if (pen) {
      const stroke = { type: 'stroke', color: pen, width: PEN_WIDTH, points: [x, y] }
      remember()
      items.push(stroke)
      drag = { id: e.pointerId, stroke }
    } else {
      selected = stickerAt(items, x, y)
      const s = items[selected]
      if (s) drag = { id: e.pointerId, dx: s.x - x, dy: s.y - y }
    }
    if (drag) canvas.setPointerCapture(e.pointerId)
    refresh()
  }
  canvas.onpointermove = e => {
    if (!drag || drag.id !== e.pointerId) return
    const [x, y] = point(e)
    if (drag.stroke) {
      const p = drag.stroke.points
      if (Math.hypot(x - p[p.length - 2], y - p[p.length - 1]) < 0.004) return
      p.push(x, y)
    } else if (items[selected]) {
      if (!drag.moved) remember()
      drag.moved = true
      // titik tengahnya tetap di dalam foto, supaya stiker tidak hilang
      items[selected].x = Math.min(1, Math.max(0, x + drag.dx))
      items[selected].y = Math.min(bottom, Math.max(0, y + drag.dy))
    }
    paint()
  }
  canvas.onpointerup = canvas.onpointercancel = e => {
    if (!drag || drag.id !== e.pointerId) return
    const changed = drag.stroke || drag.moved
    drag = null
    if (changed) onChange(items)
  }

  // tamu pergi: kembali ke review, yang lalu menyimpan foto seperti biasa
  let idle
  const alive = () => {
    clearTimeout(idle)
    idle = setTimeout(() => dialog.close(), idleSeconds * 1000)
  }
  dialog.addEventListener('pointerdown', alive)
  dialog.addEventListener('pointermove', alive)
  alive()
  $('decor-done').onclick = () => dialog.close()

  refresh()
  dialog.showModal()
  await new Promise(resolve => dialog.addEventListener('close', resolve, { once: true }))
  clearTimeout(idle)
  dialog.removeEventListener('pointerdown', alive)
  dialog.removeEventListener('pointermove', alive)
  return items
}
