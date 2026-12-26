# CLAUDE.md — panduan cepat repository ini

Baca file ini dulu; isinya cukup untuk mulai bekerja tanpa membaca seluruh repo.
Perbarui file ini setiap kali struktur, fitur, atau format data berubah.

## Gambaran umum

- Repo ini adalah situs **GitHub Pages** milik `yogifahmihakimi` (`https://yogifahmihakimi.github.io/`).
- Tidak ada build step, framework, package.json, atau test. Semua file statis disajikan apa adanya.
- Bahasa UI dan komentar kode: **Bahasa Indonesia**.
- Saat ini hanya ada satu aplikasi: **Dzikir** di `/dzikir/`.

```
README.md                  daftar aplikasi (singkat)
CLAUDE.md                  file ini
dzikir/
  index.html   (~210 baris) markup: layar utama + 4 <dialog> (daftar, ubah, statistik, pengaturan)
  app.js       (~550 baris) seluruh logika, satu IIFE, vanilla JS, tanpa dependency
  app.css      (~440 baris) gaya; token warna di :root, satu tema krem/coklat
  sw.js        (~50 baris)  service worker untuk offline
  manifest.webmanifest      manifest PWA (standalone, portrait)
  icons/       icon.svg, icon-180.png (apple-touch), icon-192.png, icon-512.png (juga maskable)
  fonts/       amiri-arabic-400.woff2 (subset Arab) + OFL-Amiri.txt (lisensi)
```

## Aplikasi Dzikir (`/dzikir/`)

Tasbih digital berbentuk PWA, dirancang terutama untuk iPhone (dipasang lewat Safari:
Bagikan → Tambah ke Layar Utama) dan berjalan offline.

### Fitur
- **Susunan layar utama** (atas ke bawah): bar judul, lingkaran penghitung, teks dzikir dengan ‹ ›,
  tombol Kurangi 1 / Ulang ke 0, lalu banner instal iOS (bila tampil).
- **Penghitung**: ketuk lingkaran besar (`#tap`) untuk +1; ketukan di luar lingkaran tidak dihitung. Cincin SVG progres (`#ringBar`)
  terisi per putaran target; setelah target tercapai hitungan tetap lanjut dan ditampilkan
  "✓ Tercapai N×". Tombol **Kurangi 1** dan **Ulang ke 0** (pakai `confirm`).
- **Navigasi dzikir**: tombol ‹ › di kiri/kanan teks, atau dialog **Daftar** (ikon garis di kiri atas).
- **Daftar bawaan** (array `DEFAULTS` di `app.js`): Surah Al-Ikhlas 15, Astaghfirullahal 'azhim 1000.
  Tiap item: `{ id, latin, arab, arti, target }`; atas permintaan pemilik, bawaan **hanya berisi judul**
  (`arab` dan `arti` kosong). Bila menghapus item bawaan, pindahkan ID-nya ke `OLD_DEFAULT_IDS` agar tidak
  dianggap dzikir buatan sendiri. Agar daftar yang sudah tersimpan di perangkat ikut berubah (sekali),
  naikkan `LIST_REV`; `migrateList()` mempertahankan hitungan dan dzikir buatan sendiri.
- **Dzikir sendiri**: tambah/ubah/hapus (latin wajib; arab, arti opsional; target 0 = tanpa target,
  maks 100000; chip cepat 33/99/100/1000/tanpa target). ID custom = `'c' + Date.now().toString(36)`.
  Item terakhir tidak bisa dihapus.
- **Statistik**: hari ini, 7 hari terakhir, sepanjang waktu, rincian per dzikir hari ini, dan per hari.
  Riwayat disimpan per tanggal lokal, dipangkas setelah 400 hari (`HISTORY_DAYS`).
- **Pengaturan**: Getar (default on), Suara klik (off), Lanjut otomatis ke dzikir berikutnya saat
  target pertama tercapai (off), Layar tetap menyala/Wake Lock (off). Plus: ulang semua hitungan,
  kembalikan daftar bawaan (dzikir custom dipertahankan di akhir), hapus semua data.
- **Keyboard (desktop)**: Spasi/Enter/↑ = +1, Backspace/↓ = −1, ←/→ = ganti dzikir.
- **Petunjuk instal iOS**: banner `#installTip` muncul di iOS bila belum standalone dan belum ditutup.
- Toast (`#toast`) untuk umpan balik singkat.

### Penyimpanan data (`localStorage`, key `dzikir.v1`)
```js
{
  v: 1,
  listRev: 2,          // revisi daftar bawaan yang sudah diterapkan di perangkat (LIST_REV)
  list: [{ id, latin, arab, arti, target, count }],   // count = hitungan saat ini per dzikir
  currentId: 'al-ikhlas',
  settings: { haptic: true, sound: false, autoNext: false, wake: false },
  history: { 'YYYY-MM-DD': { total, by: { [dzikirId]: n } } },
  allTime: 0,
  tipDismissed: false
}
```
- `load()` menggabungkan data tersimpan dengan `fresh()` sehingga field baru otomatis punya default.
  Jika menambah field baru, tambahkan default di `fresh()`; untuk perubahan format yang tidak
  kompatibel, naikkan `v` / ganti key dan tulis migrasi.
