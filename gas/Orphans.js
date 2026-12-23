/**
 * Orphans.js — laporan file yatim: file di folder Sessions, Frames, dan Logos yang tidak
 * dipakai sesi, frame, atau tema mana pun (mis. sisa upload yang terputus).
 *
 * HANYA LAPORAN. Tidak ada file yang dihapus, dipindah, atau diubah.
 *
 * Cara pakai: di editor Apps Script buka "Orphans.gs" → pilih fungsi "laporanFileYatim" → ▶ Run →
 * lihat Execution log. Kalau log menulis "Belum selesai", klik Run lagi; pemeriksaan dilanjutkan.
 */

const ORPHAN_TIME_BUDGET_MS = 4 * 60 * 1000 // berhenti sebelum batas 6 menit GAS
const ORPHAN_MIN_AGE_MS = 60 * 60 * 1000    // file baru mungkin masih diunggah dan belum tercatat
const PATH_SEPARATOR = '\u0001'             // urutan induk → isi tetap benar saat nama dibandingkan

function laporanFileYatim() {
  const started = Date.now()
  const outOfTime = () => Date.now() - started > ORPHAN_TIME_BUDGET_MS
  const used = usedFileIds_()
  const resumeAfter = prop_('ORPHAN_RESUME') || ''
  const root = DriveApp.getFolderById(requireProp_('ROOT_FOLDER_ID'))
  const result = { done: true, checked: 0, orphans: [] }

  // folder yang sudah diperiksa di putaran sebelumnya dilewati beserta isinya
  const walk = (folder, path) => {
    const finished = path <= resumeAfter
    if (finished && resumeAfter !== path && resumeAfter.indexOf(path + PATH_SEPARATOR) !== 0) return true
    if (!finished) {
      if (outOfTime()) return false
      checkFiles_(folder, path, used, started, result)
      setProp_('ORPHAN_RESUME', path)
    }
    return subfolders_(folder).every(f => walk(f, path + PATH_SEPARATOR + f.getName()))
  }

  const tops = [
    ['Frames', DriveApp.getFolderById(requireProp_('FRAMES_FOLDER_ID'))],
    ['Logos', existingFolder_(root, 'Logos')],
    ['Sessions', DriveApp.getFolderById(requireProp_('SESSIONS_FOLDER_ID'))]
  ]
  result.done = tops.every(([name, folder]) => !folder || walk(folder, name))

  if (result.done) setProp_('ORPHAN_RESUME', '')
  const lanjutan = resumeAfter ? ' (lanjutan putaran sebelumnya)' : ''
  console.log(`${result.checked} file diperiksa, ${result.orphans.length} file yatim${lanjutan}. Tidak ada yang dihapus.`)
  console.log(result.done ? 'Selesai.' : 'Belum selesai: klik Run lagi untuk melanjutkan. Catat dulu daftar di atas.')
  return result
}

function checkFiles_(folder, path, used, now, result) {
  const files = folder.getFiles()
  while (files.hasNext()) {
    const file = files.next()
    if (file.isTrashed()) continue
    result.checked++
    if (used[file.getId()] || now - file.getDateCreated().getTime() < ORPHAN_MIN_AGE_MS) continue
    const orphan = {
      path: path.split(PATH_SEPARATOR).concat(file.getName()).join('/'),
      kb: Math.round(file.getSize() / 1024),
      createdAt: file.getDateCreated().toISOString(),
      url: file.getUrl()
    }
    result.orphans.push(orphan)
    console.log(`${orphan.path} | ${orphan.kb} KB | ${orphan.createdAt} | ${orphan.url}`)
  }
}

function usedFileIds_() {
  const used = {}
  const add = id => { if (id) used[id] = true }
  table_('Sessions').all().forEach(s => {
    (s.photoFileIds || []).forEach(add)
    add(s.finalFileId)
    if (s.theme) add(s.theme.logoId) // logo tema yang sudah dihapus tetap tampil di halaman unduh sesi lama
  })
  table_('Templates').all().forEach(t => add(t.frameFileId))
  allThemes_().forEach(t => add(t.logoFileId))
  return used
}

function subfolders_(folder) {
  const out = []
  const it = folder.getFolders()
  while (it.hasNext()) out.push(it.next())
  return out.sort((a, b) => (a.getName() < b.getName() ? -1 : 1))
}

// childFolder_ membuat folder yang belum ada; laporan tidak boleh mengubah apa pun
function existingFolder_(parent, name) {
  const it = parent.getFoldersByName(name)
  return it.hasNext() ? it.next() : null
}
