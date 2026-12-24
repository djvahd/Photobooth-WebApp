/**
 * Backup.js — cadangan harian spreadsheet (sesi, tema, frame, antrean cetak) dan pengaturan.
 *
 * Salinan disimpan di Photobooth/Cadangan; yang disimpan 7 terakhir, sisanya masuk sampah Drive.
 * Hanya salinan yang ID-nya dicatat di Script Property BACKUPS (dibuat fungsi ini) yang pernah dibuang.
 * Foto tidak ikut disalin.
 *
 * Pasang sekali: di editor Apps Script buka "Backup.gs" → pilih fungsi "pasangTrigger" → ▶ Run.
 * Aman dijalankan ulang. Mencoba langsung: pilih fungsi "cadanganHarian" → ▶ Run.
 *
 * Memulihkan: buka salinannya di Drive, lalu salin isi sheet yang rusak ke spreadsheet utama.
 */

const BACKUP_KEEP = 7
const BACKUP_FOLDER = 'Cadangan'
const BACKUP_PREFIX = 'Cadangan otomatis '

// fungsi yang dijalankan terjadwal → cara memasangnya
const TRIGGERS = {
  cadanganHarian: t => t.everyDays(1).atHour(3),
  cekPeringatan: t => t.everyMinutes(10)
}

function pasangTrigger() {
  const installed = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction())
  Object.keys(TRIGGERS).forEach(name => {
    if (installed.indexOf(name) !== -1) return console.log(`${name}: sudah terpasang`)
    TRIGGERS[name](ScriptApp.newTrigger(name).timeBased()).create()
    console.log(`${name}: dipasang`)
  })
}

function cadanganHarian() {
  const now = nowIso_()
  const name = BACKUP_PREFIX + dayOf_(now)
  const kept = backups_()
  const today = kept.find(b => b.name === name && backupFile_(b))
  if (today && today.settings) return console.log('Cadangan hari ini sudah ada.')
  if (today) { // tadi berhenti sebelum pengaturannya tersalin
    backupSettings_(today.id)
    today.settings = true
    setProp_('BACKUPS', JSON.stringify(kept))
    return console.log('Cadangan hari ini dilengkapi.')
  }

  SpreadsheetApp.flush()
  const folder = childFolder_(DriveApp.getFolderById(requireProp_('ROOT_FOLDER_ID')), BACKUP_FOLDER)
  const file = DriveApp.getFileById(requireProp_('SPREADSHEET_ID')).makeCopy(name, folder)
  // dicatat sebelum langkah lain, supaya salinan ini tetap dikenali kalau ada yang gagal
  const list = kept.concat({ id: file.getId(), name, at: now })
  setProp_('BACKUPS', JSON.stringify(list))
  backupSettings_(file.getId())
  list[list.length - 1].settings = true

  const old = list.slice(0, -BACKUP_KEEP)
  const failed = old.filter(b => {
    try {
      const oldFile = backupFile_(b)
      if (oldFile) oldFile.setTrashed(true)
      return false
    } catch (err) {
      console.error(`Cadangan lama ${b.name} belum terbuang:`, err && err.message)
      return true // dicoba lagi besok
    }
  })
  setProp_('BACKUPS', JSON.stringify(failed.concat(list.slice(-BACKUP_KEEP))))
  console.log(`${name} dibuat, ${old.length - failed.length} cadangan lama masuk sampah Drive.`)
}

function backups_() {
  try {
    return JSON.parse(prop_('BACKUPS') || '[]')
  } catch (err) {
    return []
  }
}

// file cadangan yang masih ada; nama dan ID dicocokkan lagi supaya file lain tidak mungkin ikut terbuang
function backupFile_(backup) {
  if (backup.id === prop_('SPREADSHEET_ID')) return null
  let file
  try {
    file = DriveApp.getFileById(backup.id)
  } catch (err) {
    return null // sudah dihapus permanen
  }
  return !file.isTrashed() && file.getName() === backup.name ? file : null
}

// Pengaturan tidak ada di spreadsheet, jadi ditulis ke sheet sendiri di salinannya.
// PIN kiosk, alamat email peringatan, dan password admin sengaja tidak ikut; pasang ulang setelah memulihkan.
function backupSettings_(spreadsheetId) {
  const settings = readSettings_()
  delete settings.kioskPin
  delete settings.alertEmail
  delete settings.galleryKey
  const rows = Object.keys(settings).map(k => [k, JSON.stringify(settings[k])]).concat([['ACTIVE_THEME', prop_('ACTIVE_THEME') || '']])
  const copy = SpreadsheetApp.openById(spreadsheetId)
  const sheet = copy.getSheetByName('Pengaturan') || copy.insertSheet('Pengaturan')
  sheet.getRange(1, 1, rows.length, 2).setNumberFormat('@').setValues(rows)
}

// waktu cadangan lengkap terakhir, atau '' kalau belum pernah
function lastBackup_() {
  return backups_().filter(b => b.settings).map(b => b.at).pop() || ''
}
