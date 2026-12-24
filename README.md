# Photobooth WebApp

Photobooth berbasis browser. File disimpan di **Google Drive**, backend memakai **Google Apps Script (GAS)**, dan website di-host di **Cloudflare Pages**.

```
kiosk/   → halaman photobooth untuk tamu (kamera, preview, QR)
admin/   → panel admin / Gallery (sesi, antrian print)
download/ → halaman unduh foto untuk tamu
galeri/  → galeri layar besar di lokasi acara
gas/     → kode backend Google Apps Script
```

| Halaman | URL |
|---|---|
| Kiosk | `/` atau `/kiosk/` |
| Admin | `/admin/` |

---

## Bekerja dengan Google Apps Script (GAS)

Kode GAS disimpan di folder `gas/` dan dikirim ke Google memakai **clasp** (alat resmi Google).
Dengan cara ini kode backend ikut tersimpan di GitHub dan tidak akan hilang lagi.

### Persiapan (sekali saja)

Butuh **Node.js** (sudah terpasang kalau `node -v` di terminal menampilkan versi).

1. **Aktifkan Apps Script API** untuk akunmu:
   buka https://script.google.com/home/usersettings lalu nyalakan **Google Apps Script API**.

2. **Login clasp** (akan membuka browser untuk login Google):
   ```bash
   npm run gas:login
   ```

3. **Cari ID proyek GAS** yang sedang dipakai:
   ```bash
   npm run gas:list
   ```
   Hasilnya berupa daftar `nama proyek – https://script.google.com/d/<SCRIPT_ID>/edit`.
   Bisa juga dilihat di editor Apps Script: **Project Settings (ikon ⚙️) → IDs → Script ID**.

4. Buka file `.clasp.json`, ganti `ISI_SCRIPT_ID_DI_SINI` dengan Script ID tersebut.

5. **Ambil kode terbaru dari Google** (sekaligus mengambil `appsscript.json`):
   ```bash
   npm run gas:pull
   ```

### Setup backend (sekali, setelah `gas:push` pertama)

1. `npm run gas:open` → buka file **Setup.gs** → pilih fungsi **setup** di toolbar → klik ▶ **Run**.
   Pertama kali Google meminta izin akses Drive & Sheets → pilih akunmu → **Allow**
   (kalau muncul "Google hasn't verified this app": **Advanced → Go to … (unsafe)** — aman, ini script milikmu sendiri).
2. Fungsi ini membuat folder **Photobooth** (berisi `Sessions/`, `Frames/`) dan spreadsheet **Photobooth Database** di Drive.
3. **Project Settings (⚙️) → Script Properties → Add script property**:
   `ADMIN_PASSWORD` = password untuk login halaman admin.

### Memindahkan sesi dari akun Google lama

1. Login ke **akun lama** → buka folder sesi lama di Drive → **Share** → tambahkan email akun baru sebagai **Viewer**.
2. Di editor Apps Script (akun baru): buka **Migration.gs** → pilih fungsi **migrateLegacySessions** → ▶ **Run**.
3. Kalau log menulis *"Belum selesai"*, klik **Run** lagi sampai muncul *"Selesai"*.
   File disalin (bukan dipindah), jadi data di akun lama tetap utuh.

Setelah selesai, jalankan **laporanMigrasi** di file yang sama untuk membandingkan isi tiap folder lama dengan salinannya. Hanya laporan, tidak ada yang diubah.

### Mencari file yang tidak terpakai di Drive

Di editor Apps Script: buka **Orphans.gs** → pilih fungsi **laporanFileYatim** → ▶ **Run** → lihat Execution log.
Hanya laporan, tidak ada yang dihapus. Kalau log menulis *"Belum selesai"*, klik **Run** lagi.

### Cadangan harian

Setiap malam sekitar jam 03.00, data sesi, tema, frame, antrean, dan pengaturan disalin ke `Photobooth/Cadangan` di Drive.
Yang disimpan 7 salinan terakhir; salinan lebih lama yang dibuat fitur ini masuk sampah Drive. Foto tidak ikut disalin.

Pasang sekali setelah backend dirilis:
1. `npm run gas:open` → buka **Backup.gs** → pilih fungsi **pasangTrigger** → ▶ **Run** (Allow kalau diminta izin).
2. Coba langsung: pilih fungsi **cadanganHarian** → ▶ **Run**, lalu buka folder `Photobooth/Cadangan`.
3. Di admin → **Siapkan acara**, langkah **Cadangan data** menampilkan waktu cadangan terakhir.

