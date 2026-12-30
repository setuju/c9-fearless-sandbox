---
sessionId: session-261229-211254-a00m
---

# Requirements

### Overview & Goals
- Halaman `/replay` harus langsung menampilkan area upload `.jsonl.zst` / `.jsonl` dan tombol `Load Sample Replay` di atas lipatan.
- Blok "Historical game reconstruction" tampil sebagai panel yang dilipat secara default bila dataset lokal (`STL_DATA_DIR`) tidak tersedia.
- Visual disejajarkan dengan `lol_match_event_infographic_generator.html`: dark navy Hextech dengan aksen emas `#c8aa6e`, dan kartu event 16:9.

### Scope
**In scope**
- `public/replay.html` dan `public/replay.js`: struktur `<details>` untuk blok dataset lokal, status terbuka/tertutup berdasarkan ketersediaan dataset.
- `public/styles.css`: token warna dan gaya kartu event untuk halaman replay.
- Kartu event: header event/team/lane/timestamp, gold dan total earned, HP bar, KDA, minimap koordinat, inventory grid.
- Fallback Data Dragon: initials badge bila ikon gagal dimuat atau CORS gagal.
- Pembaruan angka gate di `.junie/AGENTS.md` dan `public/story-guidelines.txt` jika jumlah test berubah.

**Out of scope**
- Perubahan `src/api.mjs`, `src/server.mjs`, dan `_repo_chunks/`.
- Perubahan logika scrubber, filter, chart (`replay-charts.mjs`), dan export briefing (`replay-playback.mjs`).
- Commit, push, dan perubahan `pack_repo.py`.

### User Stories
- Sebagai coach tanpa dataset lokal, saya ingin langsung melihat area upload dan sample, tanpa panel kosong yang memakan layar.
- Sebagai coach dengan dataset lokal, saya ingin membuka blok rekonstruksi historis dengan satu klik.

### Functional Requirements
- Saat dataset lokal tidak terdeteksi, blok `#grid-replay` tampil tertutup dan ringkasannya hanya menampilkan status singkat.
- Saat dataset terdeteksi, blok terbuka otomatis.
- Tombol `Load Sample Replay` (`#load-sample-btn`) dan input `#grid-file-upload` berada di atas lipatan.
- Kartu event tetap 16:9 dengan `min-width: 600px` dan scroll-snap horizontal.
- Semua fitur replay yang sudah ada tetap berfungsi.

### Non-Functional Requirements
- Tidak ada hotlink CDN baru. Font Google yang sudah ada tidak boleh memblokir render.
- Gambar Data Dragon yang gagal dimuat harus jatuh ke initials badge tanpa error yang tidak tertangkap.
- Kontras teks memenuhi WCAG AA pada tema navy.

# Technical Design

### Current Implementation
- `public/replay.html`: blok `section#grid-replay.grid-replay-panel` dengan heading `h2#grid-replay-title` "Historical game reconstruction", status `#grid-replay-status`, `#grid-game-select`, `#grid-load-game`, dan area upload `#grid-file-upload` serta `#load-sample-btn`.
- `public/replay.js`: mengisi status dataset lokal dan mengelola `#grid-game-select` dan `#grid-load-game`.
- `public/history-timeline.mjs`: `renderEventCard()` dan `renderItems()` dipakai bersama oleh halaman history dan replay.
- `public/styles.css`: `.grid-event-timeline`, `.grid-replay-result`, dan `.event-card` (16:9, min-width 600px).
- Test yang mengunci kondisi saat ini:
  - `tests/app.test.mjs:168` mengharapkan `id="grid-replay-title">Historical game reconstruction`.
  - `tests/historyUI.test.mjs:238-242` mengharapkan selector CSS `.grid-event-timeline`, `.grid-replay-result`, dan `.event-card` dengan `aspect-ratio: 16/9`.
  - `tests/historyUI.test.mjs:266-269` mengharapkan ID `timeline-play`, `timeline-pause`, `timeline-step-back`, `timeline-step-forward`, `timeline-speed`, `show-what-went-wrong`, `mistake-overlay`, dan `mistake-overlay-close`.
  - `tests/items.test.mjs:146-150` mengharapkan fallback initials untuk ikon item yang rusak.

