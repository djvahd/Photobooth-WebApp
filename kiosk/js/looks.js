// Filter dan efek foto. Pratinjau kamera, layar review, hasil akhir, dan cetak memakai kode yang sama.
//
// Dihitung per piksel, bukan dengan ctx.filter, karena Safari tidak mendukungnya.
// Semua ukuran relatif terhadap foto, jadi pratinjau kecil dan hasil besar terlihat sama.

const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v)
const GRAY = [0.299, 0.587, 0.114]

// matrix: baris R, G, B. curve(v, kanal): v 0..1. glow dan vignette: kekuatan 0..1.
const RECIPES = {
  bw: {
    matrix: [GRAY, GRAY, GRAY],
    curve: v => contrast(v, 1.15)
  },
  film: {
    matrix: saturation(0.88),
    // bayangan diangkat, merah naik, biru turun
    curve: (v, c) => [0.05, 0.035, 0.05][c] + contrast(v, 0.98) * [0.97, 0.92, 0.8][c],
    vignette: 0.16
  },
  digicam: {
    matrix: saturation(1.12),
    curve: (v, c) => contrast(v, 1.14) * [0.98, 1.01, 1.05][c] + 0.03,
    stamp: true
  },
  glow: {
    matrix: saturation(1.04),
    curve: (v, c) => 0.03 + v * [0.98, 0.96, 0.95][c],
    glow: 0.55
  },
  sepia: {
    matrix: [GRAY, GRAY, GRAY],
    curve: (v, c) => 0.04 + contrast(v, 1.05) * [0.96, 0.83, 0.64][c],
    vignette: 0.25
  }
}

export const NO_FILTER = 'asli'
export const FILTERS = [
  { id: NO_FILTER, name: 'Asli' },
  { id: 'bw', name: 'Hitam putih' },
  { id: 'film', name: 'Film hangat' },
  { id: 'digicam', name: 'Digicam' },
  { id: 'glow', name: 'Soft glow' },
  { id: 'sepia', name: 'Sepia' }
]

export const isFilter = id => id === NO_FILTER || Object.prototype.hasOwnProperty.call(RECIPES, id)

// true = gambar perlu diproses; look: { filter, fisheye, date }
export const hasLook = look => !!look && (!!look.fisheye || Object.prototype.hasOwnProperty.call(RECIPES, look.filter))

// yang boleh dipilih tamu untuk frame atau gaya ini, dan yang terpasang lebih dulu
export function lookOptions(theme, template) {
  const options = (theme && theme.options) || {}
  const allowed = (options.filters || []).filter(isFilter)
  const own = template.filter && template.filter !== NO_FILTER ? template.filter : null // bawaan gaya siap pakai
  const fisheye = !!options.fisheye
  if (allowed.length < 2) {
    const only = own || allowed[0] || NO_FILTER
    return { filters: [only], filter: only, fisheye }
  }
  const filters = own && !allowed.includes(own) ? [own, ...allowed] : allowed
  return { filters, filter: own || (allowed.includes(NO_FILTER) ? NO_FILTER : allowed[0]), fisheye }
}

function contrast(v, k) {
  return (v - 0.5) * k + 0.5
}

function saturation(s) {
  return [0, 1, 2].map(row => GRAY.map((g, col) => g * (1 - s) + (row === col ? s : 0)))
}

/* =========================
   PIKSEL (tanpa canvas, supaya bisa dites)
========================= */

const prepared = new Map()

function prepare(id) {
  if (!prepared.has(id)) {
    const r = RECIPES[id]
    prepared.set(id, {
      m: r.matrix.flat(),
      luts: [0, 1, 2].map(c => Uint8ClampedArray.from({ length: 256 }, (_, i) => clamp(r.curve(i / 255, c) * 255)))
    })
  }
  return prepared.get(id)
}

function applyColor(d, id) {
  const { m, luts: [lr, lg, lb] } = prepare(id)
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]
    const g = d[i + 1]
    const b = d[i + 2]
    d[i] = lr[clamp(m[0] * r + m[1] * g + m[2] * b) | 0]
    d[i + 1] = lg[clamp(m[3] * r + m[4] * g + m[5] * b) | 0]
    d[i + 2] = lb[clamp(m[6] * r + m[7] * g + m[8] * b) | 0]
  }
}

