/**
 * Sessions.js — sesi foto: dibuat kiosk, file di-upload satu per satu,
 * dilihat tamu lewat halaman download, dikelola admin.
 *
 * Alur kiosk (tahan internet putus — boleh diulang kapan saja):
 *   1. createSession  { sessionId, downloadToken, templateId, photoCount, createdAt, theme }
 *      sessionId & downloadToken dibuat di KIOSK, supaya QR bisa langsung tampil
 *      walaupun upload belum selesai / sedang offline.
 *   2. uploadFile     { sessionId, downloadToken, kind: "photo", index: 0..n-1, data }  (per foto)
 *      uploadFile     { sessionId, downloadToken, kind: "final", data }
 *      autoPrint: false di uploadFile = jangan dicetak otomatis
 *   Status sesi otomatis jadi "complete" setelah semua foto + final masuk.
 *
 * Struktur Drive: Photobooth/Sessions/<yyyy-MM-dd>/<sessionId>/photo-1.jpg … final.png
 * Setiap file di-share "Anyone with the link (Viewer)" supaya bisa tampil di
 * halaman download; foldernya sendiri tidak di-share.
 */

const SESSION_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/
const DOWNLOAD_TOKEN_PATTERN = /^[A-Za-z0-9_-]{22,64}$/
const DOWNLOAD_CACHE_TTL = 6 * 60 * 60 // detik (maks CacheService = 21600)

/* =========================
   KIOSK
========================= */

function createSession_(body, ctx) {
  const id = str_(body.sessionId, 'sessionId', { pattern: SESSION_ID_PATTERN })
  const downloadToken = str_(body.downloadToken, 'downloadToken', { pattern: DOWNLOAD_TOKEN_PATTERN })
  const templateId = str_(body.templateId, 'templateId', { optional: true, max: 64, pattern: /^[A-Za-z0-9-]*$/ })
  const photoCount = int_(body.photoCount, 'photoCount', { min: 1, max: MAX_PHOTOS_PER_SESSION })
  const createdAt = clientDate_(body.createdAt)

  return withLock_(() => {
    const sessions = table_('Sessions')

    const existing = sessions.findBy('id', id)
    if (existing) {
      // kiosk boleh mengirim ulang (mis. setelah koneksi putus) → tidak dibuat dua kali
      if (!ownsSession_(existing, ctx, downloadToken)) throw new AppError('conflict', 'ID sesi sudah dipakai perangkat lain')
      return sessionSummary_(existing)
    }
    if (sessions.findBy('downloadToken', downloadToken)) {
      throw new AppError('conflict', 'Token download sudah dipakai')
    }

    const folder = sessionFolder_(id, createdAt)
    const row = sessions.insert({
      id,
      createdAt,
      updatedAt: nowIso_(),
      status: SESSION_STATUS.UPLOADING,
      templateId,
      deviceId: ctx.deviceId,
      downloadToken,
      folderId: folder.getId(),
      photoCount,
      photoFileIds: new Array(photoCount).fill(''),
      finalFileId: '',
      legacyFolderId: '',
      theme: sessionTheme_(body.theme)
    })
    return sessionSummary_(row)
  })
}

// Kiosk yang di-pairing ulang mendapat deviceId baru, tapi masih menyimpan sesi lamanya.
// Token download dibuat acak oleh kiosk pembuat sesi, jadi dipakai sebagai bukti kepemilikan.
function ownsSession_(row, ctx, downloadToken) {
  return row.deviceId === ctx.deviceId || (!!row.downloadToken && row.downloadToken === downloadToken)
}

// Sesi yang dihapus admin dijawab "lengkap" tanpa menyimpan apa pun, supaya kiosk (versi mana pun)
// membuang salinannya dan tidak mengirimnya lagi.
const DELETED_UPLOAD = { status: 'complete', alreadyUploaded: true }

