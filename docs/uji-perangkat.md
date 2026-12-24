# Uji perangkat asli

Sekitar 30 menit, dikerjakan sebelum acara. Butuh laptop dengan Chrome, webcam, printer Canon G3020, iPhone, dan layar sentuh.
Kerjakan berurutan. Kalau hasilnya berbeda, catat nomor langkah, jam, dan pesan di layar.

**Persiapan:** hubungkan kiosk di `/kiosk/` dengan kode dari admin (**Perangkat → Tambah kiosk**).

| No | Langkah | Hasil yang diharapkan |
|---|---|---|
| | **Webcam** | |
| 1 | Tekan lama judul di layar awal 5 detik → **Pilih kamera** → pilih webcam → **Pakai kamera ini** | Gambar webcam tampil, nama dan resolusinya benar |
| 2 | Ambil satu sesi, lalu **Simpan** | Terdengar tik di tiap angka dan bunyi jepretan. Pratinjau seperti cermin, tapi fotonya tidak terbalik (tulisan di baju terbaca). Foto tajam, dan bagian yang terpotong sama dengan pratinjau. Layar QR muncul |
| 3 | Buka **Sesi foto** di admin | Sesi itu ada dan lengkap dalam 1-2 menit |
| 4 | Cabut webcam di layar kamera, lalu pasang lagi | Kiosk memakai kamera lain atau memberi pesan; foto yang sudah diambil tetap ada |
| | **Printer Canon G3020** | |
| 5 | Jadikan G3020 printer default Windows, isi kertas foto, atur ukuran kertasnya, lalu cetak halaman tes Windows | Halaman tes keluar |
| 6 | Tutup semua jendela Chrome, jalankan `chrome --kiosk-printing https://<situs>/admin/`, lalu di **Antrean print** centang **Laptop ini tersambung ke printer** | Status di atas: **Printer siap** |
| 7 | Cetak sesi dari langkah 2 lewat **Sesi foto** | Tercetak satu lembar tanpa dialog, tidak terpotong, warnanya wajar. Riwayat mencatatnya selesai |
| 8 | Di **Pengaturan** nyalakan **Cetak otomatis**, ambil satu sesi, tekan **Simpan** | Tercetak sendiri, tepat satu kali |
| 9 | Ambil satu sesi, biarkan waktu review habis | Foto tersimpan, tidak tercetak |
| 9b | Nyalakan **Galeri layar besar**, buka link-nya di TV atau proyektor. Ambil dua sesi, centang **Tampilkan di layar besar** hanya di salah satunya | Hanya foto yang dicentang muncul di layar, paling lama 1 menit setelah terkirim. Matikan galerinya lagi setelah selesai |
| 9c | Nyalakan pilihan **Bahasa Inggris**, ketuk **English** di layar awal, jalani satu sesi, lalu scan QR-nya | Kiosk dan halaman unduh berbahasa Inggris. Setelah **Done**, layar awal kembali berbahasa Indonesia |
| | **iPhone** | |
| 10 | Scan QR dengan kamera iPhone, pakai data seluler | Halaman unduh terbuka di Safari dan foto tampil |
| 11 | Unduh foto berframe dan satu foto satuan | Keduanya tersimpan dan bisa dibuka |
| 11b | Ketuk **Live photo**, lalu unduh satu videonya. Ulangi di HP Android | Video bergerak di halaman, dan file unduhannya bisa diputar. Catat pesan yang muncul kalau tidak |
| 11c | Tekan **Bagikan**, pilih WhatsApp. Ulangi di HP Android | Menu bagikan HP terbuka dan foto berframe terkirim sebagai foto, bukan link |
| 11d | Tekan **Buat Story Instagram** di sesi yang punya live photo, lalu **Bagikan** ke Instagram atau **Simpan** | Hasilnya bergerak sekitar 3 detik, nama acara tidak tertutup tombol Instagram. Catat HP yang hanya mendapat gambar diam |
| | **Layar sentuh** | |
| 12 | Jalani satu sesi penuh hanya dengan jari, termasuk **Ulangi** dan **Hias foto** kalau tema mengizinkannya | Semua tombol merespons sekali ketuk; halaman tidak ikut membesar atau tergeser |
| | **Internet diputus** | |
| 13 | Matikan Wi-Fi kiosk, ambil dua sesi | Sesi berjalan sampai QR, dengan keterangan foto belum terkirim. Di layar awal tertulis **Offline · 2 sesi menunggu upload** |
| 14 | Masih tanpa internet, tutup Chrome, buka lagi `/kiosk/` | Kiosk terbuka, jumlah sesi menunggu tetap 2 |
| 15 | Tekan lama judul → **Salin foto belum terkirim** | File ZIP di folder unduhan berisi foto kedua sesi; antrean tetap 2 |
| 16 | Nyalakan Wi-Fi, tunggu 2 menit | Tulisan offline hilang, kedua sesi lengkap di admin, dan QR dari langkah 13 bisa dibuka |

**Selesai:** matikan **Cetak otomatis** kalau tidak dipakai, dan cocokkan jumlah sesi serta riwayat cetak di admin dengan yang kamu lakukan.
