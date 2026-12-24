// Setiap teks yang dilihat tamu harus punya terjemahan Inggris di shared/i18n.js.
import fs from 'node:fs'
import { translate } from '../shared/i18n.js'

let failed = 0
let total = 0
const check = (ok, name) => {
  total++
  if (!ok) { failed++; console.log(`FAIL ${name}`) }
}
const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\r\n/g, '\n')
const hasWords = text => /[A-Za-zÀ-ÿ]{2}/.test(text)

/* HTML: teks dan atribut yang tampil; bagian petugas dan yang ditandai translate="no" dilewati */
const cut = (html, id) => {
  const start = html.search(new RegExp(`<(section|dialog|p)[^>]*id="${id}"`))
  if (start < 0) throw new Error(`#${id} tidak ditemukan`)
  const tag = html.slice(start).match(/^<(\w+)/)[1]
  return html.slice(0, start) + html.slice(html.indexOf(`</${tag}>`, start))
}
function visibleTexts(html) {
  const body = html.slice(html.indexOf('<body')).replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<(\w+)[^>]*translate="no"[^>]*>[\s\S]*?<\/\1>/g, '')
  const attributes = [...body.matchAll(/\s(?:aria-label|alt|title|placeholder)="([^"]+)"/g)].map(m => m[1])
  return [...body.replace(/<[^>]+>/g, '\u0000').split('\u0000'), ...attributes]
    .map(text => text.replace(/&amp;/g, '&').trim()).filter(hasWords)
}
const kioskHtml = ['preview-note', 'screen-pair', 'pin-dialog', 'settings'].reduce(cut, read('kiosk/index.html'))
for (const text of visibleTexts(kioskHtml).filter(text => !text.includes('(petugas)'))) check(translate(text) !== null, `kiosk/index.html: ${text}`)
for (const text of visibleTexts(read('download/index.html'))) check(translate(text) !== null, `download/index.html: ${text}`)

/* JS: kalimat yang dipasang ke layar */
const strings = code => [...code.replace(/^\s*(\/\/|\*|\/\*).*$/gm, '').matchAll(/'((?:[^'\\\n]|\\.)*)'/g)].map(m => m[1])
// bukan teks tamu: awalan tanggal (diuji sebagai pola), label tombol bahasa, dan label batas waktu di pesan error
const SKIP = ['Diambil ', 'Bahasa Indonesia', 'English', 'Memutar live photo', 'Merekam', 'Menyimpan rekaman']
const sentence = text => /^[A-Z][a-z]+( |…|$)/.test(text) && !SKIP.includes(text)
for (const file of ['download/download.js', 'download/share.js', 'download/live.js', 'download/story.js']) {
  if (!fs.existsSync(new URL('../' + file, import.meta.url))) continue
  const code = read(file).split('\n').filter(line => !/console\.|new Error\(|import |font|addEventListener|key ===/.test(line)).join('\n')
  for (const text of strings(code).filter(sentence)) check(translate(text) !== null, `${file}: ${text}`)
}
const app = read('kiosk/js/app.js')
for (const [, text] of app.matchAll(/reviewError\('([^']+)'\)/g)) check(translate(text) !== null, `reviewError: ${text}`)
const doneNote = app.slice(app.indexOf('async function renderDoneNote'), app.indexOf('function renderStatus'))
for (const text of strings(doneNote).filter(sentence)) check(translate(text) !== null, `done-note: ${text}`)
const camera = read('kiosk/js/camera.js')
for (const [, text] of camera.matchAll(/return '([A-Z][^']+)'/g)) check(translate(text) !== null, `camera.js: ${text}`)
for (const file of ['kiosk/js/looks.js', 'kiosk/js/decor.js']) {
  for (const [, name] of read(file).matchAll(/\bname: '([^']+)'/g)) check(translate(name) !== null, `${file}: ${name}`)
}
for (const [, name] of read('kiosk/js/decor.js').matchAll(/\['([A-Z][^']+)', '#/g)) check(translate(`Pena ${name.toLowerCase()}`) !== null, `pena: ${name}`)

/* pola berangka, spasi, dan teks yang tidak dikenal */
check(translate('Foto 2 dari 4') === 'Photo 2 of 4', 'pola foto')
check(translate('Diambil 24 December 2026') === 'Taken on 24 December 2026', 'pola tanggal')
check(translate('Ulangi foto 3') === 'Retake photo 3', 'pola ulangi')
check(translate('1 foto') === '1 photo' && translate('3 foto') === '3 photos', 'jumlah foto')
check(translate('\n  Simpan\n ') === 'Save', 'spasi di sekitar teks diabaikan')
check(translate('Nama acara bebas') === null, 'teks di luar kamus dibiarkan')
check(translate('constructor') === null, 'nama bawaan objek bukan terjemahan')

console.log(`${total - failed}/${total} lolos`)
if (failed) process.exit(1)
