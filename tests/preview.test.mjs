// Tes pratinjau tema di layar kiosk (kiosk/js/preview.js): tidak boleh menyentuh kiosk tamu di browser yang sama.
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const ls = new Map([['pb.kiosk.deviceToken', 'token-kiosk-asli'], ['pb.kiosk.deviceName', 'Kiosk asli'], ['pb.admin.token', 'token-admin']])
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)), removeItem: k => ls.delete(k) }
globalThis.location = { href: 'https://kiosk.test/kiosk/?pratinjau=tema-1', search: '?pratinjau=tema-1' }
let dbName = ''
globalThis.indexedDB = { open(name) { dbName = name; return {} } }
const sent = []
const theme = { id: 'tema-1', name: 'Belum aktif', logoId: 'logo' }
globalThis.fetch = async (_, { body }) => {
  const b = JSON.parse(body)
  sent.push(b)
  const data = { listThemes: { activeId: 'tema-lain', items: [theme] }, getThemeLogo: { dataUrl: 'data:logo' }, listTemplates: [{ id: 'a', active: true }, { id: 'b', active: false }] }[b.action]
  return { json: async () => ({ ok: true, data }) }
}

const before = JSON.stringify([...ls])
const device = await import('../kiosk/js/device.js')
const { previewTheme } = await import('../kiosk/js/preview.js')
const { kv } = await import('../kiosk/js/db.js')

const shown = await previewTheme()
check('tema yang belum aktif tampil beserta logonya', shown.theme.id === 'tema-1' && shown.logo === 'data:logo')
check('hanya frame aktif, seperti di kiosk', (await device.kioskApi('listTemplates')).map(t => t.id).join() === 'a')
check('memakai login admin, bukan identitas kiosk', sent.every(b => b.adminToken === 'token-admin' && !b.deviceToken))

const count = sent.length
const refused = await Promise.all(['heartbeat', 'createSession', 'uploadFile', 'activateTheme'].map(a => device.kioskApi(a).then(() => false, () => true)))
check('tidak ada yang bisa ditulis ke server', refused.every(Boolean) && sent.length === count)
device.setDevice('x', 'x')
device.clearDevice()
check('identitas kiosk di browser ini tidak berubah', JSON.stringify([...ls]) === before && device.getDevice().name === 'Pratinjau')
kv.get('draft')
check('database terpisah dari antrean foto tamu', dbName === 'photobooth-pratinjau', dbName)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos`)
process.exit(fails.length ? 1 : 0)
