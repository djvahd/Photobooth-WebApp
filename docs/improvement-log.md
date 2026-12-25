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

## Round 31-40 (selesai 2026-12-23)

| Round | Masalah | Bukti |
|---|---|---|
| 31-32 | Tampilan baru kiosk. Percobaan satu layar untuk memilih frame dan memotret dibatalkan atas koreksi pemilik: alur lama tetap, hanya gaya visualnya yang baru | browser |
| 33 | Belum ada filter; pratinjau, hasil akhir, dan cetak harus memakai hitungan yang sama | `tests/looks.test.mjs`, browser |
| 34 | Tamu belum bisa memilih filter di layar foto dan review | `tests/looks.test.mjs`, `tests/draft.test.mjs`, browser |
| 35 | Belum ada gaya siap pakai: strip, 4-cut Korea, koran, struk, polaroid, minimalis | `tests/styles.test.mjs`, browser |
| 36 | Operator belum bisa memilih filter dan gaya per tema | `tests/gas.test.js`, browser |
| 37 | Efek fish eye | `tests/looks.test.mjs`, browser |
| 38 | Percobaan Live Frame, tanpa mengubah aplikasi. MP4 H.264 3 detik: 185 KB (lebar 540) sampai 660 KB (lebar 720), tambahan proses sekitar 3 detik, 1,2 ms per gambar di laptop 12 inti. Belum terbukti: pemutaran di iPhone, tablet lambat, lama upload ke Drive | diukur di browser, kamera tiruan |
| 39 | Tamu belum bisa menghias hasil foto dengan stiker dan coretan | `tests/decor.test.mjs`, browser |
| 40 | Pemeriksaan akhir: hiasan yang gagal bisa menghilangkan foto, hasil lama terbuang saat penyusunan ulang gagal, hiasan hilang saat refresh, Urungkan salah sasaran, tombol mulai menutupi wajah saat memilih filter | `tests/compose.test.mjs`, browser |

## Round 41-50 (selesai 2026-12-23)

| Round | Masalah | Bukti |
|---|---|---|
| 41 | Layar pairing tidak menyebut foto yang menunggu dikirim; penolakan lama bisa memutus kiosk yang baru dihubungkan ulang | `tests/uploader.test.mjs`, browser |
| 42 | Perubahan di editor frame dan tema hilang saat sesi admin berakhir | browser |
| 43 | Internet putus: foto aman, tapi layar QR tetap menulis "sedang diunggah", dan satu-satunya frame yang gagal dimuat berakhir tanpa jalan keluar | browser, simulasi gangguan |
| 44 | Mematikan atau menghapus frame milik tema aktif tidak memberi peringatan saat itu juga | browser |
| 45 | Riwayat cetak di detail sesi berbahasa Inggris; tabel antrean harus digeser di HP | browser |
| 46 | Tombol Ulangi menutupi foto kecil di review | diukur di browser |
| 47 | Halaman unduh: tombol foto 39 px, pesan menunggu, offline, dan gagal sulit dibedakan. Link tidak pernah kedaluwarsa, jadi pesan itu tidak dibuat | browser |
| 48 | Kontras badge dan status admin 3,7:1; sekarang minimal 5,5:1 di kedua mode | diukur di browser |
| 49 | Font Google yang tidak menjawab membuat layar kosong terus; sekarang tampil dalam 124 ms. Buka kiosk lokal 196 → 108 ms, jaringan 150 ms 1236 → 1160 ms. Simpan sampai QR 30 ms, tidak diubah | Chrome headless |
| 50 | Pemeriksaan bagian yang berubah: satu sesi yang gagal membuat semua tamu melihat "belum terkirim", editor frame bisa kosong setelah login ulang, daftar frame lama bisa menimpa yang baru | `tests/uploader.test.mjs`, browser |

## Round 51-60 (selesai 2026-12-23)

