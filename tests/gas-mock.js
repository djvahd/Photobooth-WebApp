// Layanan Google tiruan (in-memory) + kode gas/ yang dijalankan di atasnya.
// Dipakai tests/gas.test.js dan tests/dev-server.js.
const fs = require('fs')
const path = require('path')
const vm = require('vm')
const crypto = require('crypto')

const GAS_DIR = path.join(__dirname, '..', 'gas')

/* ---------- mock Google services ---------- */
const store = { props: {}, cache: new Map(), folders: new Map(), files: new Map(), sheets: new Map(), logs: [], unflushed: false, unsafeReleases: 0, mails: [], mailDown: false, storage: { used: 6 * 1024 ** 3, limit: 15 * 1024 ** 3 } }
let idSeq = 0
const newId = p => `${p}${++idSeq}`

function iter(arr) { let i = 0; return { hasNext: () => i < arr.length, next: () => arr[i++] } }

let copyCostMs = 0     // lihat setCopyCost; >0: setiap makeCopy memajukan jam tiruan sebanyak ini
const triggers = []    // trigger waktu tiruan (ScriptApp)

function makeFile(blob, parent) {
  const f = {
    id: newId('file'), name: blob.name, bytes: blob.bytes, mime: blob.mime, parent: parent.id, trashed: false, sharing: null, created: new Date(),
    isTrashed() { return this.trashed }, getDateCreated() { return this.created }, getSize() { return this.bytes.length }, getUrl() { return 'https://drive/file/' + this.id },
    getId() { return this.id }, getName() { return this.name },
    setSharing(a, p) { this.sharing = a + ':' + p; return this },
    setTrashed(t) { this.trashed = t; return this },
    getBlob() { const s = this; return { getBytes: () => s.bytes, getContentType: () => s.mime } },
    makeCopy(name, folder) {
      if (copyCostMs) ctx.__clock.t += copyCostMs // simulasi penyalinan yang lambat
      return makeFile({ name, bytes: this.bytes, mime: this.mime }, folder)
    },
    moveTo(folder) { this.parent = folder.id; return this }
  }
  store.files.set(f.id, f)
  return f
}

function makeFolder(name, parent) {
  const f = {
    id: newId('folder'), name, parent: parent ? parent.id : null, trashed: false, created: new Date('2026-01-15T03:00:00Z'),
    getId() { return this.id }, getName() { return this.name }, getUrl() { return 'https://drive/' + this.id },
    isTrashed() { return this.trashed }, getDateCreated() { return this.created },
    setTrashed(t) { this.trashed = t; return this },
    createFolder(n) { return makeFolder(n, this) },
    getFoldersByName(n) { return iter([...store.folders.values()].filter(x => x.parent === this.id && x.name === n && !x.trashed)) },
    getFolders() { return iter([...store.folders.values()].filter(x => x.parent === this.id && !x.trashed)) },
    getFiles() { return iter([...store.files.values()].filter(x => x.parent === this.id && !x.trashed)) },
    createFile(blob) { return makeFile(blob, this) }
  }
  store.folders.set(f.id, f)
  return f
}
const driveRoot = makeFolder('My Drive', null)

function makeSheet(name) {
  const data = []
  const sh = {
    name, data, maxRows: 1000, frozen: 0,
    getName() { return name },
    getLastRow() { let n = data.length; while (n > 0 && data[n - 1].every(v => v === '' || v === undefined)) n--; return n },
    getLastColumn() { return Math.max(0, ...data.map(r => { let n = r.length; while (n > 0 && (r[n - 1] === '' || r[n - 1] === undefined)) n--; return n })) },
    getMaxRows() { return this.maxRows },
    insertRowsAfter(_, n) { this.maxRows += n },
    setFrozenRows(n) { this.frozen = n },
    deleteRow(r) { data.splice(r - 1, 1) },
    getRange(r, c, nr, nc) {
      return {
        setNumberFormat() { return this }, setFontWeight() { return this },
        setValues(vals) {
          if (vals.length !== nr || vals[0].length !== nc) throw new Error('setValues dimension mismatch')
          store.unflushed = true
          vals.forEach((row, i) => {
            while (data.length < r + i) data.push([])
            row.forEach((v, j) => { data[r - 1 + i][c - 1 + j] = v })
          })
          return this
        },
        getValues() {
          const out = []
          for (let i = 0; i < nr; i++) { const row = data[r - 1 + i] || []; out.push(Array.from({ length: nc }, (_, j) => row[c - 1 + j] ?? '')) }
          return out
        }
      }
    }
  }
  return sh
}

function makeSpreadsheet(name) {
  const ss = {
    id: newId('ss'), name, sheets: [makeSheet('Sheet1')],
    getId() { return this.id }, getUrl() { return 'https://sheets/' + this.id },
    getSheetByName(n) { return this.sheets.find(s => s.name === n) || null },
    insertSheet(n) { const s = makeSheet(n); this.sheets.push(s); return s },
    getSheets() { return this.sheets.slice() },
    deleteSheet(s) { this.sheets = this.sheets.filter(x => x !== s) }
  }
  store.sheets.set(ss.id, ss)
  store.files.set(ss.id, {
    id: ss.id, name, trashed: false, moveTo(f) { this.parent = f.id }, parent: driveRoot.id,
    getId() { return this.id }, getName() { return this.name }, isTrashed() { return this.trashed }, setTrashed(t) { this.trashed = t; return this },
    makeCopy(copyName, folder) {
      const copy = makeSpreadsheet(copyName)
      copy.sheets = ss.sheets.map(s => { const c = makeSheet(s.name); c.data.push(...s.data.map(r => r.slice())); return c })
      store.files.get(copy.id).parent = folder.id
      return store.files.get(copy.id)
    }
  })
  return ss
}

