// Pilihan bahasa Inggris untuk tamu (kiosk dan halaman unduh). Teks aslinya tetap bahasa Indonesia di kodenya;
// selama bahasa Inggris dipilih, setiap teks yang muncul di halaman diganti menurut kamus di bawah.
// Teks yang tidak ada di kamus tampil apa adanya. Nama acara, tagline, dan nama frame ditandai translate="no".
// Menambah teks untuk tamu = menambah satu baris di sini (diperiksa tests/i18n.test.mjs).

const KEY = 'pb.lang'

// Kalimat yang terpotong tag <b> diterjemahkan per potong, jadi urutannya harus tetap enak dibaca
const WORDS = {
  // kiosk: awal dan pilih frame
  'Mulai': 'Start',
  'Ketuk untuk memulai sesi foto': 'Tap to start your photo session',
  'Kembali': 'Back',
  'Pilih frame': 'Choose a frame',
  'Memuat pilihan frame…': 'Loading frames…',
  'Pratinjau tidak tersedia': 'Preview not available',
  'Frame ini belum bisa dimuat (periksa internet). Pilih frame lain, atau panggil petugas.': 'This frame can’t be loaded right now. Choose another one, or ask the staff for help.',
  'Frame belum bisa dimuat karena koneksi bermasalah. Ketuk Kembali lalu coba lagi, atau panggil petugas.': 'The frame can’t be loaded because of a connection problem. Tap Back and try again, or ask the staff for help.',
  'Tidak bisa terhubung ke server': 'Can’t reach the server',
  'Server terlalu lama membalas': 'The server is taking too long',
  'Respons server tidak valid': 'The server sent an unexpected reply',
  'Terjadi kesalahan': 'Something went wrong',
  // kiosk: kamera
  'Menyalakan kamera…': 'Starting the camera…',
  'Mulai foto': 'Take photos',
  'Otomatis mulai dalam': 'Starting in',
  'detik': 'seconds',
  'Live photo: gerakanmu saat hitung mundur ikut direkam, tanpa suara': 'Live photo: your moves during the countdown are recorded, without sound',
  'Coba lagi': 'Try again',
  'Kembali ke awal': 'Back to start',
  'Pakai foto sebelumnya': 'Keep the previous photo',
  'Izin kamera ditolak. Izinkan akses kamera di pengaturan browser.': 'Camera access is blocked. Please ask the staff for help.',
  'Kamera tidak ditemukan. Periksa kabelnya.': 'No camera found. Please ask the staff for help.',
  'Kamera sedang dipakai aplikasi lain.': 'The camera is being used by another app. Please ask the staff for help.',
  'Kamera terputus. Periksa kabelnya, lalu coba lagi.': 'The camera was disconnected. Please ask the staff for help.',
  'Foto gagal diambil. Coba lagi.': 'The photo wasn’t taken. Try again.',
  'Kamera tidak bisa dibuka.': 'The camera can’t be opened.',
  // filter
  'Asli': 'Original',
  'Hitam putih': 'Black & white',
  'Film hangat': 'Warm film',
  'Digicam': 'Digicam',
  'Soft glow': 'Soft glow',
  'Sepia': 'Sepia',
  'Fish eye': 'Fish eye',
  // kiosk: review
  'Cek hasil fotomu': 'Check your photos',
  'Kurang pas? Ketuk': 'Not quite right? Tap',
  'Ulangi': 'Retake',
  'pada foto yang ingin diganti.': 'on the photo you want to replace.',
  'Hasil foto dengan frame': 'Your photos in the frame',
  'Hias foto': 'Decorate',
  'Tampilkan di layar besar': 'Show on the big screen',
  'Centang kalau semua yang ada di foto setuju.': 'Only tick this if everyone in the photo agrees.',
  'Batal': 'Cancel',
  'Simpan': 'Save',
  'Tekan': 'Tap',
  'kalau fotomu mau dicetak.': 'if you want your photos printed.',
  'Dalam': 'In',
  'foto tersimpan sendiri': 'your photos are saved automatically',
  ', tanpa dicetak': ', without printing',
  'foto dicoba simpan lagi': 'we’ll try to save them again',
  'Perubahan tadi gagal diproses, jadi hasil sebelumnya yang dipakai.': 'That change didn’t work, so the previous result is used.',
  'Foto gagal digabung, jadi hasilnya hanya foto pertama. Semua fotomu tetap tersimpan satu per satu.': 'The photos couldn’t be combined, so the result shows only the first one. All your photos are still saved separately.',
  'Frame gagal dimuat, jadi foto disimpan tanpa frame.': 'The frame couldn’t be loaded, so your photos are saved without it.',
  'Filter gagal dipasang, jadi foto disimpan tanpa filter.': 'The filter couldn’t be applied, so your photos are saved without it.',
  'Hiasan gagal dipasang, jadi foto disimpan tanpa hiasan.': 'The decorations couldn’t be added, so your photos are saved without them.',
  'Filter dan hiasan gagal dipasang, jadi foto disimpan tanpa filter dan hiasan.': 'The filter and decorations couldn’t be added, so your photos are saved without them.',
  'Layar hias tidak bisa dibuka. Fotomu tetap aman.': 'The decorating screen can’t be opened. Your photos are safe.',
  'Foto belum tersimpan karena penyimpanan perangkat bermasalah. Coba lagi, atau panggil petugas.': 'Your photos aren’t saved yet because of a storage problem. Try again, or ask the staff for help.',
  'Buang semua foto ini?': 'Discard all these photos?',
  'Foto tidak disimpan dan tidak bisa dikembalikan.': 'They won’t be saved and can’t be recovered.',
  'Tidak jadi': 'Keep them',
  'Ya, buang': 'Yes, discard',
  // kiosk: hias foto
  'Hias fotomu': 'Decorate your photo',
  'Ketuk stiker, lalu geser di foto. Pilih warna untuk mencoret.': 'Tap a sticker, then drag it on the photo. Pick a color to draw.',
  'Besarkan': 'Bigger',
  'Kecilkan': 'Smaller',
  'Putar': 'Rotate',
  'Hapus': 'Remove',
  'Urungkan': 'Undo',
  'Selesai': 'Done',
  'Hati': 'Heart',
  'Bintang': 'Star',
  'Kilau': 'Sparkle',
  'Bunga': 'Flower',
  'Mahkota': 'Crown',
  'Topi pesta': 'Party hat',
  'Kacamata': 'Glasses',
  'Yeay!': 'Yeay!',
  'Pena putih': 'White pen',
  'Pena hitam': 'Black pen',
  'Pena merah': 'Red pen',
  'Pena kuning': 'Yellow pen',
  'Pena biru': 'Blue pen',
  'Pena merah muda': 'Pink pen',
  // kiosk: QR
  'Selesai!': 'All done!',
  'Scan untuk ambil fotomu': 'Scan to get your photos',
  'QR code untuk mengunduh foto': 'QR code to download your photos',
  'Fotomu sudah terkirim dan bisa langsung dibuka.': 'Your photos have been sent and are ready to open.',
  'Fotomu belum terkirim dan perlu dibantu petugas. Fotomu aman di kiosk ini dan muncul di link itu setelah terkirim. Simpan link-nya dulu ya.': 'Your photos haven’t been sent yet and need help from the staff. They’re safe on this kiosk and will show up at that link once sent. Please keep the link.',
  'Pengiriman dari sini sedang terganggu, jadi fotomu belum terkirim. Fotomu aman di kiosk ini dan muncul di link itu setelah terkirim. Simpan link-nya dulu ya.': 'The connection here is unstable, so your photos haven’t been sent yet. They’re safe on this kiosk and will show up at that link once sent. Please keep the link.',
  'Foto sedang diunggah. Kalau belum muncul, buka lagi link-nya beberapa saat kemudian.': 'Your photos are being uploaded. If they don’t show up yet, open the link again in a moment.',
  'Unduh fotomu dalam': 'Download your photos within',
  'hari. Setelah itu bisa dihapus.': 'days. They may be deleted after that.',
  'Kembali otomatis dalam': 'Going back to start in',
  // halaman unduh: menunggu dan gagal
  'Memuat fotomu…': 'Loading your photos…',
  'Fotomu sedang dikirim': 'Your photos are on their way',
  'Halaman ini menampilkan fotomu begitu siap. Biarkan tetap terbuka ya.': 'They will show up here as soon as they’re ready. Please keep this page open.',
  'Menunggu foto dari photobooth…': 'Waiting for the photobooth…',
  'Fotomu belum sampai': 'Your photos haven’t arrived yet',
  'Kiriman dari photobooth sedang lambat. Halaman ini boleh ditutup; simpan link-nya dan buka lagi nanti.': 'The photobooth is sending slowly. You can close this page; keep the link and open it again later.',
  'Belum bisa terhubung': 'Can’t connect yet',
  'Periksa internet di HP-mu. Halaman ini mencoba lagi otomatis.': 'Check your phone’s internet. This page tries again by itself.',
  'Mencoba lagi…': 'Trying again…',
  'Fotomu belum tersedia': 'Your photos aren’t available yet',
  'Internet di photobooth mungkin sedang terputus. Simpan link ini dan buka lagi nanti; fotomu muncul di sini setelah terkirim. Kalau besok masih belum ada, hubungi penyelenggara acara.': 'The photobooth may be offline. Keep this link and open it again later; your photos will show up here once they’re sent. If they’re still missing tomorrow, contact the event organizer.',
  'Link tidak valid': 'Invalid link',
  'Pastikan kamu membuka link dari QR code photobooth.': 'Make sure you opened the link from the photobooth QR code.',
  'Link tidak lengkap': 'Incomplete link',
  'Pindai ulang QR di layar photobooth, atau buka link lengkapnya tanpa ada bagian yang terpotong.': 'Scan the QR code on the photobooth again, or open the full link with nothing cut off.',
  'Foto ini sudah dihapus': 'These photos have been deleted',
  'Foto dari sesi ini sudah dihapus oleh penyelenggara dan tidak bisa dibuka lagi.': 'The organizer has deleted the photos from this session. They can’t be opened anymore.',
  'Fotomu belum bisa dibuka': 'Your photos can’t be opened yet',
  'Ada gangguan di server. Tunggu sebentar, lalu ketuk Coba lagi. Link ini tetap berlaku.': 'There’s a problem on the server. Wait a moment, then tap Try again. This link still works.',
  // halaman unduh: siap
  'Fotomu sudah jadi': 'Your photos are ready',
  'Simpan kenanganmu': 'Keep the memory',
  'Foto photobooth dengan frame': 'Photobooth picture with its frame',
  'Foto tidak bisa ditampilkan di sini.': 'The photo can’t be shown here.',
  'Foto tidak bisa ditampilkan di sini. Coba ketuk': 'The photo can’t be shown here. Try tapping',
  'Download foto': 'Download photo',
  ', atau muat ulang halaman.': ', or reload this page.',
  'Bagikan': 'Share',
  'Menyiapkan…': 'Preparing…',
  'Siap, ketuk lagi': 'Ready, tap again',
  'Browser ini tidak bisa membagikan fotonya langsung, jadi yang dibagikan link halaman ini.': 'This browser can’t share the photo itself, so the link to this page is shared instead.',
  'Browser ini tidak bisa membagikan foto. Link halaman ini sudah disalin; tempel di chat, atau unduh fotonya.': 'This browser can’t share photos. The link to this page has been copied; paste it in a chat, or download the photo.',
  'Browser ini tidak bisa membagikan foto. Unduh fotonya, lalu bagikan dari galeri HP-mu.': 'This browser can’t share photos. Download the photo, then share it from your phone’s gallery.',
  'Buat Story Instagram': 'Make an Instagram Story',
  'Di iPhone: tekan lama pada foto →': 'On iPhone: press and hold the photo →',
  'Simpan ke Foto': 'Save to Photos',
  'Foto satu per satu': 'Photos one by one',
  'Tampilan foto': 'Photo view',
  'Foto biasa': 'Photo',
  'Live photo': 'Live photo',
  'Live photo yang tidak bergerak gagal diputar di sini. Unduh saja videonya, atau ketuk Live photo sekali lagi.': 'A live photo that isn’t moving couldn’t be played here. Download the video, or tap Live photo again.',
  'Sebagian live photo belum sampai. Kalau menyusul, videonya muncul di sini.': 'Some live photos haven’t arrived yet. They’ll show up here if they do.',
  'Foto-foto sesi ini bergantian': 'The photos from this session, one after another',
  'GIF': 'GIF',
  'Download GIF': 'Download GIF',
  'Kalau tombolnya tidak bekerja, tekan lama pada GIF-nya untuk menyimpan.': 'If the button doesn’t work, press and hold the GIF to save it.',
  'Link ini pribadi — bagikan hanya ke orang yang kamu mau.': 'This link is private — share it only with people you choose.',
  // halaman unduh: story
  'Story Instagram': 'Instagram Story',
  'Mengambil foto…': 'Getting your photos…',
  'Mengambil live photo…': 'Getting your live photos…',
  'Merekam 3 detik, jangan tutup halaman ini…': 'Recording 3 seconds, please keep this page open…',
  'Story belum bisa dibuat di HP ini. Periksa internet, lalu coba lagi.': 'The Story can’t be made on this phone yet. Check your internet, then try again.',
  'Simpan dulu, lalu pilih dari galeri saat membuat Story di Instagram.': 'Save it first, then pick it from your gallery when you create a Story on Instagram.',
  'Pilih Instagram di menu yang muncul, lalu Story.': 'Choose Instagram in the menu, then Story.',
  'Menu bagikan tidak terbuka. Tekan Simpan, lalu unggah dari Instagram.': 'The share menu didn’t open. Tap Save, then upload it from Instagram.',
  'Bagikan ke Story': 'Share to Story',
  'Tutup': 'Close'
}