// cahaya lembut: versi kabur dari gambar ditambahkan dengan mode "screen"
const GLOW_CELLS = 72 // sisi terpanjang kisi kabur; tetap, supaya sama di semua ukuran

function applyGlow(d, w, h, strength) {
  const cell = Math.max(w, h) / GLOW_CELLS
  const gw = Math.max(2, Math.round(w / cell))
  const gh = Math.max(2, Math.round(h / cell))
  let grid = new Float32Array(gw * gh * 3)

  // rata-rata tiap sel (paling banyak ±16 contoh, cukup untuk gambar kabur)
  const count = new Uint16Array(gw * gh)
  const step = Math.max(1, Math.floor(cell / 4))
  for (let y = 0; y < h; y += step) {
    const gy = Math.min(gh - 1, Math.floor(y * gh / h))
    for (let x = 0; x < w; x += step) {
      const g = gy * gw + Math.min(gw - 1, Math.floor(x * gw / w))
      const i = (y * w + x) * 4
      grid[g * 3] += d[i]
      grid[g * 3 + 1] += d[i + 1]
      grid[g * 3 + 2] += d[i + 2]
      count[g]++
    }
  }
  for (let g = 0; g < count.length; g++) {
    for (let c = 0; c < 3; c++) grid[g * 3 + c] /= count[g] || 1
  }
  grid = blur(blur(grid, gw, gh, 1, 0), gw, gh, 0, 1)
  grid = blur(blur(grid, gw, gh, 1, 0), gw, gh, 0, 1)

  for (let y = 0; y < h; y++) {
    const fy = Math.min(gh - 1, Math.max(0, (y + 0.5) * gh / h - 0.5))
    const y0 = Math.floor(fy)
    const ty = fy - y0
    const rowA = y0 * gw
    const rowB = Math.min(gh - 1, y0 + 1) * gw
    for (let x = 0; x < w; x++) {
      const fx = Math.min(gw - 1, Math.max(0, (x + 0.5) * gw / w - 0.5))
      const x0 = Math.floor(fx)
      const tx = fx - x0
      const x1 = Math.min(gw - 1, x0 + 1)
      const i = (y * w + x) * 4
      for (let c = 0; c < 3; c++) {
        const top = grid[(rowA + x0) * 3 + c] * (1 - tx) + grid[(rowA + x1) * 3 + c] * tx
        const bottom = grid[(rowB + x0) * 3 + c] * (1 - tx) + grid[(rowB + x1) * 3 + c] * tx
        const light = (top * (1 - ty) + bottom * ty) / 255
        // dikuadratkan: yang bersinar bagian terang, bayangan tidak ikut pucat
        d[i + c] = d[i + c] + (255 - d[i + c]) * light * light * strength
      }
    }
  }
}

function blur(src, w, h, dx, dy) {
  const out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      for (let c = 0; c < 3; c++) {
        let sum = 0
        for (let k = -2; k <= 2; k++) {
          const sx = Math.min(w - 1, Math.max(0, x + k * dx))
          const sy = Math.min(h - 1, Math.max(0, y + k * dy))
          sum += src[(sy * w + sx) * 3 + c]
        }
        out[(y * w + x) * 3 + c] = sum / 5
      }
    }
  }
  return out
}

function applyVignette(d, w, h, strength) {
  for (let y = 0; y < h; y++) {
    const ny = (y + 0.5) / h * 2 - 1
    for (let x = 0; x < w; x++) {
      const nx = (x + 0.5) / w * 2 - 1
      const r2 = (nx * nx + ny * ny) / 2 // 0 di tengah, 1 di sudut
      const k = 1 - strength * r2 * r2 - strength * 0.5 * r2
      const i = (y * w + x) * 4
      d[i] *= k
      d[i + 1] *= k
      d[i + 2] *= k
    }
  }
}

// lensa cembung: tengah membesar, tepi memadat. Sudut foto tetap di sudut, jadi tidak ada bagian kosong.
const FISHEYE_CENTER = 0.5 // 0.5 = tengah tampil dua kali lebih besar