const toSigned = buf => Array.from(buf, b => (b > 127 ? b - 256 : b))
const fromSigned = arr => Buffer.from(arr.map(b => (b + 256) % 256))

const services = {
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => store.props[k] ?? null, setProperty: (k, v) => { store.props[k] = String(v) } }) },
  CacheService: { getScriptCache: () => ({ get: k => store.cache.get(k) ?? null, put: (k, v) => store.cache.set(k, v), remove: k => store.cache.delete(k) }) },
  // tulisan Sheets baru terlihat eksekusi lain setelah flush → lepas lock sebelum flush = bug
  LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => { if (store.unflushed) store.unsafeReleases++ } }) },
  Utilities: {
    getUuid: () => crypto.randomUUID(),
    base64Decode: s => { if (!/^[A-Za-z0-9+/=]*$/.test(s)) throw new Error('bad b64'); return toSigned(Buffer.from(s, 'base64')) },
    base64Encode: bytes => fromSigned(bytes).toString('base64'),
    newBlob: (bytes, mime, name) => ({ bytes, mime, name }),
    computeDigest: (alg, text) => toSigned(crypto.createHash('sha256').update(text, 'utf8').digest()),
    DigestAlgorithm: { SHA_256: 'sha256' }, Charset: { UTF_8: 'utf8' },
    formatDate: (d) => new Date(d.getTime() + 7 * 3600e3).toISOString().slice(0, 10)
  },
  Session: { getScriptTimeZone: () => 'Asia/Jakarta' },
  MailApp: {
    sendEmail: (to, subject, body) => { if (store.mailDown) throw new Error('Invalid email: ' + to); store.mails.push({ to, subject, body }) },
    getRemainingDailyQuota: () => 100 - store.mails.length
  },
  ScriptApp: {
    newTrigger: fn => ({
      timeBased() {
        const t = { fn, getHandlerFunction: () => fn }
        const builder = { create: () => { triggers.push(t); return t } }
        for (const k of ['after', 'everyDays', 'atHour', 'everyMinutes']) builder[k] = n => { t[k === 'after' ? 'ms' : k] = n; return builder }
        return builder
      }
    }),
    getProjectTriggers: () => triggers.slice(),
    deleteTrigger: t => { triggers.splice(triggers.indexOf(t), 1) }
  },
  DriveApp: {
    Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK', PRIVATE: 'PRIVATE' }, Permission: { VIEW: 'VIEW' },
    createFolder: n => makeFolder(n, driveRoot),
    getStorageUsed: () => { if (store.storage.fail) throw new Error('Drive bermasalah'); return store.storage.used },
    getStorageLimit: () => store.storage.limit,
    getFolderById: id => { const f = store.folders.get(id); if (!f) throw new Error('No folder ' + id); return f },
    getFileById: id => { const f = store.files.get(id); if (!f) throw new Error('No file ' + id); return f }
  },
  SpreadsheetApp: {
    flush: () => { store.unflushed = false },
    create: n => makeSpreadsheet(n),
    openById: id => { const s = store.sheets.get(id); if (!s) throw new Error('No ss'); return s }
  },
  ContentService: { MimeType: { JSON: 'json' }, createTextOutput: t => ({ text: t, setMimeType() { return this } }) },
  console: { log: (...a) => store.logs.push(a.join(' ')), warn: (...a) => store.logs.push('WARN ' + a.join(' ')), error: (...a) => store.logs.push('ERROR ' + a.join(' ')) }
}

const ctx = vm.createContext(Object.assign({}, services))
const gasCode = fs.readdirSync(GAS_DIR).filter(f => f.endsWith('.js')).sort().map(f => fs.readFileSync(path.join(GAS_DIR, f), 'utf8')).join('\n;\n')
vm.runInContext(gasCode + '\n;globalThis.__gas = { doPost, doGet, setup, migrateLegacySessions, statusMigrasi, buatKodePairing, bukaKunciLogin, laporanFileYatim, laporanMigrasi, pasangTrigger, cadanganHarian, cekPeringatan, izinkanEmail }', ctx)
// jam tiruan (hanya dipakai di tes migrasi)
vm.runInContext('globalThis.__realNow = Date.now; globalThis.__clock = { t: 0 }', ctx)
const useFakeClock = on => vm.runInContext(on ? 'Date.now = () => __clock.t' : 'Date.now = __realNow', ctx)
const gas = ctx.__gas

const call = (action, body = {}) => JSON.parse(gas.doPost({ postData: { contents: JSON.stringify(Object.assign({ action }, body)) } }).text)
const setCopyCost = ms => { copyCostMs = ms }

module.exports = { store, driveRoot, makeFolder, makeFile, ctx, gas, call, triggers, useFakeClock, setCopyCost }