| Round | Masalah | Bukti |
|---|---|---|
| 51 | Kiosk tidak terbuka saat internet mati total. Sekarang satu salinan utuh disimpan di perangkat; versi baru dipakai saat halaman dibuka lagi. Waktu buka saat online tetap sama (jaringan 150 ms: 1012 dan 1028 ms) | `tests/offline.test.mjs`, Chrome headless dengan server mati |
| 52 | Penyimpanan hampir penuh baru ketahuan saat foto gagal disimpan. Chrome melaporkan kuota tetap 10 GB walau ruangnya habis, jadi kiosk juga mencoba menulis 50 MB di layar awal | `tests/storage.test.mjs`, Chrome headless dengan kuota dibatasi |
| 53 | Foto sesi yang terus gagal terkirim tidak bisa diambil dari kiosk; sekarang disalin ke satu file ZIP, antrean tidak berubah | `tests/storage.test.mjs`, ZIP dibuka dengan program lain |
| 54 | Mencoba lagi upload yang gagal harus mendatangi kiosk | `tests/gas.test.js`, `tests/uploader.test.mjs` |
| 55 | Editor setelah login ulang dan peringatan frame tema aktif belum punya tes otomatis | `tests/admin.test.mjs`, juga dicek gagal saat fiturnya dirusak |
| 56 | Beban 500 sesi: `getStatus` 10.033 → 1.021 sel per panggilan. Heartbeat 8, `uploadFile` 1.028-1.528, `getDownload` 514 lalu 0 (cache): sudah hemat, tidak diubah | `tests/load.test.js` |
| 57 | File yatim di Drive tidak terlihat; fungsi `laporanFileYatim` membuat daftarnya tanpa menghapus | `tests/gas.test.js` |
| 58 | Belum ada panduan uji perangkat asli | `docs/uji-perangkat.md` |
| 59 | Simpanan admin kedua menimpa frame atau tema tanpa peringatan | `tests/gas.test.js`, `tests/admin.test.mjs` |
| 60 | Pemeriksaan bagian yang berubah: "Timpa" bisa memasang kotak foto ke PNG milik admin lain, koneksi IndexedDB yang ditutup browser tidak dibuka lagi, chip penyimpanan terlambat, layar QR sesi yang gagal menulis "sedang diunggah" | semua berkas tes, browser |

## Round 61-70 (selesai 2026-12-23)

| Round | Masalah | Bukti |
|---|---|---|
| 61 | Antrean cetak dan daftar sesi membaca 10.013 sel per panggilan pada 500 sesi. Sekarang antrean 2.421, antrean kosong 1.500, daftar sesi 1.975, detail sesi 1.021. Isi jawaban dibandingkan dengan isi tabel | `tests/load.test.js` |
| 62 | Kiosk yang belum terhubung atau dicabut tidak punya jalan menyalin foto yang belum terkirim; sekarang ada tombolnya di layar pairing | browser |
| 63 | Penyimpanan gagal saat tamu menekan Simpan: petugas bisa menyalin foto sesi itu ke file dari layar review, tanpa QR | `tests/storage.test.mjs`, browser |
| 64 | Sesi yang tertahan tidak bisa dicari di admin; sekarang ada saringan "Belum lengkap" dengan nama kiosk, waktu berkas terakhir, dan foto yang kurang | `tests/gas.test.js`, `tests/admin.test.mjs` |
| 65 | Mengambil semua foto satu acara: admin membuka folder Drive per tanggal, lalu mengunduhnya dari Drive. Folder tetap privat | `tests/gas.test.js`, browser |
| 66 | Kanvas yang gagal memberi gambar kosong tanpa error, lalu server menolak sesinya selamanya. Sekarang dianggap gagal; kalau foto sama sekali tidak bisa digabung, foto pertama jadi hasil akhir dan semua foto tetap terkirim | `tests/compose.test.mjs`, browser |
| 67 | Pencarian sesi yang dijawab terlambat menimpa hasil yang baru, dan sesi baru membuat kartu ganda di halaman berikutnya | `tests/admin.test.mjs` |
| 68 | Isi salinan migrasi belum pernah dibandingkan; fungsi `laporanMigrasi` membuat daftarnya tanpa mengubah apa pun | `tests/gas.test.js` |
| 69 | Gambar yang sekali gagal dimuat langsung menandai cetaknya gagal; sekarang diminta lagi sampai dua kali sebelum ada yang dicetak | `tests/printer.test.mjs`, browser |
| 70 | Pemeriksaan bagian yang berubah: "Muat lebih banyak" membatalkan pencarian yang ditunggu, daftar sesi menunggu nama kiosk, saringan "Belum lengkap" tidak menyebut batas 200 sesi, layar hias terbuka di atas foto mentah, dan teks hitung mundur yang salah saat penyimpanan gagal | semua berkas tes, browser |

