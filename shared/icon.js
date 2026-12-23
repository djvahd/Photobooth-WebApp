// Ikon garis dari icons.svg, untuk tombol yang dibuat lewat JS.
const SPRITE = new URL('./icons.svg', import.meta.url).href

export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use')
  svg.setAttribute('class', 'icon')
  svg.setAttribute('aria-hidden', 'true')
  use.setAttribute('href', `${SPRITE}#${name}`)
  svg.append(use)
  return svg
}