### Key Decisions
- **Lipat dengan `<details>`, bukan menghapus DOM.** Heading, ID, dan selector tetap ada di markup, sehingga test `app.test.mjs:168` dan selector lain tetap lulus. Alasannya: tidak perlu mengubah test yang mengunci teks.
- **Status terbuka ditentukan oleh `replay.js`.** Atribut `open` hanya diberikan saat dataset lokal terdeteksi. Alasannya: default tertutup tanpa perlu JS, dan perilaku berubah sesuai data.
- **Restyle lewat token CSS di `styles.css`.** Token baru: `--hex-navy`, `--hex-gold: #c8aa6e`. Alasannya: tidak ada refactor besar, dan halaman lain tidak terpengaruh kecuali yang memakai kelas yang sama.
- **Tidak mengubah struktur `renderEventCard()` secara besar.** Penambahan header, HP bar, dan KDA dilakukan sebagai elemen tambahan yang aman dari `textContent`. Alasannya: `history-timeline.mjs` juga dipakai halaman history.

### Proposed Changes
- `public/replay.html`: bungkus `section#grid-replay` yang berisi status dan kontrol lokal dalam `<details id="grid-replay-details">`. Pindahkan area upload dan sample sebelum `details`, sehingga tampil di atas lipatan.
- `public/replay.js`: set `details.open` berdasarkan hasil cek dataset (`grid-replay-valid-count`, `grid-replay-status`).
- `public/styles.css`: tambahkan token warna Hextech dan gold, gaya `details > summary`, badge tim/lane, dan gaya kartu event sesuai referensi.
- `public/history-timeline.mjs`: tambahkan elemen header (team/lane/timestamp), HP bar, dan KDA di `renderEventCard()` menggunakan `makeElement` dan `textContent`.

### Data Models / Contracts
- Tidak ada perubahan pada API atau payload JSON.
- Kontrak DOM yang dikunci (tidak boleh berubah): `#grid-game-select`, `#grid-load-game`, `#grid-event-timeline .event-card`, `.event-card-splash`, `.event-card-items-grid .event-card-item`, `.event-card-minimap-marker`, `[data-step27-capture="target"]`.

### File Structure
- Dimodifikasi: `public/replay.html`, `public/replay.js`, `public/styles.css`, `public/history-timeline.mjs`.
- Diubah sesuai jumlah test: `.junie/AGENTS.md`, `public/story-guidelines.txt`.
- Tidak disentuh: `src/api.mjs`, `src/server.mjs`, `_repo_chunks/`, `artifacts/*`, `public/lol-intel.json`.

### Risks
- `history-timeline.mjs` dipakai di halaman history. Perubahan kartu bisa merusak tampilan history. Mitigasi: tes `tests/historyUI.test.mjs` dan `tests/smokeEventFilters.test.mjs`, serta pengecekan visual `/history`.
- Mengubah `aspect-ratio` atau `min-width` kartu akan membuat test CSS gagal. Mitigasi: pertahankan nilai `16/9` dan `600px`.
- Hotlink Data Dragon tetap bergantung pada CORS. Mitigasi: fallback initials badge.
- `<details>` harus tetap bisa diakses keyboard: gunakan `<summary>` dengan teks yang jelas.

# Testing

### Validation Approach
- Jalankan `npm test` dan `npm run test:vercel` setelah setiap tahap.
- Jalankan test terkait lebih dulu: `node --test tests/historyUI.test.mjs`, `tests/app.test.mjs`, `tests/items.test.mjs`, dan `tests/smokeEventFilters.test.mjs`.

