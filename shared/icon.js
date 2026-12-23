// Ikon garis dari icons.svg. Dimuat sekali lalu ditanam di halaman, supaya ikon pada
// tombol yang dibuat belakangan tetap tampil saat internet putus.
const SPRITE = new URL('./icons.svg', import.meta.url).href
const PREFIX = 'ikon-'
let embedded = false

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', embedded ? `#${PREFIX}${name}` : `${SPRITE}#${name}`)
  svg.append(use)
  return svg
}

async function embed() {
  const res = await fetch(SPRITE)
  if (!res.ok) return
  const sprite = new DOMParser().parseFromString(await res.text(), 'image/svg+xml').documentElement
  if (sprite.nodeName !== 'svg') return
  sprite.querySelectorAll('symbol').forEach(s => { s.id = PREFIX + s.id })
  sprite.setAttribute('aria-hidden', 'true')
  sprite.style.display = 'none'
  document.body.append(sprite)
  embedded = true
  document.querySelectorAll('.icon use').forEach(use => {
    use.setAttribute('href', `#${PREFIX}${use.getAttribute('href').split('#')[1]}`)
  })
}

// gagal → ikon tetap diambil langsung dari berkasnya
if (typeof DOMParser !== 'undefined') embed().catch(() => {})
