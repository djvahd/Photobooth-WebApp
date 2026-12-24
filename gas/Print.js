/**
 * Print.js — antrian print & pengaturan.
 *
 * Printer tersambung ke laptop admin. Halaman admin mengambil job "queued",
 * mencetaknya, lalu melaporkan hasilnya (done / failed) lewat updatePrintJob.
 * Kalau printer belum tersambung, job tetap mengantre dan bisa dicetak nanti.
 *
 * Status job: queued → printing → done | failed | cancelled
 * (failed/cancelled bisa dikembalikan ke queued untuk cetak ulang)
 */

function enqueuePrint_(body) {
  const sessionId = str_(body.sessionId, 'sessionId', { max: 64 })
  const copies = int_(body.copies, 'Jumlah cetak', { min: 1, max: 10, def: 1 })

  return withLock_(() => {
    const session = requireSession_(sessionId) // di dalam lock: sesinya bisa sedang dihapus
    if (session.status !== SESSION_STATUS.COMPLETE || !session.finalFileId) {
      throw new AppError('not_ready', 'Foto final sesi ini belum selesai di-upload')
    }
    requirePrinter_()
    return createPrintJob_(sessionId, copies)
  })
}

// saklar "Pakai printer" mati → tidak ada job baru dan tidak ada yang mulai dicetak
function requirePrinter_() {
  if (!readSettings_().printerEnabled) throw new AppError('printer_off', 'Pencetakan sedang dimatikan di Pengaturan')
}

// panggil di dalam withLock_
function createPrintJob_(sessionId, copies) {
  const now = nowIso_()
  const job = {
    id: 'job-' + randomHex_().slice(0, 10),
    sessionId,
    copies,
    status: 'queued',
    error: '',
    createdAt: now,
    updatedAt: now
  }
  table_('PrintJobs').insert(job)
  return job
}

// dipanggil di dalam lock saat file terakhir sesi masuk; aman diulang
function autoPrintIfEnabled_(session) {
  const settings = readSettings_()
  if (!settings.printerEnabled || !settings.autoPrint || table_('PrintJobs').findBy('sessionId', session.id)) return
  createPrintJob_(session.id, settings.autoPrintCopies)
}

function listPrintJobs_(body) {
  const limit = int_(body.limit, 'limit', { min: 1, max: 500, def: 100 })

  let statuses = null
  if (body.status) {
    statuses = [].concat(body.status)
    statuses.forEach(s => {
      if (PRINT_STATUS.indexOf(s) === -1) throw new AppError('invalid_input', `Status "${s}" tidak dikenal`)
    })
  }

  // job dibaca SEBELUM sesi: job dibuat bersamaan dengan foto final, jadi urutan
  // sebaliknya bisa menampilkan job baru tanpa fotonya
  // stasiun cetak memanggil ini tiap 5 detik: pilih job dari kolom status dan waktu dulu,
  // baru baca baris job dan sesi yang benar-benar dikirim
  const wanted = j => !statuses || statuses.indexOf(j.status) !== -1
  const table = table_('PrintJobs')
  let jobs = table.columns('status', 'createdAt').filter(wanted)
  // antrian: yang paling lama dicetak duluan
  jobs.sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1))
  // riwayat: ambil yang terbaru, urutan tetap lama → baru
  if (body.newest) jobs = jobs.slice(-limit)

  const order = jobs.slice(0, limit).map(j => j._row)
  const byRow = {}
  // statusnya bisa berubah di antara dua pembacaan
  table.rows(order).filter(wanted).forEach(j => { byRow[j._row] = j })
  jobs = order.map(row => byRow[row]).filter(Boolean)

  const finalBySession = {}
  table_('Sessions').findAll('id', jobs.map(j => j.sessionId)).forEach(s => {
    if (!isDeleted_(s.status)) finalBySession[s.id] = s.finalFileId
  })

  return jobs.map(j => Object.assign(clean_(j), {
    final: fileUrls_(finalBySession[j.sessionId]),
    ageMs: Date.now() - new Date(j.updatedAt).getTime() // dihitung di sini: jam laptop bisa meleset
  }))
}

// panggil di dalam withLock_: sesi dihapus → yang belum tercetak tidak jadi dicetak
function cancelSessionJobs_(sessionId) {
  const jobs = table_('PrintJobs')
  jobs.findAll('sessionId', [sessionId])
    .filter(j => j.status !== 'done' && j.status !== 'cancelled')
    .forEach(j => jobs.update(j, { status: 'cancelled', error: '', updatedAt: nowIso_() }))
}