Rencana semula round 66 (PIN pengaturan kiosk), 67 (admin menghapus sesi), dan 69 (hasil uji perangkat) diganti karena keputusan atau datanya belum ada. Dua yang pertama kemudian disetujui pemilik dan dikerjakan di bawah ini.

## Round 71-72 (2026-12-24)

| Round | Masalah | Bukti |
|---|---|---|
| 71 | Admin tidak bisa menghapus sesi atas permintaan tamu. Sekarang link tamu langsung mati (termasuk yang ada di cache), izin publik file dicabut, foldernya masuk sampah Drive, cetakannya dibatalkan, dan kiosk tidak mengirimnya lagi | `tests/gas.test.js`, `tests/uploader.test.mjs`, `tests/admin.test.mjs`, browser |
| 72 | Pengaturan kiosk dan salin foto di layar pairing terbuka untuk siapa saja; sekarang bisa dikunci PIN yang diatur dari admin dan berlaku saat offline | `tests/pin.test.mjs`, browser |

## Round 73-80 (2026-12-24)

| Round | Masalah | Bukti |
|---|---|---|
| 73 | Di HP, 4 dari 6 menu admin berada di luar layar 375 px. Sekarang ada menu bawah: Sesi, Print, Perangkat, dan Lainnya. Jumlah antrean tetap terlihat, dan Print hilang kalau printer dimatikan | `tests/admin.test.mjs`, browser |
| 74 | Status dan peringatan hanya teks. Sekarang berupa link ke halaman yang mengaturnya, dan fokus keyboard tidak hilang saat status dimuat ulang tiap 15 detik | `tests/admin.test.mjs`, browser |
| 75 | Foto pertama di Sesi foto baru mulai di 504 px (522 px dengan peringatan). Sekarang 338 px dengan peringatan, tanpa membuang tombol | diukur di browser, 375x812 |
| 76 | Tidak ada satu tempat untuk memeriksa kesiapan acara. Menu **Siapkan acara** menampilkan keadaan tema, frame, printer, PIN, dan kiosk, masing-masing dengan link ke halamannya | `tests/admin.test.mjs`, browser |
| 77 | Percobaan live photo, belum masuk alur tamu. Rinciannya di bawah | Chrome headless, `percobaan/live-photo/` |
| 78 | Percobaan AR foto cetak, belum masuk alur tamu. Rinciannya di bawah | Chrome headless, `percobaan/ar-cetak/` |
| 79 | Foto bergantian di kartu sesi admin berganti bersamaan di semua kartu, dan foto yang gagal dimuat tidak membuat kartu kosong | `tests/slideshow.test.mjs`, browser |
| 80 | Pemeriksaan bagian yang berubah: petunjuk printer di panduan salah saat cetak otomatis mati, satu kiosk mati tetap dihitung siap, panduan macet di "Memuat" saat status gagal, ketukan di luar menu Lainnya ikut membuka kartu sesi, dan fokus keyboard hilang di beberapa keadaan. Semua diperbaiki, juga Pengaturan yang bergeser ke samping di layar 320 px | reviewer, qa, `tests/admin.test.mjs`, browser |

**Live photo (77).** Kamera tiruan 1080p, laptop 12 inti, MP4 H.264 tanpa suara, 3 detik per jepretan:

| | Tanpa rekaman | Lebar 540 | Lebar 720 |
|---|---|---|---|
| Ukuran | - | sekitar 355 KB | 680-770 KB |
| Menyelesaikan file, CPU penuh / 1/6 | - | 5 / 23 ms | 10 / 19 ms |
| Hitung mundur meleset, CPU penuh / 1/6 | 13 / 25 ms | 11 / 21 ms | 10 / 30 ms |
| Jeda gambar di atas 50 ms | 1 | 0 | 0 |

Hitung mundur dan jepretan tidak tersendat. Usulan: lebar 540, karena di lebar 720 perekam sempat hanya menyimpan 71 dari sekitar 90 gambar. Filenya berupa MP4 terfragmentasi; pemutaran dan penyimpanannya di iPhone belum terbukti.

