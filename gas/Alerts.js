/**
 * Alerts.js — email peringatan ke operator saat kiosk atau printer bermasalah. Mati selama alamatnya kosong.
 *
 * Alamatnya diisi di admin (Pengaturan) dan hanya ada di Script Properties; jangan pernah ditulis ke log.
 * cekPeringatan dijalankan tiap 10 menit oleh trigger yang dipasang pasangTrigger (Backup.js).
 * Satu kejadian = satu email, paling cepat 1 jam sekali dan paling banyak 6 per 24 jam.
 *
 * Memakai MailApp, jadi butuh izin Google baru: jalankan "izinkanEmail" dari editor SEBELUM deploy.
 */

const ALERT_GAP_MS = 60 * 60 * 1000
const ALERT_DAILY_MAX = 6
const KIOSK_SILENT_MS = 10 * 60 * 1000   // kiosk memberi kabar tiap menit
const STATION_SILENT_MS = 5 * 60 * 1000  // stasiun cetak tiap 30 detik
const QUEUE_WAIT_MS = 10 * 60 * 1000
const ALERT_CHECK_TTL = 60 * 60
const EMAIL_PATTERN = /^$|^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/

// Dijalankan pemilik dari editor: Google menampilkan permintaan izin kirim email. Tidak mengirim apa pun.
function izinkanEmail() {
  console.log(`Izin email aktif. Sisa jatah hari ini: ${MailApp.getRemainingDailyQuota()} email.`)
}

function cekPeringatan() {
  CacheService.getScriptCache().put('alert_check', nowIso_(), ALERT_CHECK_TTL)
  const settings = readSettings_()
  if (!settings.alertEmail) return

  const problems = findProblems_(settings)
  const state = alertState_()
  const seen = state.seen.filter(key => problems.some(p => p.key === key)) // yang sudah beres dilupakan
  const fresh = problems.filter(p => seen.indexOf(p.key) === -1)
  if (fresh.length && canSendAlert_(state)) {
    const lines = fresh.map(p => '- ' + p.text).filter((text, i, all) => all.indexOf(text) === i)
    const sent = sendAlert_(state.sent, settings.alertEmail, `Photobooth: ${lines.length > 1 ? lines.length + ' masalah' : 'ada masalah'}`,
      `${lines.join('\n')}\n\nBuka halaman admin untuk menanganinya. Kalau acaranya memang sudah selesai, abaikan email ini.`)
    if (sent) fresh.forEach(p => seen.push(p.key))
  }
  // yang tertahan batas pengiriman tidak ditandai: dikirim nanti kalau masalahnya masih ada
  setProp_('ALERTS', JSON.stringify(Object.assign(state, { seen })))
}

// [{ key, text }]; key sama = kejadian yang sama
function findProblems_(settings) {
  const age = iso => Date.now() - new Date(iso).getTime()
  const problems = listDevices_()
    .filter(d => !d.revoked && d.heartbeat && age(d.heartbeat.at) > KIOSK_SILENT_MS)
    .map(d => ({ key: `kiosk-${d.id}-${d.heartbeat.at}`, text: `Kiosk "${d.name}" tidak terhubung sejak sekitar ${Math.round(age(d.heartbeat.at) / 60000)} menit lalu.` }))
  if (!settings.printerEnabled) return problems

  const jobs = table_('PrintJobs').columns('id', 'updatedAt')
  const failed = jobs.filter(j => j.status === 'failed' && age(j.updatedAt) < 24 * 3600 * 1000)
  failed.forEach(j => problems.push({ key: 'gagal-' + j.id, text: `${failed.length} cetakan gagal. Cek printer, lalu tekan Cetak ulang di Antrean print.` }))

  const waiting = jobs.filter(j => j.status === 'queued' && age(j.createdAt) > QUEUE_WAIT_MS)
  const station = JSON.parse(CacheService.getScriptCache().get('hb_admin') || 'null')
  const stationOnline = !!station && !!(station.info || {}).printStation && age(station.at) < STATION_SILENT_MS
  if (waiting.length && !stationOnline) {
    problems.push({ key: 'antre-' + waiting[0].id, text: `${waiting.length} foto menunggu dicetak, tapi laptop printer tidak terhubung.` })
  }
  return problems
}

function alertState_() {
  let saved = {}
  try {
    saved = JSON.parse(prop_('ALERTS') || '{}')
  } catch (err) {
    // catatan rusak: mulai dari kosong
  }
  const dayAgo = new Date(Date.now() - 24 * 3600 * 1000).toISOString()
  const recent = list => (list || []).filter(at => at > dayAgo)
  return { sent: recent(saved.sent), tests: recent(saved.tests), seen: saved.seen || [] }
}

function canSendAlert_(state) {
  const last = state.sent[state.sent.length - 1]
  return state.sent.length + state.tests.length < ALERT_DAILY_MAX && (!last || Date.now() - new Date(last).getTime() >= ALERT_GAP_MS)
}

// percobaan yang gagal tetap dihitung, supaya kesalahan yang menetap tidak dicoba terus-menerus
function sendAlert_(log, to, subject, body) {
  log.push(nowIso_())
  try {
    MailApp.sendEmail(to, subject, body)
    return true
  } catch (err) {
    console.error('Email peringatan gagal dikirim. Periksa alamat di Pengaturan, izin (izinkanEmail), dan jatah email hari ini.') // pesan aslinya bisa memuat alamat
    return false
  }
}

// tombol "Kirim email percobaan" di admin
function testAlert_() {
  const { alertEmail } = readSettings_()
  if (!alertEmail) throw new AppError('invalid_input', 'Isi dan simpan alamat emailnya dulu')
  const state = alertState_()
  if (state.sent.length + state.tests.length >= ALERT_DAILY_MAX) throw new AppError('rate_limited', 'Batas email hari ini sudah tercapai, coba lagi besok')
  const ok = sendAlert_(state.tests, alertEmail, 'Photobooth: email percobaan', 'Email peringatan photobooth sudah bisa diterima di alamat ini.')
  setProp_('ALERTS', JSON.stringify(state))
  if (!ok) throw new AppError('email_failed', 'Email tidak terkirim. Periksa alamatnya, lalu pastikan "izinkanEmail" sudah dijalankan di Apps Script.')
  return { sent: true }
}
