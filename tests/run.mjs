// Menjalankan semua berkas tes bersamaan. Jalankan: npm test
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const FILES = ['gas.test.js', 'acara.test.js', 'uploader.test.mjs', 'api.test.mjs', 'printer.test.mjs', 'draft.test.mjs', 'camera.test.mjs', 'theme.test.mjs', 'looks.test.mjs', 'styles.test.mjs', 'decor.test.mjs', 'compose.test.mjs', 'offline.test.mjs', 'storage.test.mjs', 'load.test.js', 'admin.test.mjs', 'pin.test.mjs', 'slideshow.test.mjs', 'sound.test.mjs', 'preview.test.mjs', 'templates.test.mjs', 'story.test.mjs', 'gif.test.mjs', 'i18n.test.mjs']
const codes = await Promise.all(FILES.map(file => new Promise(resolve => {
  const child = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', fileURLToPath(new URL(file, import.meta.url))])
  let out = ''
  child.stdout.on('data', d => { out += d })
  child.stderr.on('data', d => { out += d })
  child.on('close', code => { console.log(`== ${file}\n${out}`); resolve(code) })
})))
process.exit(codes.every(c => c === 0) ? 0 : 1)
