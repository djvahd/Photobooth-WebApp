# Catatan improvement

Satu round = satu masalah. Pemeriksaan pemilik setiap 10 round. Aturan lengkap: `CLAUDE.md`.
Temuan keamanan yang masih terbuka tidak ditulis di sini karena repo ini publik.

## Round 1-10 (2026-12-22)

| Round | Masalah | Bukti |
|---|---|---|
| 1 | Tes tanggal kedaluwarsa; belum ada CI dan aturan agent | `npm test` |
| 2 | Audit kode, daftar masalah | - |
| 3 | Halaman tidak bisa dicoba tanpa backend live | `npm run dev` |
| 4 | Satu sesi bermasalah menahan semua upload | `tests/uploader.test.mjs` |
| 5 | Sesi lama ditolak setelah kiosk di-pairing ulang | `tests/uploader.test.mjs` |
| 6 | Gagal menyimpan sesi tanpa pesan ke tamu | dicoba di browser |
| 7 | Layar kiosk macet saat kamera atau frame gagal | dicoba di browser |
| 8 | Cetak otomatis terlewat saat server sibuk | `tests/gas.test.js` |
| 9 | Foto tercetak ganda | `tests/gas.test.js`, browser |
| 10 | Pemeriksaan penuh; tulisan Sheets bisa saling menimpa, foto dihapus sebelum server lengkap | kedua berkas tes |

Pemeriksaan penuh tanpa temuan berdampak: 0 dari 3 berturut-turut.

## Antrean berikutnya
1. Timeout API tidak berlaku saat balasan macet di tengah, sehingga upload atau cetak bisa berhenti.
2. Review 5-6 foto menutupi tombol Simpan di layar 1024x768.
3. Pesan admin dan form login tertutup dialog yang sedang terbuka.
4. Pairing baru bisa terhapus oleh balasan request lama.
5. Foto di layar review hilang saat akses kiosk dicabut.
6. Antrean offline yang besar dimuat utuh ke memori.
7. Pemulihan job cetak saat dua stasiun aktif dan salah satunya terputus lama.
8. Status stasiun cetak terlambat berubah setelah dimatikan.
9. PNG frame rusak gagal tanpa pesan; editor frame melebar di HP.
10. Pratinjau kamera di kiosk tegak lebih sempit daripada hasil foto.
11. Kecil: riwayat cetak di atas 500 job, tombol Ulangi, kontras badge, teks dialog batal, konfirmasi tutup editor, pesan halaman download.

## Belum teruji
Kamera dan printer asli, Google Apps Script asli, Safari/iPhone, gambar dari Google Drive.