function updatePrintJob_(body) {
  const jobId = str_(body.jobId, 'jobId', { max: 40 })
  const status = str_(body.status, 'status')
  if (PRINT_STATUS.indexOf(status) === -1) throw new AppError('invalid_input', `Status "${status}" tidak dikenal`)
  const error = str_(body.error, 'error', { optional: true, max: 300 })
  // status yang diharapkan pemanggil, supaya dua stasiun cetak tidak mengambil job yang sama
  const expect = str_(body.expect, 'expect', { optional: true, max: 20 })

  return withLock_(() => {
    if (status === 'queued' || status === 'printing') requirePrinter_()
    const jobs = table_('PrintJobs')
    const row = jobs.findBy('id', jobId)
    if (!row) throw new AppError('not_found', 'Job print tidak ditemukan')
    if (expect && row.status !== expect) throw new AppError('conflict', 'Status job sudah berubah')
    if (status === 'queued' || status === 'printing') requireSession_(row.sessionId)

    return clean_(jobs.update(row, {
      status,
      error: status === 'failed' ? error : '',
      updatedAt: nowIso_()
    }))
  })
}

/* =========================
   PENGATURAN
========================= */

function readSettings_() {
  let saved = {}
  try {
    saved = JSON.parse(prop_('SETTINGS') || '{}')
  } catch (err) {
    saved = {}
  }
  return Object.assign({}, DEFAULT_SETTINGS, saved)
}

function getSettings_() {
  // kosong = pemeriksa peringatan belum pernah jalan dalam 1 jam terakhir (trigger belum dipasang)
  const alertCheckedAt = CacheService.getScriptCache().get('alert_check') || ''
  return publicSettings_(Object.assign({ alertCheckedAt }, readSettings_()))
}

// admin hanya perlu tahu apakah PIN kiosk sudah diatur, bukan isinya
function publicSettings_(settings) {
  const out = Object.assign({ kioskPinSet: !!settings.kioskPin }, settings)
  delete out.kioskPin
  return out
}

// PIN sudah diacak di browser admin (shared/pin.js); PIN aslinya tidak pernah sampai ke server. null = hapus PIN
function kioskPin_(input) {
  if (!input) return null
  return {
    salt: str_(input.salt, 'PIN', { pattern: /^[0-9a-f]{32}$/ }),
    hash: str_(input.hash, 'PIN', { pattern: /^[0-9a-f]{64}$/ })
  }
}

function saveSettings_(body) {
  const input = body.settings || {}
  return withLock_(() => {
    // field yang tidak dikirim (admin versi lama) tetap memakai nilai tersimpan
    const old = readSettings_()
    const settings = Object.assign({
      printerEnabled: input.printerEnabled === undefined ? old.printerEnabled : !!input.printerEnabled,
      autoPrint: input.autoPrint === undefined ? old.autoPrint : !!input.autoPrint,
      autoPrintCopies: int_(input.autoPrintCopies, 'Jumlah cetak otomatis', { min: 1, max: 10, def: old.autoPrintCopies }),
      kioskPin: input.kioskPin === undefined ? old.kioskPin : kioskPin_(input.kioskPin),
      livePhoto: input.livePhoto === undefined ? old.livePhoto : !!input.livePhoto,
      english: input.english === undefined ? old.english : !!input.english,
      alertEmail: input.alertEmail === undefined ? old.alertEmail : str_(input.alertEmail, 'Alamat email', { optional: true, max: 120, pattern: EMAIL_PATTERN })
    }, retention_(input, old), gallerySettings_(input, old))
    setProp_('SETTINGS', JSON.stringify(settings))
    if (settings.galleryKey !== old.galleryKey) CacheService.getScriptCache().remove('gallery')

    let cancelledJobs = 0
    if (settings.printerEnabled !== old.printerEnabled) cancelledJobs = clearPrintQueue_()
    return publicSettings_(Object.assign({ cancelledJobs }, settings))
  })
}

// Saklar printer berpindah: kosongkan antrean, supaya tidak ada yang tercetak mendadak nanti.
// Yang sedang dicetak dibiarkan selesai; kalau saat dinyalakan lagi masih tertinggal, stasiunnya terputus.
function clearPrintQueue_() {
  const jobs = table_('PrintJobs')
  const updatedAt = nowIso_()
  const enabled = readSettings_().printerEnabled
  let cancelled = 0
  jobs.all().forEach(job => {
    if (job.status === 'queued') {
      jobs.update(job, { status: 'cancelled', updatedAt })
      cancelled++
    } else if (enabled && job.status === 'printing') {
      jobs.update(job, { status: 'failed', error: 'Printer dimatikan saat foto ini dicetak. Cek dulu apakah sudah tercetak.', updatedAt })
    }
  })
  return cancelled
}

// yang perlu diketahui kiosk; getSettings tetap khusus admin
function kioskConfig_() {
  const settings = readSettings_()
  return { autoPrint: settings.printerEnabled && settings.autoPrint, theme: activeTheme_(), pin: settings.kioskPin, livePhoto: settings.livePhoto, retentionDays: settings.retentionDays, gallery: settings.gallery, english: settings.english }
}
