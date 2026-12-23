/**
 * Status.js — heartbeat perangkat & ringkasan status untuk admin.
 *
 * Kiosk dan halaman admin mengirim heartbeat berkala. Disimpan di cache
 * (bukan Sheets) karena sering berubah dan tidak perlu disimpan permanen.
 * Balasan heartbeat kiosk membawa "config" (status cetak, tema, permintaan coba lagi upload), jadi tidak perlu request terpisah.
 * "info" bebas diisi klien, mis. { printer: "ready" } atau { pendingUploads: 2 }.
 */

function heartbeat_(body, ctx) {
  const key = ctx.role === 'admin' ? 'hb_admin' : 'hb_' + ctx.deviceId

  let info = body.info && typeof body.info === 'object' ? body.info : {}
  if (JSON.stringify(info).length > 2000) info = { truncated: true }

  const beat = { at: nowIso_(), info }
  CacheService.getScriptCache().put(key, JSON.stringify(beat), HEARTBEAT_TTL)
  if (ctx.role === 'admin') return beat
  const retryUploads = CacheService.getScriptCache().get('retry_' + ctx.deviceId) || ''
  return Object.assign({ config: Object.assign({ retryUploads }, kioskConfig_()) }, beat)
}

// Admin meminta satu kiosk mencoba lagi upload yang gagal. Permintaannya dititipkan di balasan heartbeat;
// kiosk mengingat yang terakhir dikerjakan, jadi satu permintaan tidak dikerjakan berulang.
function retryUploads_(body) {
  const deviceId = str_(body.deviceId, 'deviceId', { max: 40 })
  const device = table_('Devices').findBy('id', deviceId)
  if (!device || device.revoked) throw new AppError('not_found', 'Perangkat tidak ditemukan')

  const requestedAt = nowIso_()
  CacheService.getScriptCache().put('retry_' + deviceId, requestedAt, HEARTBEAT_TTL)
  return { id: deviceId, requestedAt }
}

function getStatus_() {
  const cache = CacheService.getScriptCache()
  const jobs = table_('PrintJobs').all()
  const sessions = table_('Sessions').all()
  const theme = activeTheme_()

  return {
    serverTime: nowIso_(),
    printerEnabled: readSettings_().printerEnabled,
    theme,
    themeFramesMissing: themeFramesMissing_(theme),
    admin: JSON.parse(cache.get('hb_admin') || 'null'),
    devices: listDevices_().filter(d => !d.revoked),
    printQueue: {
      queued: jobs.filter(j => j.status === 'queued').length,
      printing: jobs.filter(j => j.status === 'printing').length,
      failed: jobs.filter(j => j.status === 'failed').length
    },
    sessions: {
      total: sessions.length,
      uploading: sessions.filter(s => s.status === SESSION_STATUS.UPLOADING).length
    }
  }
}
