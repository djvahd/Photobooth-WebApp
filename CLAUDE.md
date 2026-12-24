# Photobooth WebApp

Photobooth berbasis browser: tamu berfoto di kiosk, foto masuk Google Drive, tamu mengunduh lewat QR.
JavaScript ES modules tanpa framework dan tanpa dependensi npm. `npm run build` hanya menyalin halaman publik untuk Cloudflare. Cara pakai dan deploy ada di `README.md`.

## Peta
- `kiosk/`: halaman tamu. Offline-first: sesi disimpan ke IndexedDB (`db.js`), lalu dikirim `uploader.js`. Berkas baru yang dipakai kiosk harus masuk `files.json` (salinan offline, `sw.js`).
- `admin/`: SPA operator (sesi, antrean cetak, perangkat, frame). `printer.js` = stasiun cetak.
- `download/`: halaman unduh tamu; token ada di hash URL.
- `galeri/`: layar besar di acara, hanya foto yang disetujui tamu; kunci ada di hash URL.
- `gas/`: backend Google Apps Script. Semua action dan level aksesnya ada di `Router.js`.
- `shared/`: klien API, konfigurasi, token desain. `docs/legacy-gas/`: arsip, jangan diubah.

Peta kode: `python -m graphify query "<istilah>"` (graph lokal di `graphify-out/`). Setelah mengubah kode: `python -m graphify update .`.

## Aturan
- Kontrak API berubah berarti `gas/Router.js`, pemanggil di frontend, dan `tests/gas.test.js` ikut berubah.
- Frontend rilis terpisah dari backend, jadi perubahan API harus tetap menerima klien versi lama.
- `createSession` dan `uploadFile` harus aman diulang. Data di IndexedDB baru boleh dihapus setelah server mengonfirmasi.
- Request ke GAS memakai `text/plain`; `application/json` memicu preflight yang tidak didukung.
- Jangan catat atau tampilkan token dan password. Teks dari server/pengguna masuk DOM lewat `textContent`, bukan `innerHTML`.
- Repo ini publik. Cloudflare Pages hanya menerbitkan folder yang disalin `cloudflare/build.mjs`; redirect ada di `cloudflare/_redirects`. File internal baru di root harus ditambahkan ke `.vercelignore`.
- Teks UI dan komentar berbahasa Indonesia.

## Verifikasi
- `npm test` menguji backend dan antrean upload dengan layanan Google tiruan.
- `npm run dev` menjalankan semua halaman di `http://localhost:4173` dengan backend dan kamera tiruan. Kredensial tes dan simulasi gangguan: lihat komentar di `tests/dev-server.js`.
- Jangan menguji ke `API_URL` di `shared/config.js`: itu backend live.

## Alur improvement
- Satu round = satu masalah: buktikan, perbaiki, tes, `qa` bila perilaku frontend berubah, `reviewer`, commit, catat di `docs/improvement-log.md`.
- Prioritas: foto hilang, keamanan, alur macet, cetak, kecepatan, tampilan, kerapian.
- Gagal dua kali: batalkan perubahan dan catat alasannya.
- Berhenti setiap 10 round untuk pemeriksaan pemilik. Selesai bila 3 pemeriksaan penuh berturut-turut nihil temuan berdampak, atau di round 100.
- Merge ke `main`, `gas:push`, dan deploy hanya atas izin pemilik.
