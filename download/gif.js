// Perakit GIF (GIF89a) tanpa dependensi: foto-foto satu sesi menjadi satu gambar bergerak.
// Dikerjakan di HP tamu, jadi kiosk dan server tidak terbebani.
import { driveImageBlob } from '../shared/photo-data.js'

const COLORS = 256
const key15 = (r, g, b) => (r >> 3) << 10 | (g >> 3) << 5 | b >> 3

// Memilih 256 warna yang paling mewakili gambar (median cut). → [[r, g, b], …]
function pickPalette(rgba) {
  const count = new Uint32Array(32768)
  for (let i = 0; i < rgba.length; i += 4) count[key15(rgba[i], rgba[i + 1], rgba[i + 2])]++

  const colors = []
  for (let k = 0; k < count.length; k++) if (count[k]) colors.push({ c: [k >> 10, k >> 5 & 31, k & 31], n: count[k] })

  const makeBox = list => {
    let axis = 0
    let range = -1
    for (let a = 0; a < 3; a++) {
      let min = 31
      let max = 0
      for (const { c } of list) { min = Math.min(min, c[a]); max = Math.max(max, c[a]) }
      if (max - min > range) { range = max - min; axis = a }
    }
    const total = list.reduce((sum, x) => sum + x.n, 0)
    return { list, axis, total, score: range * Math.sqrt(total) }
  }

  const boxes = [makeBox(colors)]
  while (boxes.length < COLORS) {
    const box = boxes.reduce((a, b) => (b.score > a.score ? b : a))
    if (!box.score) break // tinggal satu warna per kotak
    box.list.sort((a, b) => a.c[box.axis] - b.c[box.axis])
    let half = 0
    let cut = 0
    while (cut < box.list.length - 1 && half < box.total / 2) half += box.list[cut++].n
    boxes.splice(boxes.indexOf(box), 1, makeBox(box.list.slice(0, cut)), makeBox(box.list.slice(cut)))
  }
  return boxes.map(({ list, total }) => [0, 1, 2].map(a => Math.round(list.reduce((sum, x) => sum + x.c[a] * x.n, 0) / total * 255 / 31)))
}

// Setiap piksel → nomor warna; selisihnya disebar ke piksel tetangga (Floyd-Steinberg) supaya kulit tidak bergaris.
function toIndexes(rgba, width, height, palette) {
  const nearest = new Int16Array(32768).fill(-1)
  const find = (r, g, b) => {
    const k = key15(r, g, b)
    if (nearest[k] >= 0) return nearest[k]
    let best = 0
    let bestDist = Infinity
    palette.forEach((p, i) => {
      const dist = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2
      if (dist < bestDist) { bestDist = dist; best = i }
    })
    return (nearest[k] = best)
  }

  const out = new Uint8Array(width * height)
  let row = new Float32Array((width + 2) * 3)
  let next = new Float32Array((width + 2) * 3)
  const clamp = v => (v < 0 ? 0 : v > 255 ? 255 : v)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const e = (x + 1) * 3
      const want = [clamp(rgba[i] + row[e]), clamp(rgba[i + 1] + row[e + 1]), clamp(rgba[i + 2] + row[e + 2])]
      const index = find(want[0], want[1], want[2])
      out[y * width + x] = index
      for (let a = 0; a < 3; a++) {
        const err = (want[a] - palette[index][a]) / 16
        row[e + 3 + a] += err * 7
        next[e - 3 + a] += err * 3
        next[e + a] += err * 5
        next[e + 3 + a] += err
      }
    }
    ;[row, next] = [next, row.fill(0)]
  }
  return out
}

// Kompresi LZW, dipotong menjadi blok maksimal 255 byte
function writeLzw(out, indexes) {
  const CLEAR = 256
  const END = 257
  let size = 9
  let nextCode = END + 1
  let table = new Map()
  let bits = 0
  let bitCount = 0
  let block = []
  const flush = () => {
    if (!block.length) return
    out.push(block.length, ...block)
    block = []
  }
  const emit = code => {
    bits |= code << bitCount
    bitCount += size
    while (bitCount >= 8) {
      block.push(bits & 255)
      bits >>>= 8
      bitCount -= 8
      if (block.length === 255) flush()
    }
  }

  out.push(8)
  emit(CLEAR)
  let prefix = indexes[0]
  for (let i = 1; i < indexes.length; i++) {
    const key = prefix << 8 | indexes[i]
    const known = table.get(key)
    if (known !== undefined) { prefix = known; continue }
    emit(prefix)
    if (nextCode === 4096) { // kamus penuh: mulai lagi
      emit(CLEAR)
      table = new Map()
      nextCode = END + 1
      size = 9
    } else {
      if (nextCode >= 1 << size) size++
      table.set(key, nextCode++)
    }
    prefix = indexes[i]
  }
  emit(prefix)
  emit(END)
  if (bitCount) block.push(bits & 255)
  flush()
  out.push(0)
}

/** frames: [{ data: RGBA }] berukuran sama → Uint8Array berisi GIF yang berulang terus. */
export async function encodeGif(frames, width, height, delayMs) {
  const u16 = n => [n & 255, n >> 8]
  const out = [...'GIF89a'].map(c => c.charCodeAt(0))
  out.push(...u16(width), ...u16(height), 0x70, 0, 0)
  out.push(0x21, 0xff, 11, ...[...'NETSCAPE2.0'].map(c => c.charCodeAt(0)), 3, 1, 0, 0, 0)

  for (const { data } of frames) {
    await new Promise(resolve => setTimeout(resolve)) // halaman tetap bisa digeser selama merakit
    const palette = pickPalette(data)
    out.push(0x21, 0xf9, 4, 4, ...u16(Math.round(delayMs / 10)), 0, 0)
    out.push(0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0x87)
    for (let i = 0; i < COLORS; i++) out.push(...(palette[i] || [0, 0, 0]))
    writeLzw(out, toIndexes(data, width, height, palette))
  }
  out.push(0x3b)
  return new Uint8Array(out)
}

const MAX_WIDTH = 540
const FRAME_MS = 600

/** GIF hanya pengganti: tidak dibuat kalau ada live photo, atau live photo-nya masih ditunggu. */
export const needsGif = (photos, videos, waiting) => photos.length > 1 && !waiting && !videos.some(Boolean)

/**
 * photos: berkas dari getDownload → Blob GIF, atau null kalau alive() sudah false. Semua foto mengikuti ukuran foto pertama.
 * Satu per satu supaya memori HP lama cukup. Kalau Drive menolak, tidak meminta ke backend: GIF tidak boleh
 * membebani backend yang sedang menerima upload kiosk.
 */
export async function photosToGif(photos, alive) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  const frames = []
  let width = 0
  let height = 0
  for (const file of photos) {
    if (!alive()) return null
    const img = await createImageBitmap(await driveImageBlob(file.id, MAX_WIDTH))
    if (!frames.length) {
      const scale = Math.min(1, MAX_WIDTH / img.width)
      width = canvas.width = Math.round(img.width * scale)
      height = canvas.height = Math.round(img.height * scale)
    }
    const cover = Math.max(width / img.width, height / img.height)
    const w = img.width * cover
    const h = img.height * cover
    ctx.drawImage(img, (width - w) / 2, (height - h) / 2, w, h)
    img.close()
    frames.push(ctx.getImageData(0, 0, width, height))
  }
  if (!alive()) return null
  return new Blob([await encodeGif(frames, width, height, FRAME_MS)], { type: 'image/gif' })
}