**AR foto cetak (78).** MindAR 1.2.5, gambar kamera tiruan 1280x720 dengan letak foto yang sudah diketahui, GPU laptop. Bukan HP sungguhan:

| | Hasil |
|---|---|
| Unduhan pustaka | 373 KB terkompresi (2,2 MB asli) |
| Mengolah satu foto menjadi data pengenal | 5,5-8,4 detik di laptop, 14 detik di CPU 1/4 |
| Data pengenal per sesi | 345-690 KB |
| Menyiapkan pelacak | 1,4-2,8 detik |
| Dikenali di cahaya biasa, miring 40 derajat, diputar, atau jauh | 0,2-0,5 detik, meleset 1-9 px (foto tunggal miring: 21 px) |
| Redup (cahaya 30%) | dikenali 0,2-0,5 detik, meleset 4-20 px |
| Sangat redup (12%) | tidak pernah dikenali |
| Pantulan menutup 15% atau 35% foto | dikenali; satu dari empat pengukuran 35% menempel di tempat yang salah (261 px) |

Kesimpulan sementara: layak dilanjutkan ke uji HP (`docs/uji-live-photo-ar.md`). Mengolah foto terlalu lama kalau dikerjakan HP tamu, jadi sebaiknya dikerjakan kiosk saat menganggur dan datanya ikut dikirim. Satu pengukuran di CPU 1/6 dibuang karena skrip ukurnya sendiri membebani CPU. Letak video memakai kotak foto di frame, jadi video per jepretan cukup, tanpa digabung dulu.

Pemeriksaan penuh tanpa temuan berdampak: 0 dari 3 berturut-turut.

## Round 81-90 (2026-12-24)

Keputusan pemilik: live photo masuk alur tamu dan menyala secara bawaan. AR belum untuk tamu.

| Round | Masalah | Bukti |
|---|---|---|
| 81 | Backend hanya menerima JPEG dan PNG. Sekarang menerima satu MP4 per foto (maksimal 4 MB, susunan berkasnya diperiksa) tanpa mengubah status sesi atau membuat cetakan. Kolom Sheets baru `videos` di ujung | `tests/gas.test.js` |
| 82 | Kiosk merekam 3 detik tanpa suara selama hitung mundur, setelah tamu diberi tahu di layar kamera. Saklarnya di admin > Pengaturan | `tests/draft.test.mjs`, Chrome headless |
| 83 | Video dikirim di jalur sendiri setelah foto semua sesi. Ditolak server: langsung dilepas; 5 kali error server atau 40 kali putus: dilepas. Sesinya tetap selesai | `tests/uploader.test.mjs` |
| 84 | Pilihan Foto biasa atau Live photo di halaman unduh. Drive menolak video yang dipasang di halaman lain (403, diuji dengan berkas publik), jadi diputar lewat action baru `getVideo`; unduhannya tetap link Drive. Video yang menyusul muncul sendiri walau jawaban lama di-cache | `tests/gas.test.js`, browser |
| 85 | Admin: putar dan unduh live photo di detail sesi. Hapus sesi, `laporanFileYatim`, dan `laporanMigrasi` mengenal video | `tests/gas.test.js`, `tests/admin.test.mjs` |
| 86 | Beban live photo diukur; foto dan QR tidak melambat berarti, jadi tidak ada yang diubah. Angkanya di bawah | `percobaan/live-photo/alur.mjs` |
| 87 | Percobaan AR: data pengenal dibuat di worker, dan letak yang tidak mirip fotonya disembunyikan. Angkanya di bawah | `percobaan/ar-cetak/` |
| 88 | Diganti karena AR belum diizinkan: operator tidak tahu masih ada live photo di kiosk. Sekarang terlihat di Perangkat dan pengaturan kiosk | `tests/admin.test.mjs` |
| 89 | Belum ada hasil uji perangkat. Diganti uji silang: frontend baru + backend 8, dan frontend lama + backend baru, sama-sama menyelesaikan sesi 3 foto | Chrome headless |
| 90 | Pemeriksaan bagian yang berubah: video yang tidak bisa ditulis ulang di perangkat menahan fotonya, sesi yang tinggal menunggu video menghabiskan ruang tamu berikutnya, cadangan yang dibatalkan bisa hidup lagi, dan "Coba upload lagi" tidak mengirim video. Semua diperbaiki, juga beberapa teks dan tampilan | reviewer, qa, `tests/uploader.test.mjs`, `tests/draft.test.mjs` |