// teks yang memuat angka, tanggal, atau nama
const PATTERNS = [
  [/^Foto (\d+) dari (\d+)$/, 'Photo $1 of $2'],
  [/^Ulangi foto (\d+)$/, 'Retake photo $1'],
  [/^Foto (\d+)$/, 'Photo $1'],
  [/^1 foto$/, '1 photo'],
  [/^(\d+) foto$/, '$1 photos'],
  [/^Diambil (.+)$/, 'Taken on $1'],
  [/^Unduh sebelum (.+)\. Setelah itu fotonya bisa dihapus penyelenggara\.$/, 'Download before $1. The organizer may delete the photos after that.'],
  [/^(\d+) dari (\d+) file sudah diterima$/, '$1 of $2 files received']
]

// → terjemahannya, atau null kalau tidak ada di kamus
export function translate(text) {
  const key = text.replace(/\s+/g, ' ').trim()
  if (Object.hasOwn(WORDS, key)) return WORDS[key]
  const found = PATTERNS.find(([pattern]) => pattern.test(key))
  return found ? key.replace(...found) : null
}

const ATTRIBUTES = ['aria-label', 'alt', 'title', 'placeholder']
let lang = 'id'
let observer = null
let replaced = new Map() // node teks → { from, to }
let replacedAttributes = new Map() // elemen → { nama: { from, to } }

