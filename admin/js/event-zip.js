// event-zip.js — mengunduh semua foto satu acara menjadi beberapa file ZIP, langsung dari browser operator.
import { adminApi } from './auth.js'
import { api } from '../../shared/api.js'
import { Zip } from '../../shared/zip.js'
import { dataUrlBlob } from '../../shared/photo-data.js'

const PAGE = 200                      // batas server
const PARALLEL = 3                    // kiosk dan tamu memakai backend yang sama, jangan dihabiskan
const PART_BYTES = 300 * 1024 * 1024  // satu ZIP; lebih besar dari ini laptop kecil mulai kehabisan memori
const RETRY_MS = [2000, 6000]
const GIVE_UP_AFTER = 6               // gagal beruntun sebanyak ini = server atau internet putus

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

export async function eventSessions(event) {
  const found = new Map()
  for (let offset = 0; ; offset += PAGE) {
    const { items, total } = await adminApi('listSessions', { event, limit: PAGE, offset })
    items.forEach(s => found.set(s.id, s)) // sesi baru menggeser urutan, jadi bisa muncul dua kali
    if (!items.length || offset + items.length >= total) return [...found.values()]
  }
}

// yang belum sampai ke server dilewati; hasil akhir dan tiap foto jadi satu berkas masing-masing
export function filesOf(sessions) {
  return sessions.flatMap(s => {
    const folder = `${new Date(s.createdAt).toLocaleString('sv-SE').slice(0, 16).replace(':', '.')} ${s.id}` // 2026-12-24 19.05 id
    const missing = new Set(s.missingPhotos)
    const photos = Array.from({ length: s.photoCount }, (_, index) => ({ token: s.downloadToken, index, path: `${folder}/foto-${index + 1}` }))
      .filter(f => !missing.has(f.index + 1))
    return s.final ? [...photos, { token: s.downloadToken, path: `${folder}/hasil` }] : photos
  })
}

// → isi berkas, atau null kalau sesinya sudah dihapus
async function fetchFile({ token, index }, retryMs, alive) {
  for (let attempt = 0; ; attempt++) {
    try {
      return dataUrlBlob((await api('getPhoto', { token, index })).dataUrl)
    } catch (err) {
      if (err.code === 'deleted' || err.code === 'not_found') return null
      if (attempt >= retryMs.length || !alive()) throw err
      await sleep(retryMs[attempt])
    }
  }
}

/**
 * onProgress(selesai, jumlah), onPart(blob, nomor) dipanggil setiap satu ZIP penuh.
 * → berkas yang gagal, untuk dicoba lagi dengan memanggil fungsi ini sekali lagi. Yang belum sempat dicoba di depan,
 *   supaya beberapa berkas yang rusak di Drive tidak terus menghalangi sisanya
 */
export async function zipFiles(files, { onProgress = () => {}, onPart, alive = () => true, firstPart = 1, partBytes = PART_BYTES, retryMs = RETRY_MS }) {
  const failed = []
  const untried = []
  let next = 0
  let done = 0
  let part = firstPart
  let failuresInRow = 0
  let zip = new Zip()
  const flush = () => {
    if (!zip.offset) return
    onPart(zip.finish(), part++)
    zip = new Zip()
  }

  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < files.length && alive()) {
      const file = files[next++]
      if (failuresInRow >= GIVE_UP_AFTER) { untried.push(file); continue }
      try {
        const blob = await fetchFile(file, retryMs, alive)
        failuresInRow = 0
        if (blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer())
          if (zip.offset && zip.offset + bytes.length > partBytes) flush()
          zip.add(`${file.path}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, bytes)
        }
      } catch (err) {
        failuresInRow++
        failed.push(file)
      }
      onProgress(++done, files.length)
    }
  }))
  if (alive()) flush()
  return [...untried, ...failed]
}
