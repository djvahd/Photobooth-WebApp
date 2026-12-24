// Layar pembuka (#preloader di tiap halaman). Kalau skripnya gagal jalan, CSS-nya menghilangkannya sendiri (shared/tokens.css).
export function hidePreloader() {
  const box = document.getElementById('preloader')
  if (!box || box.classList.contains('is-done')) return
  box.classList.add('is-done')
  setTimeout(() => box.remove(), 400) // setelah efek pudarnya selesai
}