export const getLang = () => lang
export const locale = () => (lang === 'en' ? 'en-GB' : 'id-ID')

const keep = node => !!node && !!node.closest('[translate="no"], script, style')

function translateText(node) {
  const known = replaced.get(node)
  if ((known && known.to === node.data) || keep(node.parentElement)) return
  const english = translate(node.data)
  if (english === null) return
  const to = node.data.match(/^\s*/)[0] + english + node.data.match(/\s*$/)[0]
  replaced.set(node, { from: node.data, to })
  if (to !== node.data) node.data = to
}

function translateAttributes(element) {
  if (keep(element)) return
  for (const name of ATTRIBUTES) {
    const value = element.getAttribute(name)
    const known = (replacedAttributes.get(element) || {})[name]
    if (!value || (known && known.to === value)) continue
    const to = translate(value)
    if (to === null) continue
    replacedAttributes.set(element, { ...replacedAttributes.get(element), [name]: { from: value, to } })
    if (to !== value) element.setAttribute(name, to)
  }
}

function translateTree(root) {
  if (root.nodeType === 3) return translateText(root)
  if (root.nodeType !== 1) return
  translateAttributes(root)
  root.querySelectorAll('*').forEach(translateAttributes)
  const walker = document.createTreeWalker(root, 4) // 4 = hanya node teks
  while (walker.nextNode()) translateText(walker.currentNode)
}

