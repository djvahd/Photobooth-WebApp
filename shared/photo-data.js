// Membaca isi foto milik satu sesi (untuk dibagikan atau digambar di kanvas).
// Alamat gambar di lh3.googleusercontent.com boleh dibaca halaman lain; alamat drive.google.com tidak (dicek 2026-12-24).
// Kalau ditolak, isinya diambil lewat backend.
import { api } from './api.js'

const TIMEOUT_MS = 20000

export async function driveImageBlob(id, width) {
  const res = await fetch(`https://lh3.googleusercontent.com/d/${encodeURIComponent(id)}=w${width}`, { credentials: 'omit', signal: AbortSignal.timeout(TIMEOUT_MS) })
  const blob = await res.blob()
  if (!res.ok || !blob.type.startsWith('image/')) throw new Error('Gambar Drive tidak bisa dibaca') // mis. halaman login
  return blob
}

export function dataUrlBlob(dataUrl) {
  const comma = dataUrl.indexOf(',')
  const type = dataUrl.slice(5, dataUrl.indexOf(';'))
  return new Blob([Uint8Array.from(atob(dataUrl.slice(comma + 1)), c => c.charCodeAt(0))], { type })
}

// index: nomor foto mulai 0; tanpa index = hasil akhir
export async function photoBlob(token, file, index, width = 1080) {
  try {
    return await driveImageBlob(file.id, width)
  } catch (err) {
    return dataUrlBlob((await api('getPhoto', { token, index })).dataUrl)
  }
}
