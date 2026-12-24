// Tes perakit GIF halaman unduh (download/gif.js): hasilnya dibaca ulang oleh pembaca GIF terpisah di berkas ini.
import { encodeGif, needsGif, photosToGif } from '../download/gif.js'

const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

function decode(gif) {
  let p = 0
  const u8 = () => gif[p++]
  const u16 = () => u8() | u8() << 8
  const text = n => String.fromCharCode(...gif.slice(p, p += n))
  const blocks = () => { const all = []; for (let n; (n = u8());) all.push(...gif.slice(p, p += n)); return all }
  const out = { header: text(6), width: u16(), height: u16(), frames: [], loops: false }
  p += 3
  let delay = 0
  for (;;) {
    const type = u8()
    if (type === 0x3b) { out.end = p === gif.length; return out }
    if (type === 0x21) {
      const label = u8()
      if (label === 0xf9) { p += 2; delay = u16(); p += 2 } else { p++; out.loops = text(11) === 'NETSCAPE2.0'; blocks() }
    } else if (type === 0x2c) {
      p += 9
      const palette = gif.slice(p, p += 768)
      u8()
      const data = blocks()
      const pixels = []
      let size = 9
      let dict
      let prev = null
      let bit = 0
      const reset = () => { dict = Array.from({ length: 258 }, (_, i) => [i]); size = 9; prev = null }
      reset()
      for (;;) {
        let code = 0
        for (let i = 0; i < size; i++, bit++) code |= (data[bit >> 3] >> (bit & 7) & 1) << i
        if (code === 256) { reset(); continue }
        if (code === 257) break
        const entry = code < dict.length ? dict[code] : code === dict.length && prev ? [...prev, prev[0]] : null
        if (!entry) throw new Error(`kode LZW rusak: ${code} dari ${dict.length}`)
        for (const v of entry) pixels.push(v)
        if (prev && dict.length < 4096) dict.push([...prev, entry[0]])
        if (dict.length === 1 << size && size < 12) size++
        prev = entry
      }
      out.frames.push({ delay, pixels: pixels.map(i => [...palette.slice(i * 3, i * 3 + 3)]) })
    } else throw new Error('blok tidak dikenal')
  }
}

const image = (w, h, color) => {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([...color(x, y), 255], (y * w + x) * 4)
  return { data }
}

{
  const gif = decode(await encodeGif([image(8, 6, () => [255, 0, 0]), image(8, 6, () => [0, 0, 255])], 8, 6, 600))
  check('kepala, ukuran, berulang, dan penutup', gif.header === 'GIF89a' && gif.width === 8 && gif.height === 6 && gif.loops && gif.end)
  check('dua foto, jeda 600 ms', gif.frames.length === 2 && gif.frames.every(f => f.delay === 60 && f.pixels.length === 48))
  check('warna polos tetap tepat', gif.frames[0].pixels.every(c => c.join() === '255,0,0') && gif.frames[1].pixels.every(c => c.join() === '0,0,255'))
}

{
  // gradasi berderau: memaksa kamus LZW penuh berkali-kali
  let seed = 1
  const noise = () => (seed = seed * 16807 % 2147483647) % 24 - 12
  const w = 320
  const h = 240
  const source = image(w, h, (x, y) => [x / w * 255 + noise(), y / h * 255 + noise(), 128 + noise()])
  const [frame] = decode(await encodeGif([source], w, h, 600)).frames
  let diff = 0
  frame.pixels.forEach((c, i) => c.forEach((v, a) => { diff += Math.abs(v - source.data[i * 4 + a]) }))
  diff /= w * h * 3
  check('foto penuh warna terbaca utuh dan warnanya mirip', frame.pixels.length === w * h && diff < 14, `selisih rata-rata ${diff.toFixed(1)}`)
}

{
  const photos = [{}, {}, {}]
  check('sesi tanpa live photo dapat GIF', needsGif(photos, [], false) && needsGif(photos, [null, null, null], false))
  check('ada live photo, walau cuma satu: tanpa GIF', !needsGif(photos, [null, {}, null], false))
  check('live photo masih ditunggu: GIF ditahan', !needsGif(photos, [], true))
  check('satu foto: tanpa GIF', !needsGif([{}], [], false))
}

{
  // foto → GIF, dengan Drive, kanvas, dan pembaca gambar tiruan
  let calls = []
  let open = 0
  let most = 0
  let driveOk = true
  globalThis.fetch = async url => {
    calls.push(String(url))
    most = Math.max(most, ++open)
    await new Promise(resolve => setTimeout(resolve, 5))
    open--
    if (!driveOk) throw new TypeError('ditolak')
    return new Response(new Blob(['x'], { type: 'image/jpeg' }))
  }
  globalThis.createImageBitmap = async () => ({ width: 8, height: 6, close() {} })
  globalThis.document = { createElement: () => ({ getContext: () => ({ drawImage() {}, getImageData: (x, y, w, h) => image(w, h, () => [9, 9, 9]) }) }) }
  const photos = ['a', 'b', 'c'].map(id => ({ id }))

  const blob = await photosToGif(photos, () => true)
  check('tiga foto jadi GIF tiga gambar', decode(new Uint8Array(await blob.arrayBuffer())).frames.length === 3)
  check('foto diambil satu per satu', most === 1, `${most} sekaligus`)

  calls = []
  driveOk = false
  const failed = await photosToGif(photos, () => true).then(() => false, () => true)
  check('Drive menolak → GIF batal tanpa meminta foto ke backend', failed && calls.length === 1 && calls[0].includes('googleusercontent'), `${calls.length} permintaan`)

  calls = []
  driveOk = true
  const dropped = await photosToGif(photos, () => calls.length < 1)
  check('link berganti → berhenti mengambil foto', dropped === null && calls.length === 1, `${calls.length} permintaan`)
}

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (gif)`)
process.exit(fails.length ? 1 : 0)