- "Ulang ke 0" hanya mereset `count`, **tidak** menghapus statistik. "Kurangi 1" hanya mengurangi
  statistik hari ini bila hitungan itu memang tercatat hari ini.
- Tidak ada server/backend; data hanya di perangkat.

### Detail teknis penting
- **Getar di iOS**: Safari tidak punya `navigator.vibrate`; getar didapat dari `<input type="checkbox" switch id="hapticSwitch">`.
  Sejak **iOS 26.5**, klik lewat JS (`label.click()`) tidak lagi bergetar; hanya ketukan jari langsung
  pada switch atau `<label for>`-nya. Karena itu di iOS lingkaran ditutup `<label id="tapHaptic">`
  transparen (di dalam `.tap-circle`), dan klik label itu memicu getar.
  Lapisan hanya tampil bila iOS dan Getar menyala (`syncHapticLayer()`); switch harus terpasang,
  tidak `display:none` (CSS `.haptic-switch`). Denyut ekstra saat target tercapai (`hapticPulse.click()`)
  hanya terasa di iOS < 26.5. Di Android pakai `navigator.vibrate`. Jangan ganti kembali ke `label.click()`.
- **Ketukan meleset di iOS**: Safari mengalihkan ketukan di dekat lingkaran ke tombol/label (angka naik tanpa getar).
  Dicegah di `app.js`: posisi jari dari `pointerdown` dicek `insideRing()`, dan click dibatalkan bila di luar cincin.
  Jangan mengandalkan koordinat `click`, karena Safari menggesernya.
- **Jari bergeser saat mengetuk**: browser tidak mengirim `click` bila jari sedikit bergeser, jadi sentuhan dihitung di
  `touchend` (mulai di dalam cincin, diangkat paling jauh `SLIDE_SLACK` px di luarnya). `click` dalam 1 detik setelah
  sentuhan tidak dihitung lagi (`onTapClick`); hanya mouse/keyboard/VoiceOver yang menghitung lewat `click`.
  `touch-action: none` pada lingkaran mencegah `touchcancel`. Di iOS 26.5+ ketukan bergeser dihitung tapi mungkin tanpa getar.
- **Suara**: Web Audio (oscillator sine), `navigator.audioSession.type = 'ambient'` agar ikut sakelar senyap iPhone.
- **Wake Lock**: diminta ulang saat `visibilitychange`.
- **Dialog**: elemen `<dialog class="sheet">` + `showModal()`, tombol `[data-close]` menutup, ketuk backdrop menutup.
- **Font Arab**: Amiri (subset woff2, `unicode-range` Arab) dengan fallback Geeza Pro/Noto Naskh.
- **Tema**: token CSS di `:root`, satu tema krem/coklat muda dengan aksen hijau tua. Atas permintaan pemilik
  **tidak ada mode gelap**; tampilan sama walau iPhone dalam mode gelap. Pemilik tidak mau strip coklat di belakang
  status bar. `black-translucent` sengaja tidak dipakai (tulisan jam selalu putih, tak terbaca di atas krem); iOS membaca
  meta ini saat pemasangan, jadi pemasangan lama tetap memakainya sampai dipasang ulang. Mendukung safe-area
  (`env(safe-area-inset-*)`), `max-height: 640px`, dan `prefers-reduced-motion`.
- **Ruang kosong di bawah (iOS standalone)**: viewport awal kurang setinggi status bar (bug WebKit 301108). Diatasi dengan
  `min(100lvh, calc(100dvh + var(--safe-t)))` pada `html` dan `.app` di `@media (display-mode: standalone)`; jangan dihapus.
- Elemen DOM diambil sekali ke objek `el` di awal `app.js`; render dibagi `renderText()` dan `renderCount()`.

### Service worker (`sw.js`) — WAJIB diingat
- Strategi: cache-first + perbarui cache di latar (stale-while-revalidate), fallback `index.html` untuk navigasi.
- Cache bernama `VERSION` (saat ini `'dzikir-v10'`); cache lama dihapus saat activate.
- Instalasi mengambil aset dengan `cache: 'reload'` (melewati cache HTTP GitHub Pages), dan saat `activate`
  halaman yang masih memakai versi lama dimuat ulang otomatis (`client.navigate`).
- **Setiap kali file di `dzikir/` diubah, naikkan `VERSION` di `dzikir/sw.js`** (mis. `dzikir-v2`),
  dan jika menambah file aset baru, daftarkan juga di array `ASSETS`.

## Cara kerja di repo ini
- Uji lokal: `cd /path/ke/repo && python3 -m http.server 8000` lalu buka `http://localhost:8000/dzikir/`
  (service worker butuh http/https, bukan `file://`).
- Aplikasi baru sebaiknya dibuat di folder sendiri (`/<nama>/`) dan dicatat di `README.md` serta di file ini.
- Riwayat: aplikasi Dzikir ditambahkan lewat PR #1 (branch `claude/stoic-dirac-iplyyq`).