function uploadFile_(body, ctx) {
  const id = str_(body.sessionId, 'sessionId', { pattern: SESSION_ID_PATTERN })
  const kind = str_(body.kind, 'kind', { pattern: /^(photo|final)$/ })

  const row = table_('Sessions').findBy('id', id)
  if (!row) throw new AppError('not_found', 'Sesi belum dibuat (panggil createSession dulu)')
  if (!ownsSession_(row, ctx, body.downloadToken)) throw new AppError('forbidden', 'Sesi ini milik perangkat lain')
  if (isDeleted_(row.status)) return DELETED_UPLOAD

  let index = null
  if (kind === 'photo') {
    index = int_(body.index, 'index', { min: 0, max: row.photoCount - 1 })
    if ((row.photoFileIds || [])[index]) return { status: row.status, alreadyUploaded: true }
  } else if (row.finalFileId) {
    return { status: row.status, alreadyUploaded: true }
  }

  const allowed = kind === 'final' ? ['image/png', 'image/jpeg'] : ['image/jpeg']
  const decoded = decodeBase64_(body.data, allowed, MAX_UPLOAD_BYTES)
  const mimeType = decoded.mimeType || 'image/jpeg'
  const ext = mimeType === 'image/png' ? 'png' : 'jpg'
  const name = kind === 'final' ? `final.${ext}` : `photo-${index + 1}.${ext}`

  // buat file di luar lock (lambat), lalu catat di Sheets di dalam lock
  const file = DriveApp.getFolderById(row.folderId).createFile(Utilities.newBlob(decoded.bytes, mimeType, name))
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW)

  const save = () => withLock_(() => {
    const sessions = table_('Sessions')
    const fresh = sessions.findBy('id', id)
    if (isDeleted_(fresh.status)) { // dihapus admin selagi file ini dikirim
      file.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW)
      file.setTrashed(true)
      return fresh
    }
    const ids = (fresh.photoFileIds || new Array(fresh.photoCount).fill('')).slice()
    let finalFileId = fresh.finalFileId

    // request kembar yang lolos bersamaan → simpan satu, buang duplikatnya
    const duplicate = kind === 'photo' ? !!ids[index] : !!finalFileId
    if (duplicate) {
      file.setTrashed(true)
      return fresh
    }

    if (kind === 'photo') ids[index] = file.getId()
    else finalFileId = file.getId()

    const complete = !!finalFileId && ids.slice(0, fresh.photoCount).every(Boolean)
    // sebelum status disimpan: kalau gagal di sini, upload ulang masih akan membuat job cetaknya
    // autoPrint: false = tamu tidak menekan Simpan (waktu review habis); operator masih bisa mencetaknya
    if (complete && body.autoPrint !== false) autoPrintIfEnabled_(fresh)

    return sessions.update(fresh, {
      photoFileIds: ids,
      finalFileId,
      status: complete ? SESSION_STATUS.COMPLETE : SESSION_STATUS.UPLOADING,
      updatedAt: nowIso_()
    })
  })

  let saved
  try {
    saved = save()
  } catch (err) {
    // lock tidak didapat = file pasti belum tercatat; kiosk akan mengirim ulang
    if (err.code === 'busy') file.setTrashed(true)
    throw err
  }
  if (isDeleted_(saved.status)) return DELETED_UPLOAD
  return { status: saved.status, alreadyUploaded: false }
}

/* =========================
   TAMU (halaman download)
========================= */

function getDownload_(body) {
  const token = str_(body.token, 'token', { pattern: DOWNLOAD_TOKEN_PATTERN })

  // sesi yang sudah lengkap tidak berubah lagi → jawaban boleh di-cache
  const cache = CacheService.getScriptCache()
  // tanda hapus dilihat lebih dulu: jawaban lama bisa masuk cache tepat saat sesinya dihapus
  if (cache.get('del_' + token)) throw deletedError_()
  const cached = cache.get('dl_' + token)
  if (cached) return JSON.parse(cached)

  const row = table_('Sessions').findBy('downloadToken', token)
  if (row && isDeleted_(row.status)) throw deletedError_()

  // belum sampai server (kiosk masih offline/meng-upload)
  if (!row) return { status: 'processing', received: 0, expected: null }

  const photos = (row.photoFileIds || []).filter(Boolean).map(fileUrls_)
  const theme = row.theme && Object.assign({ logo: fileUrls_(row.theme.logoId) }, row.theme)

  if (row.status !== SESSION_STATUS.COMPLETE) {
    return {
      status: 'processing',
      received: photos.length + (row.finalFileId ? 1 : 0),
      expected: row.photoCount + 1,
      theme
    }
  }

  const result = {
    status: 'complete',
    createdAt: row.createdAt,
    final: fileUrls_(row.finalFileId),
    photos,
    theme
  }
  cache.put('dl_' + token, JSON.stringify(result), DOWNLOAD_CACHE_TTL)
  return result
}

