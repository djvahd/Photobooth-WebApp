// Penulis ZIP tanpa dependensi, dipakai kiosk (salinan antrean) dan admin (semua foto satu acara).
const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

function crc32(bytes) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i++) crc = CRC_TABLE[(crc ^ bytes[i]) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function record(size, fields) {
  const view = new DataView(new ArrayBuffer(size))
  for (const [at, value, short] of fields) short ? view.setUint16(at, value, true) : view.setUint32(at, value, true)
  return view.buffer
}

// ZIP tanpa kompresi (foto JPEG sudah terkompresi)
export class Zip {
  parts = []
  directory = []
  offset = 0

  add(name, bytes) {
    const label = new TextEncoder().encode(name)
    const crc = crc32(bytes)
    const DATE = 0x21 // 1 Januari 1980: tanggal sesi sudah ada di nama foldernya
    this.parts.push(
      record(30, [[0, 0x04034b50], [4, 20, 1], [6, 0x800, 1], [12, DATE, 1], [14, crc], [18, bytes.length], [22, bytes.length], [26, label.length, 1]]),
      label,
      new Blob([bytes])) // Blob boleh dipindahkan browser ke disk, supaya antrean besar tidak memenuhi memori
    this.directory.push(
      record(46, [[0, 0x02014b50], [4, 20, 1], [6, 20, 1], [8, 0x800, 1], [14, DATE, 1], [16, crc], [20, bytes.length], [24, bytes.length], [28, label.length, 1], [42, this.offset]]),
      label)
    this.offset += 30 + label.length + bytes.length
  }

  finish() {
    const directory = new Blob(this.directory)
    const count = this.directory.length / 2
    const end = record(22, [[0, 0x06054b50], [8, count, 1], [10, count, 1], [12, directory.size], [16, this.offset]])
    return new Blob([...this.parts, directory, end], { type: 'application/zip' })
  }
}
