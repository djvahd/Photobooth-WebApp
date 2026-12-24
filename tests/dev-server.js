// Server lokal untuk mencoba kiosk/admin/download TANPA menyentuh backend live.
// Backend = kode gas/ asli di atas layanan Google tiruan (data hilang saat server mati).
//
//   npm run dev  → http://localhost:4173
//
// Password admin: lihat DEV_PASSWORD. Kode pairing kiosk: DEV_PAIRING_CODE (bisa dipakai berulang).
// Kamera diganti gambar bergerak supaya bisa dicoba tanpa kamera; pakai ?cam=real untuk kamera asli.
//
// Simulasi gangguan (berlaku sampai diubah lagi):
//   POST /__dev {"offline":true}                  semua panggilan API putus
//   POST /__dev {"fail":{"uploadFile":"internal"}} action tertentu dibalas error itu
//   POST /__dev {"delayMs":3000}                  balasan lambat
//   POST /__dev {"fileDelayMs":5000}              gambar lambat dimuat
//   POST /__dev {}                                normal kembali
const http = require('http')
const fs = require('fs')
const path = require('path')
const { store, gas } = require('./gas-mock.js')

const ROOT = path.join(__dirname, '..')
const PORT = Number(process.env.PORT) || 4173
const DEV_PASSWORD = 'dev-only'
const DEV_PAIRING_CODE = '123456'
const PUBLIC_DIRS = ['kiosk', 'admin', 'download', 'galeri', 'shared', 'percobaan'] // percobaan/ tidak ikut terbit
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json'
}

gas.setup()
store.props.ADMIN_PASSWORD = DEV_PASSWORD

let chaos = {}

// Kamera tiruan. Cabut/pasang dari konsol: __camera.unplug('webcam'), __camera.plug('webcam')
const FAKE_CAMERA = `<script>
if (!new URLSearchParams(location.search).has('cam')) {
  const all = {
    webcam: ['Webcam USB', 1280, 720], tegak: ['Kamera HP tegak', 720, 1280], dslr: ['Capture card HDMI', 1920, 1080]
  }
  const out = new Set(JSON.parse(sessionStorage.getItem('fakeUnplugged') || '[]'))
  const live = []
  const plugged = () => Object.keys(all).filter(id => !out.has(id))
  const fail = name => { throw new DOMException(name, name) }
  const mediaDevices = Object.assign(new EventTarget(), {
    enumerateDevices: async () => plugged().map(id => ({ kind: 'videoinput', deviceId: id, label: all[id][0] })),
    async getUserMedia({ video }) {
      const id = video.deviceId ? video.deviceId.exact : plugged()[0]
      if (!plugged().includes(id)) fail(video.deviceId ? 'OverconstrainedError' : 'NotFoundError')
      const [, w, h] = all[id]
      const c = document.createElement('canvas'); c.width = w; c.height = h
      const g = c.getContext('2d'); let n = 0
      const draw = () => {
        g.fillStyle = 'hsl(' + (n * 7 % 360) + ' 60% 55%)'; g.fillRect(0, 0, w, h)
        g.strokeStyle = '#fff'; g.lineWidth = 8; g.strokeRect(4, 4, w - 8, h - 8)
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 120px sans-serif'; g.fillText('TES ' + n++, w / 2, h / 2)
        g.font = '40px sans-serif'; g.fillText(id, w / 2, h / 2 + 80)
      }
      draw(); setInterval(draw, 200)
      const stream = c.captureStream(10)
      const track = stream.getVideoTracks()[0]
      track.getSettings = () => ({ deviceId: id })
      live.push([id, track])
      return stream
    }
  })
  const change = () => {
    sessionStorage.setItem('fakeUnplugged', JSON.stringify([...out]))
    mediaDevices.dispatchEvent(new Event('devicechange'))
  }
  window.__camera = {
    unplug(id) {
      out.add(id)
      live.filter(l => l[0] === id && l[1].readyState === 'live').forEach(l => { l[1].stop(); l[1].dispatchEvent(new Event('ended')) })
      change()
    },
    plug(id) { out.delete(id); change() }
  }
  Object.defineProperty(navigator, 'mediaDevices', { value: mediaDevices, configurable: true })
}
</script>`

function send(res, status, type, body) {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' })
  res.end(body)
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    req.on('data', c => chunks.push(c))
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

async function api(req, res) {
  const contents = await readBody(req)
  if (chaos.delayMs) await new Promise(r => setTimeout(r, chaos.delayMs))
  if (chaos.offline) return req.socket.destroy()

  let action = ''
  try { action = JSON.parse(contents).action } catch (err) { /* dibalas bad_request oleh Router */ }
  const code = chaos.fail && chaos.fail[action]
  if (code) return send(res, 200, TYPES['.json'], JSON.stringify({ ok: false, error: { code, message: `Simulasi error ${code}` } }))

  store.cache.set('pair_' + DEV_PAIRING_CODE, '1')
  store.cache.delete('gallery') // cache tiruan tidak kedaluwarsa sendiri; yang asli 20 detik
  const text = gas.doPost({ postData: { contents } }).text
    // gambar Drive → file di memori server ini
    .replace(/https:\/\/drive\.google\.com\/(?:thumbnail\?|uc\?export=download&)id=(\w+)(?:&sz=w\d+)?/g, `http://${req.headers.host}/__file/$1`)
  send(res, 200, TYPES['.json'], text)
}

function serveStatic(url, res) {
  let rel = decodeURIComponent(url.pathname)
  if (rel === '/') { res.writeHead(302, { Location: '/kiosk/' }); return res.end() }
  if (rel.endsWith('/')) rel += 'index.html'
  const file = path.join(ROOT, rel)
  const allowed = PUBLIC_DIRS.some(d => file.startsWith(path.join(ROOT, d) + path.sep))
  if (!allowed || !fs.existsSync(file) || !fs.statSync(file).isFile()) return send(res, 404, 'text/plain', '404')

  let body = fs.readFileSync(file)
  if (rel === '/shared/config.js') body = "export const API_URL = '/__api'\n"
  if (rel === '/kiosk/index.html') body = body.toString('utf8').replace('<head>', '<head>' + FAKE_CAMERA)
  send(res, 200, TYPES[path.extname(file)] || 'application/octet-stream', body)
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost')
    if (url.pathname === '/__api') return await api(req, res)
    if (url.pathname === '/__dev' && req.method === 'POST') {
      chaos = JSON.parse(await readBody(req) || '{}')
      return send(res, 200, TYPES['.json'], JSON.stringify(chaos))
    }
    if (url.pathname.startsWith('/__file/')) {
      if (chaos.fileDelayMs) await new Promise(r => setTimeout(r, chaos.fileDelayMs))
      const f = store.files.get(url.pathname.slice(8))
      if (!f || !f.bytes || f.trashed || !String(f.sharing).startsWith('ANYONE')) return send(res, 404, 'text/plain', '404')
      return send(res, 200, f.mime, Buffer.from(f.bytes.map(b => (b + 256) % 256)))
    }
    serveStatic(url, res)
  } catch (err) {
    send(res, 500, 'text/plain', err.message)
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Photobooth dev: http://localhost:${PORT} (backend tiruan)`))
