// Mengukur satu sesi kiosk penuh dengan dan tanpa live photo di Chrome headless (round 86).
// Jalankan npm run dev dulu, lalu: node percobaan/live-photo/alur.mjs <kamera.mjpeg> [perlambatan CPU] [upload kbps] [folder tangkapan layar]
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buka } from '../chrome.mjs'

const [kamera, lambat = '4', kbps = '4000', folder] = process.argv.slice(2)
const BASE = process.env.BASE || 'http://localhost:4173'
const api = async (action, body = {}) => (await (await fetch(BASE + '/__api', { method: 'POST', body: JSON.stringify({ action, ...body }) })).json())
const admin = (await api('adminLogin', { password: 'dev-only' })).data.adminToken

async function sesi(livePhoto) {
  await api('saveSettings', { adminToken: admin, settings: { livePhoto } })
  const { deviceToken } = (await api('pairDevice', { code: '123456', name: 'Ukur' })).data
  const hal = await buka(BASE + '/shared/logo.svg', ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${kamera}`, '--window-size=1280,800'])
  const tunggu = async (syarat, detik = 60) => {
    for (let i = 0; i < detik * 20; i++) { if (await hal.js(syarat).catch(() => false)) return; await new Promise(r => setTimeout(r, 50)) }
    throw new Error('Tidak tercapai: ' + syarat + ' | layar: ' + await hal.js('document.body.dataset.screen + " " + document.body.innerText.slice(0, 300)'))
  }
  const foto = async nama => { if (folder) writeFileSync(join(folder, nama), Buffer.from((await hal.cdp('Page.captureScreenshot', {})).data, 'base64')) }
  try {
    await tunggu(`location.host === '${new URL(BASE).host}' && document.readyState === 'complete'`)
    await hal.js(`localStorage.setItem('pb.kiosk.deviceToken', '${deviceToken}'); localStorage.setItem('pb.kiosk.deviceName', 'Ukur'); location.href = '/kiosk/?cam=real'`)
    await tunggu(`document.body.dataset.screen === 'home' && (localStorage.getItem('pb.kiosk.livePhoto') === '1') === ${livePhoto}`)
    await hal.cdp('Emulation.setCPUThrottlingRate', { rate: Number(lambat) })
    await hal.cdp('Network.enable')
    await hal.cdp('Network.emulateNetworkConditions', { offline: false, latency: 80, downloadThroughput: 2e6, uploadThroughput: Number(kbps) * 125 })
    await hal.js(`
      window.ukur = { layar: {}, hitung: [], kirim: [] }
      new MutationObserver(() => { ukur.layar[document.body.dataset.screen] ??= performance.now() }).observe(document.body, { attributes: true })
      let mulai = 0
      new MutationObserver(() => {
        const teks = document.getElementById('countdown').textContent
        if (teks === '3') mulai = performance.now()
        if (!teks && mulai) { ukur.hitung.push(performance.now() - mulai - 3000); mulai = 0 }
      }).observe(document.getElementById('countdown'), { childList: true, subtree: true })
      const asli = window.fetch
      window.fetch = async (u, o) => {
        const b = o && o.body && JSON.parse(o.body)
        const t0 = performance.now()
        const r = await asli(u, o)
        if (b && b.action === 'uploadFile') ukur.kirim.push({ kind: b.kind, t0, t1: performance.now(), kb: Math.round(o.body.length / 1024) })
        return r
      }
      window.jeda = []; let akhir = performance.now()
      const tick = t => { jeda.push(t - akhir); akhir = t; if (document.body.dataset.screen !== 'review') requestAnimationFrame(tick) }
      document.getElementById('start-btn').click()
      0`)
    await tunggu(`document.body.dataset.screen === 'frames' || document.body.dataset.screen === 'camera'`)
    await hal.js(`document.querySelector('.frame-card')?.click()`)
    await tunggu(`document.getElementById('screen-camera').dataset.mode === 'ready'`)
    await foto(`kamera-${livePhoto}.png`)
    const catatan = await hal.js(`document.getElementById('live-note')?.hidden === false`)
    await hal.js(`requestAnimationFrame(t => { akhir = t; requestAnimationFrame(tick) }); document.getElementById('shoot-btn').click()`)
    await tunggu(`document.body.dataset.screen === 'review' && !document.getElementById('confirm-btn').disabled`)
    const ruang = await hal.js(`navigator.storage.estimate().then(e => e.usageDetails?.indexedDB || e.usage)`)
    await hal.js(`window.simpan = performance.now(); document.getElementById('confirm-btn').click()`)
    await tunggu(`document.body.dataset.screen === 'done'`)
    const isi = await hal.js(`new Promise(ok => { const r = indexedDB.open('photobooth-kiosk'); r.onsuccess = () => { const g = r.result.transaction('outbox').objectStore('outbox').getAll(); g.onsuccess = () => ok((g.result[0]?.videos || []).filter(Boolean).map(b => Math.round(b.size / 1024))) } })`)
    await tunggu(`document.getElementById('done-note').textContent.includes('sudah terkirim')`)
    await foto(`selesai-${livePhoto}.png`)
    if (livePhoto) await tunggu(`ukur.kirim.filter(k => k.kind === 'video').length === ${isi.length}`)
    await tunggu(`new Promise(ok => { const r = indexedDB.open('photobooth-kiosk'); r.onsuccess = () => { const g = r.result.transaction('outbox').objectStore('outbox').count(); g.onsuccess = () => ok(g.result === 0) } })`)
    const u = await hal.js(`({ ...ukur, simpan, jeda50: jeda.filter(x => x > 50).length, jeda100: jeda.filter(x => x > 100).length })`)
    const terakhir = jenis => Math.max(...u.kirim.filter(k => jenis.includes(k.kind)).map(k => k.t1)) - u.simpan
    return {
      'live photo': livePhoto, pemberitahuan: catatan, 'hitung mundur meleset (ms)': u.hitung.map(Math.round).join('/'),
      'jeda >50 / >100 ms': `${u.jeda50} / ${u.jeda100}`,
      'Simpan → QR (ms)': Math.round(u.layar.done - u.simpan), 'Simpan → foto lengkap (ms)': Math.round(terakhir(['photo', 'final'])),
      'Simpan → video lengkap (ms)': livePhoto ? Math.round(terakhir(['video'])) : '-', 'cadangan (KB)': Math.round(ruang / 1024), 'video (KB)': isi.join('/')
    }
  } finally {
    await hal.tutup()
  }
}

// SEKALI=1: satu sesi tanpa live photo, untuk uji silang dengan versi lama
if (process.env.SEKALI) {
  console.log(await sesi(false))
  const s = (await api('listSessions', { adminToken: admin })).data.items[0]
  const d = (await api('getDownload', { token: s.downloadToken })).data
  console.log({ status: d.status, foto: d.photos.length, kenalLivePhoto: 'videos' in d })
  process.exit()
}
// giliran pertama selalu lebih lambat (pemanasan), jadi dibuang; sesudahnya bergantian
await sesi(true)
const hasil = [await sesi(false), await sesi(true), await sesi(true), await sesi(false)]
for (const k of Object.keys(hasil[0])) console.log(k.padEnd(32), hasil.map(h => String(h[k]).padEnd(16)).join(''))
