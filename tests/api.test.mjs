// Tes klien API bersama (shared/api.js) dan token yang berganti di tengah request.
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const ls = new Map()
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) }

const { api } = await import('../shared/api.js')
const device = await import('../kiosk/js/device.js')
const admin = await import('../admin/js/auth.js')
const codeOf = p => p.then(() => 'ok', err => err.code)
const reply = (body, before) => async () => { if (before) before(); return { json: async () => body } }
const unauthorized = { ok: false, error: { code: 'unauthorized', message: 'x' } }

// header sudah diterima, tapi isi balasan tidak pernah selesai
globalThis.fetch = async (_, { signal }) => ({
  json: () => new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('abort'))))
})
const outcome = await Promise.race([
  api('x', {}, { timeoutMs: 50 }).then(() => 'ok', err => (err.network ? 'network' : err.code)),
  new Promise(r => setTimeout(r, 1000, 'menggantung'))
])
check('balasan yang macet di tengah kena timeout', outcome === 'network', outcome)

// balasan "unauthorized" untuk token lama tiba setelah pairing/login baru
device.setDevice('lama', 'Kiosk')
globalThis.fetch = reply(unauthorized, () => device.setDevice('baru', 'Kiosk'))
check('kiosk: balasan token lama bukan pencabutan', await codeOf(device.kioskApi('x')) !== 'unauthorized')
globalThis.fetch = reply(unauthorized)
check('kiosk: token sekarang ditolak → unauthorized', await codeOf(device.kioskApi('x')) === 'unauthorized')

let kicked = 0
admin.onUnauthorized(() => kicked++)
ls.set('pb.admin.token', 'lama')
globalThis.fetch = reply(unauthorized, () => ls.set('pb.admin.token', 'baru'))
await codeOf(admin.adminApi('x'))
check('admin: balasan token lama tidak menghapus login baru', admin.getToken() === 'baru' && kicked === 0)
globalThis.fetch = reply(unauthorized)
await codeOf(admin.adminApi('x'))
check('admin: token sekarang ditolak → keluar', admin.getToken() === null && kicked === 1)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (api)`)
process.exit(fails.length ? 1 : 0)
