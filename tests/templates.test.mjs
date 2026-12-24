// Tes daftar dan gambar frame di kiosk (kiosk/js/templates.js) saat penyimpanan perangkat penuh.
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
globalThis.localStorage = { getItem: () => 'token', setItem() {}, removeItem() {} }

// IndexedDB tiruan: membaca jalan (kosong), menulis selalu gagal karena penuh
globalThis.indexedDB = {
  open() {
    const req = {
      result: {
        transaction(_, mode) {
          const tx = { error: new Error('QuotaExceededError'), objectStore: () => ({ get: () => ({}), put: () => ({}) }) }
          queueMicrotask(() => (mode === 'readwrite' ? tx.onabort() : tx.oncomplete()))
          return tx
        }
      }
    }
    queueMicrotask(() => req.onsuccess())
    return req
  }
}
const frame = { id: 'f1', name: 'Frame acara', active: true, hasFrame: true, version: 'v1', config: { slots: [] } }
globalThis.fetch = async (_, { body }) => ({ json: async () => ({ ok: true, data: JSON.parse(body).action === 'getFrame' ? { version: 'v1', dataUrl: 'data:frame' } : [frame] }) })

const { loadTemplates, getFrameSrc } = await import('../kiosk/js/templates.js')
const list = await loadTemplates()
check('penyimpanan penuh → frame acara tetap dipakai, bukan frame bawaan', list.length === 1 && list[0].id === 'f1', JSON.stringify(list.map(t => t.name)))
check('penyimpanan penuh → gambar frame tetap bisa dipakai', await getFrameSrc(frame).catch(err => err.message) === 'data:frame')

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (templates)`)
process.exit(fails.length ? 1 : 0)
