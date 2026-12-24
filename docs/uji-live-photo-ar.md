# Uji live photo dan AR foto cetak di HP

Sekitar 20 menit. Live photo sudah masuk alur tamu (round 81-86); cara mengujinya ada di `docs/uji-perangkat.md` langkah 11b. AR masih percobaan di `percobaan/`, tidak ikut terbit ke situs.

**Persiapan di laptop**
1. Siapkan MindAR: jalankan `npm pack mind-ar@1.2.5` di folder sementara, buka arsipnya, lalu salin `mindar-image.prod.js`, `controller-mGt1s8dJ.js`, dan `ui-fBadYuor.js` dari `package/dist` ke `percobaan/ar-cetak/vendor/`.
2. Jalankan `npm run dev`, lalu buka `http://localhost:4173/percobaan/live-photo/index.html`.
3. Tekan **Mulai**, bergeraklah selama hitung mundur, lalu **Unduh MP4**. Klik kanan fotonya untuk menyimpannya, lalu cetak foto itu.
4. Kirim foto dan MP4 ke HP lewat Google Drive atau kabel. Jangan lewat WhatsApp, karena videonya diproses ulang.

**Membuka halaman AR di HP** (kamera hanya terbuka di HTTPS atau localhost)
- Android: sambungkan kabel USB dan nyalakan USB debugging. Di Chrome laptop buka `chrome://inspect/#devices` → **Port forwarding** → `4173` ke `localhost:4173`. Di HP buka `http://localhost:4173/percobaan/ar-cetak/index.html`.
- iPhone: butuh alamat HTTPS sementara; caranya belum diputuskan.

| No | Langkah | Yang dicatat |
|---|---|---|
| 1 | Putar MP4 di HP, lalu simpan ke Foto/Galeri | Terputar dan tersimpan, atau pesan errornya |
| 2 | Di halaman AR pilih foto dan MP4, tekan **Buka kamera** | Angka **Mengolah foto** dan **Pelacak siap** |
| 3 | Arahkan ke cetakan, jarak sekitar 30 cm, cahaya ruangan biasa | Angka **Dikenali setelah**, dan apakah video pas di atas foto |
| 4 | Miringkan HP, gerakkan pelan, lalu menjauh sampai 60 cm | Video tetap menempel, bergetar, atau hilang |
| 5 | Redupkan ruangan seperti suasana pesta | Masih dikenali atau tidak |
| 6 | Pakai kertas mengilap dengan lampu memantul di foto | Dikenali, dan apakah video bergeser |
| 6b | Lihat apakah video pernah menempel di tempat yang salah | Sejak round 87 letak yang tidak mirip fotonya disembunyikan |
| 7 | Biarkan 2 menit | HP panas atau tersendat |
