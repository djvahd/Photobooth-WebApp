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

## Round 11-20 (2026-12-22)

| Round | Masalah | Bukti |
|---|---|---|
| 11 | Upload atau cetak menggantung saat balasan server macet di tengah | `tests/api.test.mjs` |
| 12 | Foto menutupi tombol Simpan untuk frame 6 foto di 1024x768 | dicoba di browser |
| 13 | Pesan admin dan form login tertutup dialog | dicoba di browser |
| 14 | Pairing atau login baru terhapus oleh balasan request lama | `tests/api.test.mjs` |
| 15 | Foto di layar review hilang saat akses kiosk dicabut | dicoba di browser |
| 16 | Antrean offline besar dimuat utuh ke memori; data rusak menahan sesi lain | `tests/uploader.test.mjs` |
| 17 | Job cetak macet, laporan tertunda, status stasiun terlambat, riwayat di atas 500 job | `tests/printer.test.mjs`, `tests/gas.test.js` |
| 18 | Editor frame: file tidak terbaca, layar HP, perubahan terbuang tanpa konfirmasi | dicoba di browser |
| 19 | Kiosk bisa diputus tamu; jalan darurat saat login terkunci | `tests/gas.test.js` |
| 20 | Pemeriksaan penuh; memperbaiki efek samping round 16-18 | keempat berkas tes, browser |

Pemeriksaan penuh tanpa temuan berdampak: 0 dari 3 berturut-turut.

## Antrean berikutnya
1. Refresh atau tab crash sebelum Simpan menghilangkan foto tamu.
2. PNG frame yang terpotong diterima dan langsung aktif di kiosk.
3. Membatalkan job yang gambarnya sedang dimuat tidak menghentikan cetak.
4. Sesi admin berakhir saat editor terbuka: perubahan frame hilang (sudah diberi tahu, belum dipulihkan).
5. Layar pairing tidak menyebut ada foto yang menunggu dikirim.
6. Pratinjau kamera di kiosk tegak lebih sempit daripada hasil foto.
7. Foto review terlalu kecil di kiosk tegak dan HP.
8. "Cetak ulang" pada daftar yang belum segar bisa mencetak foto yang sudah selesai.
9. Kecil: status riwayat cetak berbahasa Inggris, kontras badge, tabel antrean di HP, pesan halaman download, file yatim di Drive.

Keputusan pemilik (2026-12-22), kerjakan di round 21:
- Tamu menekan Simpan: foto disimpan dan ikut cetak otomatis.
- Waktu review habis: foto disimpan, tidak dicetak otomatis; operator bisa mencetak dari admin.
- Tombol Batal baru: sesi dibuang, tidak disimpan.
- Layar review menjelaskan bahwa Simpan diperlukan untuk mencetak.

## Belum teruji
Kamera dan printer asli, Google Apps Script asli, Safari/iPhone, gambar dari Google Drive, dua laptop sebagai stasiun cetak.