/* =========================
   ADMIN
========================= */

function listSessions_(body) {
  const limit = int_(body.limit, 'limit', { min: 1, max: 200, def: 50 })
  const offset = int_(body.offset, 'offset', { min: 0, def: 0 })
  const query = typeof body.query === 'string' ? body.query.trim().toLowerCase() : ''

  const status = str_(body.status, 'status', { optional: true, max: 20 })

  // pilih halamannya dari beberapa kolom pertama, baru baca baris lengkapnya
  const sessions = table_('Sessions')
  let rows = sessions.columns('id', 'status').filter(r => r.status !== SESSION_STATUS.DELETED)
  if (status) rows = rows.filter(r => r.status === status)
  if (query) rows = rows.filter(r => r.id.toLowerCase().indexOf(query) !== -1)
  rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))

  const page = rows.slice(offset, offset + limit)
  const byRow = {}
  sessions.rows(page.map(r => r._row)).forEach(r => { byRow[r._row] = r })
  const jobsBySession = groupBy_(table_('PrintJobs').findAll('sessionId', page.map(r => r.id)), 'sessionId')

  return {
    total: rows.length,
    items: page.map(r => sessionSummary_(byRow[r._row], jobsBySession[r.id]))
  }
}

function getSession_(body) {
  const id = str_(body.sessionId, 'sessionId', { max: 64 })
  const row = table_('Sessions').findBy('id', id)
  if (!row || row.status === SESSION_STATUS.DELETED) throw new AppError('not_found', 'Sesi tidak ditemukan')
  const jobs = table_('PrintJobs').findAll('sessionId', [id])
  return Object.assign(sessionSummary_(row, jobs), {
    photos: (row.photoFileIds || []).filter(Boolean).map(fileUrls_),
    printJobs: jobs.map(clean_)
  })
}

// Menghapus satu sesi atas permintaan tamu. Barisnya tetap ada sebagai penanda, supaya kiosk tidak
// membuat sesi itu lagi. File masuk sampah Drive dan bisa dipulihkan dari sana selama 30 hari.
// Aman diulang: selama Drive belum beres statusnya "deleting" dan sesinya tetap ada di daftar admin,
// supaya penghapusannya bisa diselesaikan kapan saja.
function deleteSession_(body) {
  const id = str_(body.sessionId, 'sessionId', { max: 64 })

  const row = withLock_(() => {
    const sessions = table_('Sessions')
    const found = sessions.findBy('id', id)
    if (!found) throw new AppError('not_found', 'Sesi tidak ditemukan')
    cancelSessionJobs_(id)
    if (found.status === SESSION_STATUS.DELETED) return found
    return sessions.update(found, { status: SESSION_STATUS.DELETING, updatedAt: nowIso_() })
  })

  const cache = CacheService.getScriptCache()
  cache.put('del_' + row.downloadToken, '1', DOWNLOAD_CACHE_TTL)
  cache.remove('dl_' + row.downloadToken)

  try {
    const folder = DriveApp.getFolderById(row.folderId)
    // file di sampah masih bisa dibuka lewat link-nya, jadi izin publiknya dicabut dulu
    listFiles_(folder).forEach(f => f.setSharing(DriveApp.Access.PRIVATE, DriveApp.Permission.VIEW))
    folder.setTrashed(true)
  } catch (err) {
    console.error(`File sesi ${id} gagal dibuang:`, err && err.stack ? err.stack : err)
    throw new AppError('drive_failed', 'Link tamu sudah dimatikan, tapi file di Drive belum semuanya dibuang. Tekan Hapus sekali lagi.')
  }
  withLock_(() => table_('Sessions').update(table_('Sessions').findBy('id', id), { status: SESSION_STATUS.DELETED }))
  return { id, deleted: true }
}

