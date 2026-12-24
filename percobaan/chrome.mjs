// Menjalankan Chrome headless milik percobaan ini dan mengendalikannya lewat CDP, tanpa dependensi.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const CHROME = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome'].find(p => p && existsSync(p))

export async function buka(url, args = []) {
  const profil = mkdtempSync(join(tmpdir(), 'pb-percobaan-'))
  const proses = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profil}`, '--no-first-run', '--autoplay-policy=no-user-gesture-required', ...args, 'about:blank'])
  const alamat = await new Promise((ok, gagal) => {
    let log = ''
    proses.stderr.on('data', d => { log += d; const m = log.match(/ws:\/\/[^\s]+/); if (m) ok(m[0]) })
    proses.on('exit', () => gagal(new Error('Chrome berhenti: ' + log.slice(-300))))
  })
  const ws = new WebSocket(alamat)
  await new Promise(r => { ws.onopen = r })
  let id = 0
  const tunggu = new Map()
  ws.onmessage = e => {
    const m = JSON.parse(e.data)
    if (!tunggu.has(m.id)) return
    const [ok, gagal] = tunggu.get(m.id)
    tunggu.delete(m.id)
    m.error ? gagal(new Error(m.error.message)) : ok(m.result)
  }
  const kirim = (method, params = {}, sessionId) => new Promise((ok, gagal) => { tunggu.set(++id, [ok, gagal]); ws.send(JSON.stringify({ id, method, params, sessionId })) })
  const { targetId } = await kirim('Target.createTarget', { url })
  const { sessionId } = await kirim('Target.attachToTarget', { targetId, flatten: true })
  const cdp = (method, params) => kirim(method, params, sessionId)
  return {
    cdp,
    async js(expression) {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    },
    async tutup() {
      const mati = new Promise(r => proses.on('exit', r))
      await kirim('Browser.close').catch(() => {})
      await mati
      try { rmSync(profil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch (err) { /* berkas sementara */ }
    }
  }
}