Memulihkan: buka salinannya, lalu salin isi sheet yang rusak ke **Photobooth Database**. Pengaturan ada di sheet **Pengaturan**;
PIN kiosk dan alamat email peringatan tidak ikut dicadangkan dan perlu diisi ulang. Untuk berhenti, hapus `cadanganHarian` di menu **Triggers** (ikon jam).

### Tes backend

```bash
npm test
```
Menjalankan seluruh API (`gas/`) dengan layanan Google tiruan, tanpa menyentuh Drive asli.

### Alur kerja sehari-hari

| Langkah | Perintah |
|---|---|
| Lihat file apa saja yang akan dikirim | `npm run gas:status` |
| Kirim kode dari `gas/` ke Google | `npm run gas:push` |
| Buka editor Apps Script di browser | `npm run gas:open` |
| Lihat daftar deployment | `npm run gas:deployments` |

> ⚠️ `gas:push` **menimpa** semua kode di proyek Apps Script dengan isi folder `gas/`.
> Kalau pernah mengedit langsung di editor web, jalankan `npm run gas:pull` dulu.

### Menerapkan perubahan ke URL web app (deploy)

`gas:push` hanya mengubah kode di editor. URL `/exec` yang dipakai website **baru berubah setelah deploy ulang**:

1. `npm run gas:open` → di editor klik **Deploy → Manage deployments**.
2. Klik ikon ✏️ (**Edit**) pada deployment yang sudah ada.
3. **Version** → pilih **New version** → **Deploy**.

Pakai **Edit** (bukan *New deployment*) supaya URL `/exec` tetap sama.
Pastikan pengaturan deployment:

- **Execute as:** Me
- **Who has access:** Anyone

Kalau *Who has access* bukan **Anyone**, website akan mendapat error **403** saat memanggil GAS.

---

## Kiosk (`/kiosk/`)

Alur tamu: **Mulai → pilih frame → foto (hitung mundur, otomatis) → review & ulangi → QR** → kembali ke awal.

- **Pairing (sekali per perangkat):** buka `/kiosk/` → masukkan nama perangkat + kode 6 digit.
  Sebelum halaman admin baru jadi, kode bisa dibuat dari editor Apps Script: buka **Setup.gs** →
  pilih fungsi **buatKodePairing** → ▶ Run → lihat kodenya di *Execution log* (berlaku 10 menit).
- **Tahan internet putus:** setiap sesi disimpan dulu di perangkat (IndexedDB), lalu diupload di
  belakang layar. QR langsung muncul; kalau internet putus atau halaman di-refresh, upload melanjutkan sendiri.
- **Dibuka tanpa internet:** setelah sekali dibuka saat online, `/kiosk/` tetap bisa dibuka dan dimuat ulang saat offline
  (`kiosk/sw.js`). Pakai alamat `/kiosk/`, bukan `/`. Versi baru dipakai saat halaman dibuka lagi, tidak di tengah sesi tamu.
- **Pengaturan tersembunyi:** tekan lama 5 detik pada judul di halaman awal → status upload,
  pilihan kamera, suara, coba upload lagi, layar penuh. Memutus kiosk dilakukan dari admin: **Perangkat → Cabut akses**.
- **Ubah durasi hitung mundur, kualitas foto, dll.:** `kiosk/js/config.js`. Nama acara dan logo (`shared/logo.svg`): `shared/brand.js`.
- Kalau belum ada template di admin, kiosk memakai frame bawaan `kiosk/assets/frame.png`.
- Pratinjau kamera tampil **seperti cermin** supaya tamu mudah bergaya; foto, live photo, dan hasil cetak **tidak dibalik**, jadi tulisan di baju tetap terbaca. Pratinjau sudah dipotong sesuai kotak foto di frame.
- **Review:** *Simpan* menyimpan foto dan ikut cetak otomatis. Waktu habis: foto tersimpan, tidak dicetak otomatis. *Batal* membuang sesi.
- **Live photo:** video 3 detik tanpa suara direkam selama hitung mundur, dan tamu diberi tahu sebelum mulai. Menyala secara bawaan; matikan di admin > Pengaturan. Videonya dikirim paling akhir dan boleh gagal: foto, QR, dan cetak tidak menunggunya. Butuh Chrome atau Edge yang bisa merekam MP4; kalau tidak, kiosk berjalan tanpa live photo.
- **Refresh atau crash sebelum Simpan:** dalam 5 menit sesi dilanjutkan; lebih lama dari itu, foto yang sudah lengkap disimpan tanpa dicetak.
- **Suara:** tik saat hitung mundur dan bunyi jepretan, menyala secara bawaan. Matikan per perangkat di pengaturan tersembunyi. Volumenya mengikuti volume perangkat.
- **Pilih kamera:** semua kamera yang terbaca browser bisa dipakai (webcam USB, kamera HP/tablet, DSLR lewat capture card atau aplikasi webcam).
  Pilihan berlaku untuk perangkat itu saja. Kalau kameranya tidak terpasang, kiosk memakai kamera lain dan memberi tahu admin.