// Folder Drive berisi semua foto satu tanggal, untuk diunduh sekaligus dari Drive.
// Hanya alamatnya: folder tetap privat, jadi hanya terbuka untuk akun Google yang punya akses.
function getDayFolder_(body) {
  const date = str_(body.date, 'Tanggal', { pattern: /^\d{4}-\d{2}-\d{2}$/ })
  const folder = existingFolder_(DriveApp.getFolderById(requireProp_('SESSIONS_FOLDER_ID')), date)
  const sessions = table_('Sessions').columns('id', 'status').filter(s => !isDeleted_(s.status) && dayOf_(s.createdAt) === date)
  return {
    date,
    url: folder ? folder.getUrl() : null,
    total: sessions.length,
    uploading: sessions.filter(s => s.status === SESSION_STATUS.UPLOADING).length
  }
}

/* =========================
   HELPER
========================= */

const isDeleted_ = status => status === SESSION_STATUS.DELETING || status === SESSION_STATUS.DELETED

// sesi yang masih ada; yang sudah dihapus diperlakukan seperti tidak ada
function requireSession_(id) {
  const row = table_('Sessions').findBy('id', id)
  if (!row || isDeleted_(row.status)) throw new AppError('not_found', 'Sesi tidak ditemukan')
  return row
}

function deletedError_() {
  return new AppError('deleted', 'Foto ini sudah dihapus')
}

function sessionSummary_(row, jobs) {
  const photoIds = (row.photoFileIds || []).filter(Boolean)
  const list = jobs || []
  const missingPhotos = [] // nomor foto yang belum masuk, mulai dari 1
  for (let i = 0; i < row.photoCount; i++) if (!(row.photoFileIds || [])[i]) missingPhotos.push(i + 1)
  return {
    id: row.id,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt, // selama masih mengupload: saat berkas terakhir masuk
    status: row.status,
    templateId: row.templateId,
    deviceId: row.deviceId,
    photoCount: row.photoCount,
    uploadedPhotos: photoIds.length,
    missingPhotos,
    downloadToken: row.downloadToken,
    final: fileUrls_(row.finalFileId),
    thumb: fileUrls_(row.finalFileId || photoIds[0]),
    previews: photoIds.map(id => fileUrls_(id).small), // untuk thumbnail bergantian (slideshow) di admin
    legacy: !!row.legacyFolderId,
    prints: {
      queued: list.filter(j => j.status === 'queued' || j.status === 'printing').length,
      done: list.filter(j => j.status === 'done').length,
      failed: list.filter(j => j.status === 'failed').length
    }
  }
}

// waktu dari kiosk dipakai kalau masuk akal (±7 hari), selain itu waktu server
function clientDate_(value) {
  const d = new Date(value)
  if (value && !isNaN(d.getTime()) && Math.abs(Date.now() - d.getTime()) < 7 * 24 * 3600 * 1000) {
    return d.toISOString()
  }
  return nowIso_()
}

function childFolder_(parent, name) {
  const it = parent.getFoldersByName(name)
  return it.hasNext() ? it.next() : parent.createFolder(name)
}

function dayOf_(iso) {
  return Utilities.formatDate(new Date(iso), Session.getScriptTimeZone(), 'yyyy-MM-dd')
}

function sessionFolder_(sessionId, createdAt) {
  const root = DriveApp.getFolderById(requireProp_('SESSIONS_FOLDER_ID'))
  return childFolder_(childFolder_(root, dayOf_(createdAt)), sessionId)
}

function groupBy_(rows, key) {
  const out = {}
  rows.forEach(r => {
    if (!out[r[key]]) out[r[key]] = []
    out[r[key]].push(r)
  })
  return out
}
