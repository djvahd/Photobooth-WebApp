// Menggabungkan foto + frame menjadi satu gambar (di browser, dengan canvas).
// Format template sama dengan backend (lihat gas/Templates.js).
import { applyLook, hasLook } from './looks.js'
import { drawDecor } from './decor.js'

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Gambar gagal dimuat'))
    img.src = src
  })
}

// Kanvas yang gagal (mis. memori habis) memberi "data:," tanpa error. Isi seperti itu ditolak server
// selamanya, jadi harus dianggap gagal di sini, selagi fotonya masih bisa diulang.
export function canvasToUrl(canvas, type, quality) {
  const url = canvas.toDataURL(type, quality)
  if (url === 'data:,') throw new Error('Kanvas tidak menghasilkan gambar')
  return url
}

// isi kotak tanpa gepeng (potong bagian tengah)
function drawCover(ctx, img, x, y, w, h) {
  const ir = img.width / img.height
  const tr = w / h
  let sx = 0
  let sy = 0
  let sw = img.width
  let sh = img.height

  if (ir > tr) {
    sw = sh * tr
    sx = (img.width - sw) / 2
  } else {
    sh = sw / tr
    sy = (img.height - sh) / 2
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h)
}

// foto dengan filter: diproses di canvas seukuran kotaknya, lalu ditempel
function drawPhoto(ctx, img, s, scale, look) {
  const canvas = document.createElement('canvas')
  // fish eye memperbesar bagian tengah dua kali: ambil piksel lebih banyak selama fotonya punya
  const size = scale * (look.fisheye ? Math.min(2, Math.max(1, Math.min(img.width / (s.w * scale), img.height / (s.h * scale)))) : 1)
  canvas.width = Math.max(1, Math.round(s.w * size))
  canvas.height = Math.max(1, Math.round(s.h * size))
  const own = canvas.getContext('2d', { willReadFrequently: true })
  own.imageSmoothingQuality = 'high'
  drawCover(own, img, 0, 0, canvas.width, canvas.height)
  applyLook(own, look)
  ctx.drawImage(canvas, s.x, s.y, s.w, s.h)
}

function drawPlaceholder(ctx, index, s) {
  ctx.fillStyle = '#e2e8f0'
  ctx.fillRect(s.x, s.y, s.w, s.h)
  ctx.fillStyle = '#94a3b8'
  ctx.font = `700 ${Math.round(Math.min(s.w, s.h) * 0.35)}px Montserrat, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(index + 1), s.x + s.w / 2, s.y + s.h / 2)
}

/**
 * @param template   { config: { width, height, outputWidth, frameLayer, background, slots, texts } }
 * @param photos     array data URL (boleh kosong untuk pratinjau)
 * @param frameSrc   data URL / URL same-origin PNG frame, atau null
 * @param opts       { width, placeholders, type, quality, look, decor, onProblem }
 *                   look: { filter, fisheye, date }, lihat looks.js; decor: hiasan tamu, lihat decor.js.
 *                   Kalau salah satunya gagal, foto dipasang tanpa itu dan onProblem(err, 'Filter' | 'Hiasan') dipanggil.
 * @returns data URL
 */
export async function composeImage(template, photos, frameSrc, opts = {}) {
  const c = template.config
  const outWidth = opts.width || c.outputWidth || c.width
  const scale = outWidth / c.width

  const canvas = document.createElement('canvas')
  canvas.width = Math.round(c.width * scale)
  canvas.height = Math.round(c.height * scale)

  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingQuality = 'high'
  ctx.scale(scale, scale)

  ctx.fillStyle = c.background || '#ffffff'
  ctx.fillRect(0, 0, c.width, c.height)

  const frame = frameSrc ? await loadImage(frameSrc) : null
  const frameAbove = c.frameLayer !== 'below'

  if (frame && !frameAbove) ctx.drawImage(frame, 0, 0, c.width, c.height)

  for (let i = 0; i < c.slots.length; i++) {
    const s = c.slots[i]
    if (photos && photos[i]) {
      const img = await loadImage(photos[i])
      let drawn = false
      if (hasLook(opts.look)) {
        try {
          drawPhoto(ctx, img, s, scale, opts.look)
          drawn = true
        } catch (err) {
          // lebih baik foto tanpa filter daripada tamu kehilangan fotonya
          if (opts.onProblem) opts.onProblem(err, 'Filter')
        }
      }
      if (!drawn) drawCover(ctx, img, s.x, s.y, s.w, s.h)
    } else if (opts.placeholders) drawPlaceholder(ctx, i, s)
  }

  if (frame && frameAbove) ctx.drawImage(frame, 0, 0, c.width, c.height)

  for (const t of c.texts || []) {
    ctx.fillStyle = t.color || '#000000'
    ctx.font = `${t.weight === 'bold' ? 700 : 400} ${t.size || 32}px Montserrat, sans-serif`
    ctx.textAlign = t.align || 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(t.text, t.x, t.y)
  }

  if (opts.decor && opts.decor.length) {
    let plain = null
    try {
      plain = ctx.getImageData(0, 0, canvas.width, canvas.height) // bisa gagal kalau memori habis
      drawDecor(ctx, opts.decor, c.width)
    } catch (err) {
      if (plain) ctx.putImageData(plain, 0, 0) // jangan tinggalkan hiasan setengah jadi
      if (opts.onProblem) opts.onProblem(err, 'Hiasan')
    }
  }

  return canvasToUrl(canvas, opts.type || 'image/jpeg', opts.quality || 0.92)
}
