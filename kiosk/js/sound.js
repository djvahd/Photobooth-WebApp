// Suara kiosk: tik hitung mundur dan bunyi jepretan. Dibuat langsung di browser, jadi tanpa berkas dan tetap ada saat offline.
// Pelengkap saja: semua kegagalan berakhir sunyi. Live photo tidak ikut bersuara karena yang direkam hanya gambar kanvas.
const KEY = 'pb.kiosk.sound' // '0' = dimatikan operator; berlaku untuk perangkat ini
let ctx = null

export const soundOn = () => localStorage.getItem(KEY) !== '0'
export const setSound = on => localStorage.setItem(KEY, on ? '1' : '0')

// browser baru mengizinkan suara setelah layar disentuh: panggil dari ketukan tamu
export function unlockSound() {
  try {
    if (!ctx) ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)()
    if (ctx.state !== 'running') ctx.resume().catch(() => {})
  } catch (err) {
    ctx = null // browser tanpa audio
  }
}

function play(build) {
  if (!ctx || ctx.state !== 'running' || !soundOn()) return
  try {
    build(ctx.currentTime)
  } catch (err) {
    console.warn('Suara tidak bisa diputar:', err)
  }
}

// volume naik seketika lalu meredup sampai habis
function fade(from, at, seconds, volume) {
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(volume, at)
  gain.gain.exponentialRampToValueAtTime(0.001, at + seconds)
  from.connect(gain).connect(ctx.destination)
}

export const tick = () => play(at => {
  const osc = ctx.createOscillator()
  osc.frequency.value = 1046
  fade(osc, at, 0.12, 0.3)
  osc.start(at)
  osc.stop(at + 0.12)
})

// dua desis pendek: tirai kamera membuka dan menutup
export const shutter = () => play(at => {
  for (const [delay, volume] of [[0, 0.5], [0.09, 0.35]]) {
    const buffer = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.06), ctx.sampleRate)
    const data = buffer.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    const noise = ctx.createBufferSource()
    noise.buffer = buffer
    fade(noise, at + delay, 0.06, volume)
    noise.start(at + delay)
  }
})