function onChange(changes) {
  for (const { type, target, addedNodes, removedNodes } of changes) {
    if (type === 'childList') {
      addedNodes.forEach(translateTree)
      removedNodes.forEach(node => replaced.delete(node)) // hitungan mundur membuat node baru tiap detik
    } else if (type === 'characterData') translateText(target)
    else translateAttributes(target)
  }
}

// yang sudah diganti kode halaman sejak diterjemahkan dibiarkan
function restore() {
  replaced.forEach(({ from, to }, node) => { if (node.data === to) node.data = from })
  replacedAttributes.forEach((names, element) => {
    for (const [name, { from, to }] of Object.entries(names)) if (element.getAttribute(name) === to) element.setAttribute(name, from)
  })
  replaced = new Map()
  replacedAttributes = new Map()
}

// Berlaku sampai diganti lagi; bertahan kalau halamannya dimuat ulang di tab yang sama.
export function setLang(next) {
  const wanted = next === 'en' ? 'en' : 'id'
  if (wanted === lang) return
  lang = wanted
  document.documentElement.lang = lang
  try {
    sessionStorage.setItem(KEY, lang)
  } catch (err) {
    // penyimpanan diblokir: pilihannya tetap berlaku sampai halaman ditutup
  }
  if (lang === 'en') {
    translateTree(document.body)
    observer = new MutationObserver(onChange)
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRIBUTES })
  } else {
    observer.disconnect()
    restore()
  }
}

export function savedLang() {
  try {
    return sessionStorage.getItem(KEY)
  } catch (err) {
    return null
  }
}
