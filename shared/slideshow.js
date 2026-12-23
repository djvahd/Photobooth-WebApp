// Thumbnail bergantian seperti GIF: foto-foto sesi tampil bergantian (crossfade).
// Gambar diisi object-fit: cover (lihat .slideshow di admin.css), jadi tidak gepeng.
//
// Semua kartu mengikuti satu ketukan, jadi fotonya berganti bersamaan.
// Hemat koneksi: hanya foto pertama yang dimuat; sisanya baru dimuat dan
// diputar saat kartu terlihat di layar, dan berhenti saat keluar layar.
const INTERVAL_MS = 1200

const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const playing = new Set() // fungsi show() milik kartu yang sedang terlihat
let timer = null
let beat = 0

function play(show) {
  playing.add(show)
  show(beat) // kartu yang baru terlihat langsung menyamakan diri
  if (!timer) timer = setInterval(() => { beat++; playing.forEach(fn => fn(beat)) }, INTERVAL_MS)
}

function pause(show) {
  playing.delete(show)
  if (playing.size) return
  clearInterval(timer)
  timer = null
}

function makeImage(src) {
  const img = document.createElement('img')
  img.alt = ''
  img.decoding = 'async'
  img.referrerPolicy = 'no-referrer'
  img.src = src
  return img
}

export function slideshow(urls) {
  const box = document.createElement('div')
  box.className = 'slideshow'

  const first = makeImage(urls[0])
  first.classList.add('is-active')
  box.append(first)
  if (urls.length < 2 || reducedMotion) return box

  let imgs = [first]
  let active = first

  const show = n => {
    const next = imgs[n % imgs.length]
    // belum selesai dimuat atau gagal: foto sebelumnya tetap tampil, jangan sampai kartunya kosong
    if (next === active || !next.complete || !next.naturalWidth) return
    active.classList.remove('is-active')
    next.classList.add('is-active')
    active = next
  }

  const observer = new IntersectionObserver(entries => {
    if (!entries[entries.length - 1].isIntersecting) return pause(show)
    if (imgs.length === 1) {
      // foto lain baru ikut dimuat setelah kartu terlihat
      imgs = imgs.concat(urls.slice(1).map(makeImage))
      box.append(...imgs.slice(1))
    }
    play(show)
  })
  observer.observe(box)

  return box
}
