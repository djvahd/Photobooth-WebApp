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

## Round 21-30 (2026-12-23)

| Round | Masalah | Bukti |
|---|---|---|
| 21 | Tamu tidak bisa membuang sesi; sesi yang ditinggal ikut tercetak | `tests/gas.test.js`, `tests/uploader.test.mjs`, browser |
| 22 | Refresh atau crash sebelum Simpan menghilangkan foto | `tests/draft.test.mjs`, browser |
| 23 | Tidak ada cara mematikan semua fitur cetak saat acara tanpa printer | `tests/gas.test.js`, browser |
| 24 | Kamera kiosk tidak bisa dipilih; pratinjau berbeda dari hasil foto | `tests/camera.test.mjs`, browser |
| 25 | Tema acara: penyimpanan, aktivasi, salinan per sesi | `tests/gas.test.js` |
| 26 | Tema acara: editor di admin | `tests/theme.test.mjs`, browser |
| 27 | Tema acara: kiosk, halaman unduh, login | `tests/uploader.test.mjs`, browser |
| 28 | Job yang dibatalkan saat gambar dimuat tetap tercetak; aksi dari daftar antrean yang basi | `tests/printer.test.mjs` |
| 29 | PNG frame terpotong diterima | `tests/gas.test.js` |
| 30 | Pemeriksaan bagian yang berubah: tema baru sempat memakai frame lama, saklar cetak tidak sinkron antar tab, tampilan HP dan kiosk tegak | ketujuh berkas tes, browser |

Pemeriksaan penuh tanpa temuan berdampak: 0 dari 3 berturut-turut.

## Antrean berikutnya
1. Sesi admin berakhir saat editor terbuka: perubahan frame hilang (sudah diberi tahu, belum dipulihkan).
2. Layar pairing tidak menyebut ada foto yang menunggu dikirim.
3. Frame milik tema aktif bisa dimatikan atau dihapus tanpa peringatan saat itu juga (banner admin menyusul).
4. Kecil: status riwayat cetak berbahasa Inggris, kontras badge, tabel antrean di HP, pesan halaman download, file yatim di Drive.

## Keputusan
Pemilik (2026-12-22):
- Simpan: foto disimpan dan ikut cetak otomatis. Waktu review habis: disimpan tanpa cetak otomatis. Batal: sesi dibuang.

Dipilih saat pengerjaan round 21-30:
- Pengaturan kiosk dibuka dengan tekan lama 5 detik.
- Foto mentah dipotong sesuai rasio kotak frame, supaya sama dengan pratinjau.
- Tema berganti hanya di layar awal, bersama daftar frame-nya. Sesi menyimpan salinan tema, jadi QR lama tidak berubah.
- Logo tema lama tidak dihapus dari Drive karena masih dipakai sesi lama.
- Pemeriksaan terakhir sebelum mencetak gagal karena internet putus: tetap dicetak.

## Belum teruji
Kamera dan printer asli, fitur round 21-30 di Google Apps Script dan Drive asli (termasuk logo transparan), Safari/iPhone, layar sentuh asli, kamera yang dipasang miring (tidak ada rotasi), dua laptop sebagai stasiun cetak.
