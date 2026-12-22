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
//   POST /__dev {}                                normal kembali
const http = require('http')
const fs = require('fs')
const path = require('path')
const { store, gas } = require('./gas-mock.js')

const ROOT = path.join(__dirname, '..')
const PORT = Number(process.env.PORT) || 4173
const DEV_PASSWORD = 'dev-only'
const DEV_PAIRING_CODE = '123456'
const PUBLIC_DIRS = ['kiosk', 'admin', 'download', 'shared']
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json'
}

gas.setup()
store.props.ADMIN_PASSWORD = DEV_PASSWORD

let chaos = {}

const FAKE_CAMERA = `<script>
if (!new URLSearchParams(location.search).has('cam')) {
  const getUserMedia = async () => {
    const c = document.createElement('canvas'); c.width = 1280; c.height = 720
    const g = c.getContext('2d'); let n = 0
    const draw = () => {
      g.fillStyle = 'hsl(' + (n * 7 % 360) + ' 60% 55%)'; g.fillRect(0, 0, 1280, 720)
      g.fillStyle = '#fff'; g.font = '700 160px sans-serif'; g.fillText('TES ' + n++, 380, 410)
    }
    draw(); setInterval(draw, 200)
    return c.captureStream(10)
  }
  Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia }, configurable: true })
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
      const f = store.files.get(url.pathname.slice(8))
      if (!f || !f.bytes || f.trashed) return send(res, 404, 'text/plain', '404')
      return send(res, 200, f.mime, Buffer.from(f.bytes.map(b => (b + 256) % 256)))
    }
    serveStatic(url, res)
  } catch (err) {
    send(res, 500, 'text/plain', err.message)
  }
}).listen(PORT, '127.0.0.1', () => console.log(`Photobooth dev: http://localhost:${PORT} (backend tiruan)`))