**Beban live photo (86).** Tiga foto, kamera tiruan 1080p, CPU 1/6, upload 4 Mbps, setelah satu sesi pemanasan, dua kali ukur:

| | Tanpa | Dengan |
|---|---|---|
| Hitung mundur meleset | 25-53 ms | 17-50 ms |
| Simpan sampai QR | 126-130 ms | 135-173 ms |
| Simpan sampai foto lengkap | 4,6-4,7 detik | 4,6 detik |
| Simpan sampai video lengkap | - | 7,8-8,6 detik |
| Penyimpanan sebelum Simpan | 1,0 MB | 1,9-2,1 MB |

**AR (87).** Laptop, foto strip. Dikerjakan di halaman, layar turun ke 10 gambar per detik dan sempat berhenti 1,15 detik. Di worker tetap 59 gambar per detik, jeda terpanjang 50 ms, selesai 4,9 detik, dan berhenti 36 ms setelah dibatalkan. Pantulan 20-45%: salah tempel 261 px dari round 78 tidak terulang dalam 56 percobaan. Batas kemiripan 0,45 meloloskan 606 dari 630 letak yang benar; dari 140 letak yang sengaja digeser, 3 lolos (foto tunggal). Pelacak sempat meleset lebih dari 40 px di 5 gambar foto tunggal, dan 3 di antaranya juga lolos. Belum diukur dengan CPU dibatasi, di kiosk asli, atau di HP.

Pemeriksaan penuh tanpa temuan berdampak: 0 dari 3 berturut-turut.

## Round 91-100 (2026-12-24)

Pemeriksaan penutup atas kode yang baru live, tanpa fitur baru.

| Round | Masalah | Bukti |
|---|---|---|
| 91 | Pemeriksaan kode backend, kiosk, admin, unduh, dan galeri. Temuannya di round 92-96 | - |
| 92 | Galeri di layar besar kosong setiap kali server membalas error sesaat. Sekarang foto tetap tampil; hanya link yang tidak aktif yang mengosongkannya | browser dengan gangguan tiruan |
| 93 | Penghapusan sesi tidak pernah tuntas kalau sampah Drive dikosongkan lebih dulu. Dianggap tuntas hanya kalau folder dan semua filenya dua kali tidak ditemukan sementara Drive terbukti jalan | `tests/gas.test.js` |
| 94 | ZIP selesai selagi konfirmasi tutup terbuka: pertanyaannya masih "Unduhan masih berjalan", dan menjawabnya menutup tombol unduh | `tests/admin.test.mjs`, browser |
| 95 | Login admin berakhir di tengah membuang foto lama: dialognya macet di "Membuang..." | `tests/admin.test.mjs` |
| 96 | Penyimpanan kiosk penuh: frame acara yang sudah diterima tidak terpakai | `tests/templates.test.mjs` |
| 97 | Alur penuh di browser: sesi 3 foto berbahasa Inggris, live photo, Story, galeri, ZIP, dan semua halaman admin. Tanpa temuan baru | browser |
| 98 | Pemeriksaan stasiun cetak, kamera, tema, frame, dan penyusun foto. Tanpa temuan | - |
| 99 | Reviewer: pemeriksaan round 93 bisa keliru kalau Drive pulih di tengahnya, jadi semuanya kini diperiksa dua kali | `tests/gas.test.js` |
| 100 | Penutup: semua tes lolos | `npm test` |

Round 93 mengubah `gas/`, jadi perlu rilis backend. Kontrak API tidak berubah: frontend boleh terbit lebih dulu.
Belum tercapai 3 pemeriksaan penuh tanpa temuan; berhenti karena batas round 100. Perangkat asli tetap belum teruji.

## Antrean berikutnya
1. Uji perangkat asli dengan `docs/uji-perangkat.md`.
2. Jalankan `laporanFileYatim` dan tentukan apa yang boleh dibuang.
3. Setelah backend dirilis: jalankan `laporanMigrasi`. Folder lama jangan dihapus sebelum semuanya sama.
4. Setelah rilis, hapus satu sesi uji di Drive asli (izin file dan sampah hanya teruji di layanan tiruan) sebelum fitur hapus dipakai untuk tamu.