function applyFisheye(d, w, h) {
  const src = d.slice()
  const cx = (w - 1) / 2
  const cy = (h - 1) / 2
  const max2 = cx * cx + cy * cy || 1
  for (let y = 0; y < h; y++) {
    const dy = y - cy
    for (let x = 0; x < w; x++) {
      const dx = x - cx
      const k = FISHEYE_CENTER + (1 - FISHEYE_CENTER) * (dx * dx + dy * dy) / max2
      const sx = cx + dx * k
      const sy = cy + dy * k
      const x0 = sx | 0
      const y0 = sy | 0
      const tx = sx - x0
      const ty = sy - y0
      const a = (y0 * w + x0) * 4
      const right = x0 + 1 < w ? 4 : 0
      const down = y0 + 1 < h ? w * 4 : 0
      const i = (y * w + x) * 4
      for (let c = 0; c < 3; c++) {
        d[i + c] = (src[a + c] * (1 - tx) + src[a + right + c] * tx) * (1 - ty)
          + (src[a + down + c] * (1 - tx) + src[a + down + right + c] * tx) * ty
      }
    }
  }
  applyVignette(d, w, h, 0.3)
}

// data: RGBA (Uint8ClampedArray) berukuran w × h, diubah di tempat
export function applyPixels(data, w, h, look) {
  if (look.fisheye) applyFisheye(data, w, h)
  const recipe = isFilter(look.filter) && RECIPES[look.filter]
  if (!recipe) return
  applyColor(data, look.filter)
  if (recipe.glow) applyGlow(data, w, h, recipe.glow)
  if (recipe.vignette) applyVignette(data, w, h, recipe.vignette)
}

/* =========================
   CAP TANGGAL (gaya kamera saku 2000-an)
========================= */

// angka tujuh segmen digambar sendiri, jadi tidak butuh font dan tetap sama saat offline
//   segmen: a atas, b kanan atas, c kanan bawah, d bawah, e kiri bawah, f kiri atas, g tengah
const SEGMENTS = ['abcdef', 'bc', 'abged', 'abgcd', 'fgbc', 'afgcd', 'afgedc', 'abc', 'abcdefg', 'abcdfg']
const LINES = {
  a: [0, 0, 1, 0], b: [1, 0, 1, 1], c: [1, 1, 1, 2], d: [0, 2, 1, 2], e: [0, 1, 0, 2], f: [0, 0, 0, 1], g: [0, 1, 1, 1]
}

// contoh: 23 12 '26
export function stampText(date) {
  const d = new Date(date)
  if (isNaN(d.getTime())) return ''
  const p = n => String(n).padStart(2, '0')
  return `${p(d.getDate())} ${p(d.getMonth() + 1)} '${p(d.getFullYear() % 100)}`
}

function drawStamp(ctx, x, y, w, h, date) {
  const text = stampText(date)
  if (!text) return
  const size = Math.min(w, h) * 0.055 // tinggi angka
  const half = size / 2
  const advance = { ' ': half * 0.9, "'": half * 0.6 }
  const step = c => advance[c] || half * 1.65
  let cx = x + w - size * 0.9 - [...text].reduce((sum, c) => sum + step(c), 0)
  const top = y + h - size * 1.9

  ctx.save()
  ctx.lineCap = 'round'
  ctx.strokeStyle = '#ff9d2e'
  ctx.shadowColor = 'rgba(255, 80, 0, 0.9)'
  ctx.shadowBlur = size * 0.25
  ctx.lineWidth = size * 0.13
  ctx.beginPath()
  for (const c of text) {
    if (c === "'") {
      ctx.moveTo(cx, top)
      ctx.lineTo(cx, top + half * 0.45)
    } else if (c !== ' ') {
      for (const s of SEGMENTS[c]) {
        const [x1, y1, x2, y2] = LINES[s]
        ctx.moveTo(cx + x1 * half, top + y1 * half)
        ctx.lineTo(cx + x2 * half, top + y2 * half)
      }
    }
    cx += step(c)
  }
  ctx.stroke()
  ctx.restore()
}

/* =========================
   CANVAS
========================= */

// ctx sudah berisi foto (sudah dipotong sesuai kotak frame) yang memenuhi canvas-nya
export function applyLook(ctx, look) {
  if (!hasLook(look)) return
  const { width: w, height: h } = ctx.canvas
  const image = ctx.getImageData(0, 0, w, h)
  applyPixels(image.data, w, h, look)
  ctx.putImageData(image, 0, 0)
  if (RECIPES[look.filter] && RECIPES[look.filter].stamp) drawStamp(ctx, 0, 0, w, h, look.date)
}
