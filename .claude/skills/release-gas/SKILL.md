---
name: release-gas
description: Checklist merilis backend Google Apps Script photobooth. Pakai saat pemilik meminta rilis, push, atau deploy kode gas/.
---
# Rilis backend GAS

`gas:push` menimpa kode di Google. Minta izin pemilik tepat sebelum langkah 4.

1. Pastikan berada di branch yang akan dirilis (branch PR teratas bila PR bertumpuk), bersih dan sama dengan remote, dan `npm test` lolos. Jangan merge ke `main` dulu: merge otomatis memperbarui website, sedangkan backend harus dirilis lebih dulu.
2. Bandingkan dengan kode di Google: `npm run gas:pull`, lalu `git diff -- gas/`. Kode Google wajar tertinggal dari branch rilis, jadi cocokkan juga dengan riwayat git (`git log --all -- gas/`). Bila ada perubahan yang tidak ada di riwayat git, berhenti dan tanyakan; jangan ditimpa. Setelah itu kembalikan `gas/` ke isi branch (`git restore gas/`) sebelum push.
3. Catat nomor versi deployment aktif (`npm run gas:deployments`) untuk rollback.
4. `npm run gas:push` setelah diizinkan.
5. Pemilik membuka editor: Deploy, Manage deployments, Edit, New version, Deploy. Jangan memilih New deployment, karena URL akan berubah.
6. Cek `ping` pada URL `/exec`: balasan `ok: true` dengan versi yang diharapkan.
7. Setelah backend diuji, PR boleh di-merge atas izin pemilik.

Rollback: Manage deployments, Edit, pilih versi yang dicatat di langkah 3, Deploy.
