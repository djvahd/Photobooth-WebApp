// Tes stasiun cetak (admin/js/printer.js) dengan jam tiruan: pemulihan job dan laporan tertunda.
const realTimeout = globalThis.setTimeout
const results = []
const check = (name, cond, extra = '') => results.push(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  → ' + extra : ''}`)
const flush = () => new Promise(r => realTimeout(r, 15))

let now = 0
let timers = []
const startedAt = Date.now()
Date.now = () => startedAt + now
globalThis.setInterval = (fn, ms) => { const t = { fn, ms, at: now + ms }; timers.push(t); return t }
globalThis.clearInterval = t => { timers = timers.filter(x => x !== t) }
const storage = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } }

let job
let down = false
let admin // heartbeat terakhir yang tercatat
globalThis.fetch = async (_, { body }) => {
  const b = JSON.parse(body)
  await new Promise(r => realTimeout(r, 1))
  if (down) throw new Error('putus')
  let data = {}
  let error = null
  if (b.action === 'listPrintJobs') data = job && job.status === b.status ? [{ ...job }] : []
  if (b.action === 'heartbeat') { admin = { at: new Date().toISOString(), info: b.info } }
  if (b.action === 'getStatus') data = { admin }
  if (b.action === 'updatePrintJob') {
    if (b.expect && job.status !== b.expect) error = { code: 'conflict', message: 'x' }
    else Object.assign(job, { status: b.status, error: b.error || '' })
  }
  return { json: async () => (error ? { ok: false, error } : { ok: true, data }) }
}

let copy = 0
async function openTab(local = {}) {
  timers = []
  globalThis.localStorage = storage()
  globalThis.sessionStorage = storage()
  for (const [k, v] of Object.entries({ 'pb.admin.token': 't', 'pb.admin.printStation': '1', ...local })) localStorage.setItem(k, v)
  return import(`../admin/js/printer.js?tab=${++copy}`)
}
async function passMinutes(min) {
  for (const end = now + min * 60000; now < end;) {
    now += 5000
    const due = timers.filter(t => t.at <= now)
    due.forEach(t => { t.at += t.ms; t.fn() })
    if (due.length) await flush()
  }
}

/* job stasiun lain yang terputus */
let p = await openTab()
job = { id: 'j1', status: 'printing', updatedAt: new Date().toISOString(), ageMs: 1000 }
p.startStation()
await flush()
check('job yang baru saja diambil stasiun lain dibiarkan', job.status === 'printing')
job.ageMs = 20 * 60000
await passMinutes(1)
check('stasiun aktif menandai job yang terputus', job.status === 'failed' && /tercetak/.test(job.error), job.status)
p.stopStation()

/* laporan "selesai" tertunda tetap dikirim */
for (const [mode, flags] of [['dijeda', { 'pb.admin.printerPaused': '1' }], ['dimatikan', { 'pb.admin.printStation': '0' }]]) {
  job = { id: 'j2', status: 'printing', updatedAt: new Date().toISOString(), ageMs: 0 }
  p = await openTab({ 'pb.admin.printDone': 'j2', ...flags })
  p.startStation()
  await passMinutes(0.5)
  check(`laporan tertunda terkirim walau stasiun ${mode}`, job.status === 'done', job.status)
  p.stopStation()
}

/* di-refresh sebelum sempat mencetak, dan server sedang putus */
job = { id: 'j4', status: 'printing', updatedAt: new Date().toISOString(), ageMs: 0 }
p = await openTab({ 'pb.admin.printerPaused': '1' })
sessionStorage.setItem('pb.admin.printCurrent', 'j4')
down = true
p.startStation()
await flush()
down = false
await passMinutes(0.5)
check('job tab ini diantrekan lagi setelah server pulih', job.status === 'queued', job.status)
p.stopStation()

/* operator sudah meminta cetak ulang */
job = { id: 'j3', status: 'queued', updatedAt: new Date().toISOString(), ageMs: 0 }
p = await openTab({ 'pb.admin.printDone': 'j3', 'pb.admin.printerPaused': '1' })
p.startStation()
await passMinutes(0.5)
check('laporan terlambat tidak membatalkan cetak ulang', job.status === 'queued', job.status)
p.stopStation()