Disarankan membuka kiosk di Chrome mode kiosk supaya layar penuh dan tidak bisa keluar:
```bash
chrome --kiosk https://<situs-cloudflare>/kiosk/
```

Sebelum dipakai acara, jalankan uji perangkat asli: [docs/uji-perangkat.md](docs/uji-perangkat.md).

---

## Halaman download tamu (`/download/#t=…`)

Dibuka dari QR di kiosk. Menampilkan foto dengan frame + foto satu per satu, masing-masing dengan tombol download.

- Kalau foto belum selesai diupload, halaman menampilkan **"Fotomu sedang diproses"** dan mengecek ulang
  setiap 5 detik (maks. 10 menit), lalu terbuka sendiri begitu foto siap.
- Token ada setelah tanda `#`, jadi tidak terkirim ke server hosting dan tidak tercatat di log.
- Tamu bisa memilih **Foto biasa** atau **Live photo** kalau sesinya punya video.
- **Bagikan** membuka menu bagikan HP dengan foto utama. Browser yang tidak bisa membagikan berkas menyalin link halamannya.
- **Buat Story Instagram** menyusun foto menjadi 1080×1920 di HP tamu: MP4 3 detik dari live photo, atau JPG kalau
  tidak ada live photo atau HP-nya tidak sanggup merekam. Tidak ada yang diunggah.
- Memakai tema acara saat sesi itu dibuat, jadi QR acara lama tidak ikut berubah. Tanpa tema: nama dan logo dari `shared/brand.js`.

---

## Admin (`/admin`)

Login dengan password `ADMIN_PASSWORD` (Script Properties di Apps Script). Pakai password panjang dan acak.
Kalau muncul "Terlalu banyak percobaan", tunggu 5 menit atau jalankan fungsi **bukaKunciLogin** dari editor Apps Script (file **Auth.gs**). Menu:

| Menu | Isi |
|---|---|
| **Sesi foto** | Daftar & pencarian sesi, detail foto, QR/link download untuk tamu, tombol cetak |
| **Antrean print** | Stasiun cetak, antrean, cetak ulang / batalkan / tandai selesai, riwayat |
| **Perangkat** | Tambah kiosk (kode pairing 6 digit), status online, upload tertunda, cabut akses |
| **Siapkan acara** | Kesiapan tema, frame, printer, PIN, kiosk, ruang Google Drive, dan cadangan data saat ini, dengan link ke halaman yang mengaturnya |
| **Frame** | Upload PNG frame → kotak foto terdeteksi otomatis → geser/ubah ukuran → pratinjau → simpan |
| **Acara** | Rekap per acara (sesi, foto, lembar dicetak, jam tersibuk), daftar sesinya, dan **Unduh semua foto** jadi ZIP per 300 MB langsung dari browser. Acara = nama tema saat tamu berfoto |
| **Tema acara** | Nama acara, tagline, logo, warna, dan pilihan frame; satu tema aktif untuk kiosk dan halaman unduh; admin punya mode terang/gelap sendiri. **Coba di layar kiosk** membuka tema di tab baru sebelum diaktifkan, tanpa menyentuh kiosk tamu; **Salin** memakai tema lama sebagai awal tema baru |
| **Pengaturan** | Saklar "Pakai printer", cetak otomatis setiap sesi, saklar live photo, PIN kiosk, pilihan bahasa Inggris, galeri layar besar, batas simpan foto, notifikasi browser, email peringatan, keluar |

Bar status di atas selalu menampilkan kiosk online, upload tertunda, antrean print, dan status printer.
Masalah (kiosk offline, upload/print gagal, printer dijeda/offline) muncul sebagai **banner merah**,
bunyi, dan notifikasi browser (aktifkan di Pengaturan). Status dan peringatan bisa ditekan untuk membuka halaman terkait.
Di HP, menunya pindah ke bawah layar; Frame, Tema acara, dan Pengaturan ada di **Lainnya**.

### Email peringatan (mati secara bawaan)

Satu email saat kiosk terputus lebih dari 10 menit, cetakan gagal, atau foto menunggu dicetak padahal laptop printer mati.
Paling cepat 1 jam sekali dan paling banyak 6 sehari. Alamatnya hanya tersimpan di Script Properties.