5. Uji live photo di iPhone dan Android (`docs/uji-perangkat.md` langkah 11b).
6. Uji AR di HP dengan `docs/uji-live-photo-ar.md`, lalu putuskan apakah masuk alur tamu.

## Ide yang disetujui pemilik (2026-12-24, tanpa round)

| Ide | Bukti |
|---|---|
| Peringatan ruang Google Drive; cadangan harian spreadsheet | `tests/acara.test.js` |
| Suara kiosk; pratinjau kamera seperti cermin | `tests/sound.test.mjs`, browser |
| Salin tema; pratinjau tema di layar kiosk | `tests/preview.test.mjs`, browser |
| Tombol Bagikan; Story Instagram yang bergerak | `tests/story.test.mjs`, browser |
| Sesi per acara, rekap acara, unduh semua foto satu acara | `tests/acara.test.js`, browser |
| Batas simpan foto (mati) | `tests/acara.test.js`, browser |
| Email peringatan (mati) | `tests/acara.test.js` |
| Galeri layar besar dengan persetujuan tamu (mati) | `tests/acara.test.js`, browser |
| Pilihan bahasa Inggris (mati) | `tests/i18n.test.mjs`, browser |
| GIF di halaman unduh, hanya untuk sesi tanpa live photo | `tests/gif.test.mjs`, browser |
| Preloader, skeleton, dan transisi di semua halaman | browser, Chrome headless (CPU 1/4: 55-60 gambar per detik) |

Keputusan:
- Batas simpan dihitung dari saat batasnya dinyalakan untuk foto lama, jadi menyalakannya tidak langsung menandai foto acara lalu. Tidak ada yang terbuang tanpa ditekan admin.
- Foto yang tersimpan sendiri karena waktu review habis tidak masuk galeri, walau kotaknya tercentang.
- Reviewer (lolos, 3 temuan kecil) dan qa (7 temuan) dijalankan sekali; semua diperbaiki; yang terakhir (konfirmasi tutup saat ZIP selesai) di round 94.
- Mengganti nama tema memulai acara baru di rekap, ZIP, dan galeri. Admin diberi tahu sebelum menyimpan.
- Mengulang foto mengosongkan persetujuan galeri, karena orang di foto baru bisa berbeda.
- Galeri dinyalakan ulang = link baru, supaya link acara lama tidak bisa dipakai lagi.
- Unduh semua foto kini lewat ZIP di browser (dipecah per 300 MB). Ini menggantikan keputusan round lama yang mengandalkan folder Drive: fotonya kini diambil lewat backend, jadi tidak terhalang izin gambar Drive.
- GIF tamu yang dibatalkan di round 71-80 kembali sebagai pengganti: tidak dibuat kalau ada live photo, dan ditahan selama live photo masih ditunggu. Dirakit di HP tamu, jadi backend tidak berubah.
- Skeleton dan transisi dibuat dengan CSS bersama di `shared/tokens.css`. Kamera hanya pudar, tidak digeser. Preloader hilang sendiri setelah 6 detik kalau skripnya gagal jalan.
- Teks bahasa Inggris dipasang dengan mengganti teks yang tampil, bukan menulis ulang tiap layar. Teks tanpa terjemahan tetap tampil dalam bahasa Indonesia.

## Perbaikan setelah pemeriksaan PR #36 (2026-12-25, tanpa round)

| Masalah | Bukti |
|---|---|
| Perangkat dan galeri terus berupa bentuk kosong kalau dibuka saat koneksi gagal | browser |
| Ketuk ganda "Mulai" menekan tombol di layar berikutnya (kiosk mengabaikan ketukan 400 ms setelah pindah layar) | browser |
| Sesi foto meredup tiap 20 detik saat menyegarkan sendiri | browser |
| Galeri menulis "Belum ada foto" padahal gambarnya gagal dimuat | browser |
| Foto satuan yang gagal dimuat tampil sebagai ikon rusak | browser |
| Pratinjau tema kosong saat server lambat; "Memuat…" tertinggal di Antrean print | browser |

## Keputusan
Pemilik (2026-12-22):
- Simpan: foto disimpan dan ikut cetak otomatis. Waktu review habis: disimpan tanpa cetak otomatis. Batal: sesi dibuang.

