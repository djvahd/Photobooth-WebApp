// Foto mana yang tampil bersama dalam satu layar.
const MAX = 6

// photos: [{ id, aspect, last }] urut terbaru dulu; last = giliran terakhir tampil (0 = belum pernah).
// width dan gap memakai satuan tinggi layar. → id yang tampil: yang belum pernah atau paling lama tidak tampil didahulukan
export function pickPage(photos, width, gap) {
  const queue = photos.map((p, i) => ({ ...p, i })).sort((a, b) => a.last - b.last || a.i - b.i)
  const page = []
  let used = 0
  for (const p of queue) {
    const next = used + p.aspect + (page.length ? gap : 0)
    if (page.length && next > width) continue
    page.push(p.id)
    used = next
    if (page.length === MAX) break
  }
  return page
}