Fitur ini butuh izin Google baru (mengirim email atas nama akunmu). **Urutannya penting:**

1. Setelah kode backend masuk dan **sebelum** deploy versi baru: di editor Apps Script buka `Alerts.gs`, pilih fungsi
   `izinkanEmail`, tekan **Run**, lalu setujui izinnya. Kalau dilewati, backend versi baru bisa menolak semua permintaan.
2. Setelah deploy: buka `Backup.gs`, jalankan `pasangTrigger` (aman diulang).
3. Isi alamatnya di **Pengaturan → Email peringatan**, simpan, lalu tekan **Kirim email percobaan**.

### Pilihan bahasa Inggris (mati secara bawaan)

Nyalakan di **Pengaturan → Bahasa Inggris**. Tombol **English** muncul di layar awal kiosk dan di halaman unduh. Tamu yang
memakai bahasa Inggris di kiosk mendapat QR yang membuka halaman unduh berbahasa Inggris juga. Tamu berikutnya kembali
mulai dari bahasa Indonesia. Nama acara, tagline, nama frame, halaman admin, dan pengaturan kiosk tidak diterjemahkan.

Menambah atau mengubah teks tamu di kode: tambahkan terjemahannya di `shared/i18n.js`; `npm test` menandai yang terlewat.

### Galeri layar besar (mati secara bawaan)

Menampilkan foto acara yang sedang aktif di TV atau proyektor. Nyalakan di **Pengaturan → Galeri layar besar**, lalu
buka link-nya (`/galeri/#k=…`) di laptop yang tersambung ke layar. Klik sekali untuk layar penuh.

- Hanya foto tamu yang mencentang **Tampilkan di layar besar** dan menekan **Simpan** di kiosk, dari 24 jam terakhir.
- Mengeluarkan satu foto: **Sesi foto** → buka sesinya → **Keluarkan dari galeri**. Fotonya tidak terhapus.
- Siapa pun yang punya link bisa melihat isinya. Mematikan galeri mematikan link itu; menyalakannya lagi membuat link baru.

### Batas simpan foto (mati secara bawaan)

Dinyalakan di **Pengaturan → Batas simpan foto**. Tidak ada foto yang terhapus sendiri:

1. Halaman unduh menampilkan tanggal batasnya, dan layar QR kiosk menyebut jumlah harinya.
2. Batas dihitung sejak foto diambil, tapi tidak lebih awal dari hari aturannya dipasang atau diubah.
3. **Lihat foto yang lewat batas** menampilkan daftarnya. Foto baru dibuang setelah kamu menekan **Buang**:
   berkasnya masuk sampah Google Drive (30 hari), dan link tamunya langsung mati.

Sesi yang belum lengkap tidak pernah masuk daftar itu.

### Stasiun cetak (laptop yang tersambung ke printer)

1. Buka admin di laptop printer → **Antrean print** → centang **Laptop ini tersambung ke printer**.
2. Laptop itu akan mengambil antrean dan mencetak otomatis, satu per satu.
3. **Printer belum tersambung?** Klik **Jeda** — foto tetap mengantre dan dicetak setelah **Lanjutkan**.
   Job yang gagal bisa **Cetak ulang** kapan saja.
4. Supaya tidak muncul dialog print setiap kali, buka Chrome dengan flag `--kiosk-printing`
   (langsung mencetak ke printer default):
   ```bash
   chrome --kiosk-printing https://<situs-cloudflare>/admin/
   ```

> Browser tidak bisa membaca status fisik printer (kertas habis, kabel lepas). Indikator "printer" di admin
> menunjukkan apakah stasiun cetak online, dijeda, atau ada job gagal.

---

## Deploy website (Cloudflare Pages)

`npm run build` menyalin `kiosk/`, `admin/`, `download/`, `galeri/`, dan `shared/` ke `dist/`; hanya isi folder itu yang terbit.
Setiap merge ke `main` terbit otomatis. Redirect dan header ada di `cloudflare/`.

Pengaturan projek di dashboard Cloudflare (**Workers & Pages** → `photobooth-webapp`):
production branch `main`, build command `npm run build`, build output directory `dist`.

Saat pindah alamat website:
1. Pastikan **upload tertunda** di admin sudah 0 dan tidak ada **Live photo menyusul** di menu Perangkat. Foto yang belum terkirim tersimpan di browser untuk alamat lama dan tidak ikut pindah.
2. Di alamat baru: pairing ulang kiosk, login admin, dan nyalakan lagi stasiun cetak. Matikan stasiun cetak di alamat lama.
3. QR yang sudah dibagikan mengarah ke alamat lama dan mati bila situs lama dihapus.
