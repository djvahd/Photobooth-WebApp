// Tes pemilihan kamera kiosk (kiosk/js/camera.js) dengan kamera tiruan.
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const ls = new Map()
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) }

const cam = (deviceId, label) => ({ kind: 'videoinput', deviceId, label })
const LAPTOP = cam('laptop', 'Webcam laptop')
const DSLR = cam('dslr', 'Capture card HDMI')
let plugged = []
let busy = []
let deny = false
let delay = null
const opened = []
const fail = name => { throw Object.assign(new Error(name), { name }) }

const mediaDevices = Object.assign(new EventTarget(), {
  enumerateDevices: async () => [{ kind: 'audioinput', deviceId: 'mic', label: 'Mik' }, ...plugged],
  async getUserMedia({ video }) {
    if (delay) await delay
    if (deny) fail('NotAllowedError')
    const id = video.deviceId ? video.deviceId.exact : (plugged[0] || {}).deviceId
    if (!plugged.some(c => c.deviceId === id)) fail(video.deviceId ? 'OverconstrainedError' : 'NotFoundError')
    if (busy.includes(id)) fail('NotReadableError')
    const track = Object.assign(new EventTarget(), { live: true, stop() { this.live = false }, getSettings: () => ({ deviceId: id }) })
    const stream = { id, track, getTracks: () => [track], get active() { return track.live } }
    opened.push(stream)
    return stream
  }
})
Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices }, configurable: true })
const camera = await import('../kiosk/js/camera.js')
const video = { srcObject: null, play: async () => {} }
const start = async () => { camera.stopCamera(video); return camera.startCamera(video).then(() => camera.currentDeviceId(), err => err.name) }

plugged = [LAPTOP, DSLR]
check('tanpa pilihan → kamera bawaan', await start() === 'laptop')
check('daftar hanya berisi kamera', (await camera.listCameras()).length === 2)
camera.setCameraChoice(DSLR)
check('kamera pilihan dipakai', await start() === 'dslr' && await camera.missingCamera() === null)
plugged = [LAPTOP]
check('pilihan dicabut → pakai kamera lain', await start() === 'laptop')
check('operator diberi tahu nama kameranya', await camera.missingCamera() === 'Capture card HDMI')
plugged = [LAPTOP, DSLR]
check('dipasang lagi → kembali ke pilihan', await start() === 'dslr' && await camera.missingCamera() === null)
plugged = [LAPTOP, cam('dslr-baru', DSLR.label)]
check('ID berubah, nama sama → tetap dikenali', await start() === 'dslr-baru')
plugged = [LAPTOP, DSLR]
busy = ['dslr']
check('pilihan sedang dipakai aplikasi lain → pakai kamera lain', await start() === 'laptop')
busy = ['laptop']
camera.setCameraChoice(null)
check('kamera bawaan sibuk → pakai yang lain', await start() === 'dslr')
busy = []
deny = true
check('izin ditolak → langsung dilaporkan', await start() === 'NotAllowedError')
deny = false
plugged = []
camera.setCameraChoice(DSLR)
check('semua kamera dicabut → operator tetap diberi tahu', await camera.missingCamera() === 'Capture card HDMI')
plugged = [cam('', '')]
check('belum ada izin → tidak menebak', await camera.missingCamera() === null)
plugged = []
camera.setCameraChoice(null)
check('tidak ada kamera sama sekali', await start() === 'NotFoundError')
plugged = [LAPTOP]

let lost = 0
camera.onCameraLost(() => lost++)
await start()
const old = opened.at(-1)
old.track.live = false
old.track.dispatchEvent(new Event('ended'))
check('kabel dicabut → dilaporkan sekali', lost === 1)

// layar ditinggalkan saat kamera masih menyala
let release
delay = new Promise(r => { release = r })
camera.stopCamera(video)
const pending = camera.startCamera(video).then(() => 'menyala', () => 'batal')
await new Promise(r => setTimeout(r, 5))
camera.stopCamera(video)
release()
check('ditinggal saat menyala → kamera tidak tertinggal hidup', await pending === 'batal' && !opened.at(-1).active)
delay = null

const near = (c, ...v) => [c.x, c.y, c.w, c.h].every((n, i) => Math.abs(n - v[i]) < 0.01)
check('potongan: kamera mendatar, kotak mendatar', near(camera.cropToAspect(1920, 1080, 1.5), 150, 0, 1620, 1080))
check('potongan: kamera tegak, kotak mendatar', near(camera.cropToAspect(1080, 1920, 1.5), 0, 600, 1080, 720))
check('potongan: kamera mendatar, kotak tegak', near(camera.cropToAspect(1920, 1080, 0.5), 690, 0, 540, 1080))

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (camera)`)
process.exit(fails.length ? 1 : 0)
