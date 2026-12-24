// Tes cadangan sesi yang belum di-Simpan (kiosk/js/draft.js).
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)

const disk = new Map()
let full = false
let refuses = () => false // simpanan tertentu tidak muat
globalThis.indexedDB = {
  open() {
    const req = {}
    let tx
    const store = {
      put: (v, k) => { if (refuses(v)) tx.error = new Error('penuh'); else disk.set(k, structuredClone(v)); return {} },
      get: k => ({ result: structuredClone(disk.get(k)) }),
      delete: k => { disk.delete(k); return {} }
    }
    const transaction = () => {
      tx = { objectStore: () => store, error: full ? new Error('penuh') : null }
      const mine = tx
      queueMicrotask(() => (mine.error ? mine.onerror() : mine.oncomplete()))
      return mine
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

{
  refuses = v => v.videos.some(Boolean)
  await saveDraft(Object.assign(session(['a']), { videos: [new Blob(['v'])] }))
  const saved = await readDraft({ canResume: true })
  check('live photo tidak muat → cadangan fotonya tetap ditulis', !!saved && saved.session.photos[0] === 'a')
  await clearDraft()
  const late = saveDraft(Object.assign(session(['a']), { videos: [new Blob(['v'])] }))
  await Promise.all([late, clearDraft()])
  check('dibatalkan selagi cadangan diulang → tidak hidup lagi', await readDraft({ canResume: true }) === null)
  refuses = () => false
  await saveDraft(Object.assign(session(['a']), { videos: [new Blob(['v'])] }))
  check('live photo ikut dipulihkan', (await readDraft({ canResume: true })).session.videos.length === 1)
  await clearDraft()
}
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