### Key Scenarios
- `/replay` tanpa `STL_DATA_DIR`: `details#grid-replay-details` tertutup, upload dan `Load Sample Replay` terlihat tanpa scroll.
- `/replay` dengan dataset lokal: `details` terbuka, `#grid-game-select` terisi.
- Load sample: kartu event 16:9 tampil, scrubber dan filter berfungsi.

### Edge Cases
- Data Dragon gagal: initials badge tampil, tidak ada error yang tidak tertangkap.
- Teks heading "Historical game reconstruction" tetap ada di DOM tertutup (dibuktikan oleh `tests/app.test.mjs:168`).
- Halaman `/history` tetap lulus `tests/historyUI.test.mjs`.

### Test Changes
- Tambah test baru di `tests/historyUI.test.mjs`: `details#grid-replay-details` ada, upload dan `#load-sample-btn` berada sebelum `details` dalam urutan DOM.
- Tambah assertion di `tests/historyUI.test.mjs` untuk token `#c8aa6e` di `styles.css` (replay).
- Perbarui angka di `.junie/AGENTS.md` dan `public/story-guidelines.txt` hanya jika jumlah test berubah. Angka saat ini: 264 unit, 12 vercel.
- Test visual headless (`verify:step27`) tidak dijalankan di tahap ini kecuali diminta.

# Delivery Steps

### * Step 1: Lipat blok dataset lokal di replay.html dan replay.js
Blok dataset lokal tertutup secara default dan upload serta sample langsung terlihat.

- Bungkus kontrol dataset lokal di `public/replay.html` dengan `<details id="grid-replay-details">` dan `<summary>` yang jelas.
- Pindahkan area upload `#grid-file-upload` dan `#load-sample-btn` ke atas `details`.
- Di `public/replay.js`, set `details.open` hanya bila dataset lokal terdeteksi.
- Pertahankan semua ID dan heading agar `tests/app.test.mjs:168` tetap lulus.
- Tambah test di `tests/historyUI.test.mjs` untuk urutan DOM dan keberadaan `details`.

###   Step 2: Terapkan gaya Hextech navy dan gold pada halaman replay
Halaman `/replay` memakai token navy dan emas sesuai referensi infografis.

- Tambah token `--hex-navy` dan `--hex-gold: #c8aa6e` di `public/styles.css`, dibatasi ke selector `.grid-replay-panel` dan `.grid-replay-result`.
- Tambah gaya `details > summary`, badge tim dan lane, serta divider emas.
- Pertahankan `.grid-event-timeline` flex row dengan `overflow-x: auto`, `.grid-replay-result` dengan `minmax(0, 1fr)`, dan `.event-card` dengan `aspect-ratio: 16/9` serta `min-width: 600px`.
- Tambah assertion token emas di `tests/historyUI.test.mjs`.

###   Step 3: Perkaya kartu event dengan header, HP bar, KDA, dan inventory
Kartu event menampilkan header event/team/lane/timestamp, gold, HP, KDA, dan inventory dengan fallback aman.

- Di `public/history-timeline.mjs`, `renderEventCard()` menambah header event/team/lane/timestamp menggunakan `makeElement` dan `textContent`.
- Tambah HP bar dan KDA dari `event.stats` dengan nilai null dianggap sebagai "Unavailable", bukan angka palsu.
- Pastikan inventory grid memakai fallback initials badge bila ikon Data Dragon gagal (dicek oleh `tests/items.test.mjs`).
- Jalankan `tests/smokeEventFilters.test.mjs` dan `tests/historyUI.test.mjs` untuk memastikan halaman history tidak rusak.

###   Step 4: Jalankan gerbang test dan sinkronkan angka gate
Gerbang `npm test` dan `npm run test:vercel` hijau, dan angka di dokumen sesuai jumlah test.

- Jalankan `npm test` dan `npm run test:vercel`.
- Jika jumlah test berubah, perbarui `.junie/AGENTS.md` dan `public/story-guidelines.txt` sesuai hasil.
- Laporkan daftar file yang diubah dan hasil test.
- Tidak menjalankan commit atau push, serta tidak menyentuh `_repo_chunks/`.