/* mematikan stasiun ini tidak menimpa stasiun lain */
job = null
p = await openTab()
p.startStation()
await flush()
p.setStationEnabled(false)
await flush()
await flush()
check('stasiun dimatikan → langsung dilaporkan', admin.info.printStation === false)
p.setStationEnabled(true)
await flush()
admin = { at: new Date().toISOString(), info: { printStation: true, stationId: 'laptop-lain' } }
p.setStationEnabled(false)
await flush()
await flush()
check('status stasiun lain tidak ditimpa', admin.info.stationId === 'laptop-lain' && admin.info.printStation)

/* saklar "Pakai printer" dimatikan dari admin mana pun */
job = null
p = await openTab()
p.startStation()
await flush()
p.setPrinterOff(true)
job = { id: 'j5', status: 'queued', final: { view: 'x' }, updatedAt: new Date().toISOString(), ageMs: 0 }
await passMinutes(0.5)
check('printer dimatikan → stasiun tidak mengambil job', job.status === 'queued' && !p.station.enabled && admin.info.printStation === false, job.status)
job = null
p.setPrinterOff(false)
await flush()
check('printer dinyalakan → stasiun laptop ini jalan lagi', p.station.enabled && admin.info.printStation === true)
p.stopStation()

/* dua tab di laptop yang sama: tab lain sudah menulis saklarnya duluan */
job = null
p = await openTab({ 'pb.admin.printerOff': '1' })
p.startStation()
await flush()
localStorage.setItem('pb.admin.printerOff', '0')
let notified = 0
p.onStationChange(() => notified++)
p.setPrinterOff(false)
await flush()
check('tab kedua ikut menyala setelah tab lain mengubah saklar', notified === 1 && p.station.enabled && admin.info.printStation === true)
p.stopStation()

/* job dibatalkan operator saat gambarnya masih dimuat */
let prints = 0
let imageLoaded = () => {}
let imageFailed = () => {}
let requests = 0 // berapa kali gambar diminta
const node = tag => ({
  set src(v) { requests++ },
  style: {}, setAttribute() {}, append() {}, remove() {},
  addEventListener(type, fn) { if (tag !== 'img') return; if (type === 'load') imageLoaded = fn; if (type === 'error') imageFailed = fn },
  contentDocument: tag === 'iframe' ? { createElement: node, head: { append() {} }, body: { append() {} } } : null,
  contentWindow: { focus() {}, print() { prints++ } }
})
globalThis.document = { createElement: node, body: { append() {} } }
for (const [label, change, expected] of [
  ['tetap berlaku → dicetak dan dilaporkan', () => {}, [1, 'done']],
  ['dibatalkan → tidak dicetak', () => { job.status = 'cancelled' }, [0, 'cancelled']],
  ['server putus sesaat → tetap dicetak', () => { down = true }, [1, 'printing']]
]) {
  prints = 0
  job = { id: 'j6', status: 'queued', copies: 1, final: { view: 'x' }, updatedAt: new Date().toISOString(), ageMs: 0 }
  p = await openTab()
  p.startStation()
  for (let i = 0; i < 60 && job.status === 'queued'; i++) await flush() // laptop sibuk bisa lebih lambat
  await flush()
  change()
  imageLoaded()
  await flush()
  await flush()
  down = false
  check(`gambar selesai dimuat, job ${label}`, prints === expected[0] && job.status === expected[1], `${prints}× ${job.status}`)
  p.stopStation()
}

/* gambar gagal dimuat: Drive kadang belum siap tepat setelah upload, atau internet putus sesaat */
const waitUntil = async fn => { for (let i = 0; i < 400 && !fn(); i++) await flush() }
for (const [label, failures, expected] of [['sekali → dicoba lagi, lalu dicetak', 1, [1, 'done']], ['terus → ditandai gagal, tidak dicetak', 3, [0, 'failed']]]) {
  prints = requests = 0
  job = { id: 'j7', status: 'queued', copies: 1, final: { view: 'x' }, updatedAt: new Date().toISOString(), ageMs: 0 }
  p = await openTab()
  p.startStation()
  await waitUntil(() => requests === 1)
  for (let i = 1; i <= failures; i++) {
    imageFailed()
    if (i < 3) await waitUntil(() => requests === i + 1 || job.status === 'failed')
  }
  if (failures < 3) imageLoaded()
  await waitUntil(() => job.status !== 'printing')
  check(`gambar gagal dimuat ${label}`, prints === expected[0] && job.status === expected[1], `${prints}× ${job.status}, ${requests} permintaan`)
  p.stopStation()
}

console.log(results.join('\n'))
const fails = results.filter(r => r.startsWith('FAIL'))
console.log(`\n${results.length - fails.length}/${results.length} lolos (printer)`)
process.exit(fails.length ? 1 : 0)
