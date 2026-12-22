---
name: release-gas
description: Checklist merilis backend Google Apps Script photobooth. Pakai saat pemilik meminta rilis, push, atau deploy kode gas/.
---
# Rilis backend GAS

`gas:push` menimpa kode di Google. Minta izin pemilik tepat sebelum langkah 4.

1. Pastikan berada di `main` yang bersih dan terbaru, dan `npm test` lolos.
2. Bandingkan dengan kode di Google: `npm run gas:pull`, lalu `git diff -- gas/`. Bila ada perbedaan yang tidak ada di git, berhenti dan tanyakan; jangan ditimpa.
3. Catat nomor versi deployment aktif (`npm run gas:deployments`) untuk rollback.
4. `npm run gas:push` setelah diizinkan.
5. Pemilik membuka editor: Deploy, Manage deployments, Edit, New version, Deploy. Jangan memilih New deployment, karena URL akan berubah.
6. Cek `ping` pada URL `/exec`: balasan `ok: true` dengan versi yang diharapkan.

Rollback: Manage deployments, Edit, pilih versi yang dicatat di langkah 3, Deploy.