Dipilih saat pengerjaan round 21-30:
- Pengaturan kiosk dibuka dengan tekan lama 5 detik.
- Foto mentah dipotong sesuai rasio kotak frame, supaya sama dengan pratinjau.
- Tema berganti hanya di layar awal, bersama daftar frame-nya. Sesi menyimpan salinan tema, jadi QR lama tidak berubah.
- Logo tema lama tidak dihapus dari Drive karena masih dipakai sesi lama.
- Filter dihitung per piksel, bukan `ctx.filter`, karena Safari tidak mendukungnya.
- Hanya gaya yang dicentang tanpa frame: kiosk memakai gaya itu saja. Tanpa tema: tanpa filter dan gaya, seperti sebelumnya.
- Filter dan hiasan hanya ada di hasil akhir; foto satuan yang diunduh tamu tetap asli.
- Mengganti filter atau menghias mengulang hitung mundur review. Layar hias menutup sendiri setelah 60 detik tanpa sentuhan, lalu foto tersimpan seperti biasa.
- Gaya memakai font bawaan perangkat dan bingkai yang digambar kode, jadi tidak ada aset berlisensi. Bentuk hurufnya bisa sedikit berbeda antar perangkat.
- Ikon memakai Phosphor Light (MIT) di `shared/icons.svg`, ditanam sekali di halaman oleh `shared/icon.js` supaya tetap tampil saat offline. Iconly tidak dipakai karena berkasnya tidak boleh dibagikan ulang, sedangkan repo ini publik.
- Kiosk tidak memuat ulang dirinya saat ada versi baru; versi itu dipakai saat halaman dibuka lagi. Memuat ulang sendiri akan keluar dari layar penuh dan bisa mengganti versi di tengah acara.
- Alamat `/` tidak terbuka saat offline, hanya `/kiosk/`.
- Menimpa perubahan admin lain tetap boleh setelah peringatan. Admin versi lama tidak mengirim versinya, jadi tidak diperingatkan.
- Semua foto satu acara diambil lewat folder Drive, bukan ZIP buatan sendiri: Drive sudah bisa mengunduh satu folder, sedangkan ZIP di browser terhalang izin gambar Drive dan ZIP di Apps Script terbentur batas waktu dan ukuran.
- Setelah foto disalin ke file dari layar review, sesinya tetap di layar dan tetap dicoba simpan: browser tidak memberi tahu apakah filenya benar-benar tertulis.
- Sesi yang dihapus tetap punya baris di Sheets sebagai penanda. Kiosk yang mengirimnya lagi dijawab "lengkap" tanpa menyimpan apa pun, jadi kiosk versi lama pun membuang salinannya.
- Reviewer dan qa round 71-72 menemukan penghapusan yang gagal di Drive tidak bisa diulang setelah detailnya ditutup. Sekarang statusnya `deleting` dan sesinya tetap di daftar admin sampai file-nya benar-benar dibuang. Temuan lain (peringatan untuk sesi yang belum lengkap, petunjuk lupa PIN di layar pairing, jatah percobaan PIN, laporan migrasi, jarak tombol di HP) juga diperbaiki.
- PIN diacak di browser admin (PBKDF2), jadi server, log, dan kiosk tidak pernah menyimpan PIN aslinya. Lupa PIN: ganti atau hapus di admin; foto tetap terkirim tanpa PIN.
- Pemeriksaan terakhir sebelum mencetak gagal karena internet putus: tetap dicetak.

## Belum teruji
Fitur 2026-12-24 di perangkat dan akun Google asli: suara, Bagikan dan Story di HP, ZIP acara besar, email dan trigger, galeri di TV.

Menu bawah admin di HP asli (sentuhan dan area aman iPhone), live photo di Safari iPhone dan Drive asli, rekaman dari webcam asli, AR di HP, cetakan asli dan webcam asli.

Kamera dan printer asli, disk yang benar-benar penuh, mode offline di Safari/iPad, `laporanFileYatim`, `laporanMigrasi`, dan folder per tanggal di Drive asli, waktu nyata antrean cetak di Google Sheets asli, fitur round 21-40 di Google Apps Script dan Drive asli (termasuk logo transparan), Safari/iPhone, layar sentuh asli, kamera yang dipasang miring (tidak ada rotasi), dua laptop sebagai stasiun cetak.
