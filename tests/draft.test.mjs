// Tes cadangan sesi yang belum di-Simpan (kiosk/js/draft.js).
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

const disk = new Map()
let full = false
globalThis.indexedDB = {
  open() {
    const req = {}
    const store = {
      put: (v, k) => { disk.set(k, structuredClone(v)); return {} },
      get: k => ({ result: structuredClone(disk.get(k)) }),
      delete: k => { disk.delete(k); return {} }
    }
    const transaction = () => {
      const tx = { objectStore: () => store, error: full ? new Error('penuh') : null }
      queueMicrotask(() => (full ? tx.onerror() : tx.oncomplete()))
      return tx
    }
    queueMicrotask(() => { req.result = { transaction }; req.onsuccess() })
    return req
  }
}
console.warn = () => {}
const { saveDraft, clearDraft, readDraft } = await import('../kiosk/js/draft.js')
const realNow = Date.now
const session = photos => ({ sessionId: 's-1', downloadToken: 't', startedAt: 'x', template: { id: 'a' }, look: { filter: 'bw' }, decor: [1], photos, frameSrc: 'besar', final: 'besar' })
const mode = async (canResume = true) => { const d = await readDraft({ canResume }); return d && d.mode }

check('tanpa cadangan', await mode() === null)
await saveDraft(session([null, null]))
check('belum ada foto → tidak ada yang dipulihkan', await mode() === null)
await saveDraft(session(['a', null]))
check('baru sebagian foto → dilanjutkan', await mode() === 'resume')
const d = await readDraft({ canResume: true })
check('ID, token, filter, dan foto sama', d.session.sessionId === 's-1' && d.session.downloadToken === 't' && d.session.photos[0] === 'a' && d.session.look.filter === 'bw' && d.session.decor.length === 1 && !d.session.frameSrc)
Date.now = () => realNow() + 10 * 60000
check('sebagian foto, tamu sudah pergi → dilewati', await mode() === null)
Date.now = realNow
await saveDraft(session(['a', 'b']))
check('foto lengkap → dilanjutkan', await mode() === 'resume')
check('foto lengkap, kiosk belum terhubung → disimpan', await mode(false) === 'save')
Date.now = () => realNow() + 10 * 60000
check('foto lengkap, tamu sudah pergi → disimpan', await mode() === 'save')
Date.now = realNow
full = true
check('penyimpanan bermasalah tidak menghentikan sesi', await saveDraft(session(['a'])).then(() => true, () => false) && await mode() === null)
full = false
await clearDraft()
check('dihapus setelah Simpan atau Batal', await mode() === null)

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (draft)`)
process.exit(fails.length ? 1 : 0)
