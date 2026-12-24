// Pilihan "Foto biasa" atau "Live photo" di halaman unduh. Sesi tanpa live photo tidak menampilkan apa pun.
import { icon } from '../shared/icon.js'
import { loadLiveVideo } from '../shared/live-video.js'

const $ = id => document.getElementById(id)

// cards: [{ media, link, file }] per foto
// → { update(videos, pending) } dipanggil lagi saat ada live photo yang menyusul
export function setupLive(token, cards) {
  let live = false
  let videos = []
  let loading = false
  let stopped = false
  const players = [] // <video> per foto, atau 'gagal'

  function draw() {
    $('live-bar').hidden = !videos.some(Boolean)
    $('show-photo').setAttribute('aria-pressed', String(!live))
    $('show-live').setAttribute('aria-pressed', String(live))
    let failed = false
    cards.forEach(({ media, link, file }, i) => {
      const on = live && !!videos[i]
      const player = players[i]
      const playing = on && player && player !== 'gagal'
      if (on && player === 'gagal') failed = true
      media.classList.toggle('is-loading', on && !player)
      const [img] = media.children
      img.hidden = playing
      if (playing && player.parentNode !== media) {
        media.append(player)
        player.play().catch(() => { player.controls = true })
      }
      if (!playing && player && player !== 'gagal') player.remove()
      link.href = on ? videos[i].download : file.download
      link.replaceChildren(icon('download-simple'), on ? ` Live ${i + 1}` : ` Foto ${i + 1}`)
    })
    $('live-error').hidden = !failed
  }

  // satu per satu: videonya lewat backend, dan tamu biasanya memakai kuota HP
  async function load() {
    if (loading) return
    loading = true
    for (let i = 0; i < cards.length; i++) {
      if (!live || stopped) break
      if (!videos[i] || players[i]) continue
      try {
        players[i] = await loadLiveVideo(token, i)
      } catch (err) {
        console.warn(`Live photo ${i + 1} tidak bisa diputar:`, err)
        players[i] = 'gagal'
      }
      if (!stopped) draw()
    }
    loading = false
  }

  function choose(next) {
    live = next
    if (live) players.forEach((p, i) => { if (p === 'gagal') players[i] = null }) // ketuk lagi = coba lagi
    draw()
    if (live) load()
  }
  $('show-photo').onclick = () => choose(false)
  $('show-live').onclick = () => choose(true)

  return {
    update(list, pending) {
      videos = list
      $('live-pending').hidden = !pending
      draw()
      if (live) load()
    },
    stop() { stopped = true }
  }
}
