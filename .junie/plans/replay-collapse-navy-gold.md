---
sessionId: session-261229-213037-12uq
---

# Requirements

### Overview & Goals

Rapikan halaman `/replay` agar unggah file (`.jsonl.zst` / `.jsonl`) dan tombol Load Sample Replay tampil paling atas. Blok "Historical game reconstruction" disembunyikan dalam lipatan saat dataset lokal tidak tersedia. Visual kartu dan panel mengikuti gaya dark navy + aksen emas `#c8aa6e` dan struktur 16:9 dari `lol_match_event_infographic_generator.html`, dengan fallback aman bila Data Dragon gagal dimuat.

### Scope

**In Scope**
- Lipatan (`details`) untuk blok historis, terbuka hanya bila status GRID tersedia atau bila terjadi error.
- Gaya navy + emas untuk panel replay (`#grid-replay`) dan ringkasan lipatan.
- Fallback splash Data Dragon pada `.event-card`.
- Pembaruan angka gate pada `.junie/AGENTS.md` dan `public/story-guidelines.txt` bila jumlah unit test berubah.

**Out of Scope**
- Scrubber, filter, chart, dan export tidak diubah perilakunya.
- Tidak ada perubahan pada `src/` (server, API, engine).
- Halaman `public/story.html` tidak diubah; angka di sana adalah snapshot historis.
- Tidak ada dependensi baru.

### User Stories

- Sebagai coach tanpa dataset lokal, saya ingin langsung melihat tombol unggah dan sample, sehingga tidak tertahan blok kosong.
- Sebagai pengguna dengan dataset lokal, saya ingin membuka blok historis dengan satu klik, sehingga kontrol rekonstruksi tetap mudah dijangkau.
- Sebagai pengguna yang offline atau Data Dragon diblokir, saya ingin kartu tetap rapi dengan latar navy-emas, sehingga tidak tampak rusak.

### Functional Requirements

- Urutan DOM di `public/replay.html`: `#grid-file-upload` dan `#load-sample-btn` berada sebelum `details#grid-replay-details`.
- Saat `/api/grid/status` mengembalikan `available: false`, `details` tertutup.
- Saat status tersedia, `details` terbuka.
- Saat permintaan status gagal, `details` terbuka agar pesan error `#grid-replay-error` terlihat.
- Ringkasan lipatan menampilkan eyebrow, judul `Historical game reconstruction`, dan badge `#grid-replay-valid-count`.
- Bila gambar splash gagal, kartu mendapat kelas `is-splash-missing` dan latar navy-emas, sementara elemen `img.event-card-splash` tetap ada di DOM.
- Kartu event tetap 16:9 (`aspect-ratio: 16 / 9`).

### Non-Functional Requirements

- Perubahan minimal dan terlokalisasi pada file yang disebut di Technical Design.
- Tidak menambah network request baru selain yang sudah ada.
- Teks tetap berbahasa Inggris seperti halaman saat ini.

# Technical Design

### Current Implementation

- `public/replay.html` (baris ~37-75): section `#grid-replay.grid-replay-panel` sudah berisi upload dan sample di atas, lalu `details#grid-replay-details.grid-replay-details` dengan `summary.grid-replay-summary`. Judul `h2#grid-replay-title` masih berisi teks lama.
- `public/replay.js`: `elements.replayDetails` dan pengaturan `elements.replayDetails.open` di `loadGridReplayStatus()` (sekitar baris 575-590) sudah terpasang di working tree, belum di-commit.
- `public/styles.css`: token `--gold: #C8AA6E` sudah ada (baris 18). `.grid-replay-panel` (baris 588) dan `.grid-replay-controls` (baris 590) sudah ada. Belum ada aturan untuk `.grid-replay-details` atau `.grid-replay-summary`. `.event-card` (baris 640) sudah `aspect-ratio: 16 / 9`.
- `public/history-timeline.mjs` `renderEventCard()` (baris 323-330): `img.event-card-splash` dibuat dengan `src` Data Dragon, tanpa listener `error`. Ikon item sudah punya fallback placeholder (baris 290-299), sehingga pola itu dijadikan acuan.
- Palet acuan dari `lol_match_event_infographic_generator.html`: `#060c14` (bg), `#0b1522` (panel), `#0f1e30` (card), `#1f3a56` (border), `#c8aa6e` (gold). Stage infografis memakai `#infographic-card { aspect-ratio: 16 / 9 }`.
- `vercel.json` CSP: `img-src 'self' data: https://ddragon.leagueoflegends.com`, sehingga Data Dragon diizinkan. Fallback tetap diperlukan saat jaringan gagal atau diblokir.

### Key Decisions

- **Lipatan default tertutup dan dibuka oleh status.** Alasannya, state tersedia atau tidak ditentukan oleh `/api/grid/status` yang sudah ada, tanpa endpoint baru.
- **Error status membuka lipatan.** Pesan error di `#grid-replay-error` harus terlihat; ini menyimpang sedikit dari "collapse saat tidak tersedia" tetapi tidak menyembunyikan kegagalan.
- **Fallback splash memakai kelas, bukan menghapus elemen.** `img.event-card-splash` tetap ada agar selector di `scripts/verify-step27.mjs` (baris 440, 519, 610) dan tes `historyUI.test.mjs:79-83` tetap valid.
- **16:9 hanya pada `.event-card`.** Panel replay tidak dipaksa 16:9 agar layout kontrol (`.grid-replay-controls`) tidak rusak; struktur infografis dipertahankan pada kartu.
- **Palet dipasang dengan selektor terbatas.** Aturan baru di-scope ke `#grid-replay` dan `.event-card.is-splash-missing`, sehingga halaman lain tidak terpengaruh.

### Proposed Changes

- Markup dan `open` state di `replay.html` dan `replay.js` dipertahankan (sudah ada di working tree); tidak diulang.
- `styles.css`: tambahkan aturan `#grid-replay .grid-replay-details`, `.grid-replay-summary` (flex, `list-style: none`, sembunyikan `::-webkit-details-marker`), `.grid-replay-summary-copy`, dan latar navy-emas untuk `#grid-replay`.
- `styles.css`: sesuaikan `.grid-replay-panel > .microcopy` (baris 589) karena catatan `#grid-replay-note` kini berada di dalam `details`.
- `history-timeline.mjs`: pasang listener `error` sebelum `src` diisi, yang menambahkan kelas `is-splash-missing` pada `card`.
- `styles.css`: `.event-card.is-splash-missing > .event-card-splash { display: none; }` dan latar gradien emas-navy pada `.event-card.is-splash-missing`.

### Data Models / Contracts

```js
const splash = makeElement(document, "img", "event-card-splash");
splash.addEventListener("error", () => card.classList.add("is-splash-missing"), { once: true });
splash.src = `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${championKey}_0.jpg`;
```

Tidak ada perubahan kontrak API, payload, atau model data.

### File Structure

File yang diubah:
- `public/replay.html` (sudah terpasang; verifikasi saja)
- `public/replay.js` (sudah terpasang; verifikasi saja)
- `public/styles.css`
- `public/history-timeline.mjs`
- `tests/historyUI.test.mjs`
- `.junie/AGENTS.md` (baris 21, 22, 62, 63)
- `public/story-guidelines.txt` (baris 21, 22, 62, 63)

### Risks

- Working tree sudah berisi perubahan collapse yang belum di-commit. Langkah pertama harus memverifikasi, bukan menerapkan ulang, agar tidak terjadi duplikasi.
- Selector `.grid-replay-panel > .microcopy` tidak lagi cocok untuk `#grid-replay-note` setelah dipindah ke dalam `details`. Harus disesuaikan agar margin tidak hilang.
- Fallback splash tidak mengubah hasil oracle `verify-step27` saat Data Dragon tidak bisa diakses: kriteria `Splash art loaded` tetap `partial` (`SPLASH_BROKEN`). Ini perbaikan UI, bukan perubahan status verifikasi.
- Angka gate harus berubah di dua file sekaligus (`AGENTS.md` dan `story-guidelines.txt`). `public/story.html` berisi angka snapshot historis dan tidak boleh diubah.
- `.event-card` memiliki `min-width: 600px`. Pada layar sempit fallback latar tidak boleh menambah overflow; tidak ada perubahan lebar.

# Testing

### Validation Approach

- Jalankan tes terkait dengan `node --test tests/historyUI.test.mjs tests/app.test.mjs` setelah setiap tahap.
- Gate akhir: `npm test` dan `npm run test:vercel`. Karena UI berubah, juga jalankan `CHROME_BIN=/usr/bin/chromium npm run verify:step27`.
- Angka gate baru dihitung dari jumlah `test(` yang benar-benar lulus, bukan ditebak.

### Key Scenarios

- `#grid-file-upload` dan `#load-sample-btn` berada sebelum `details#grid-replay-details` dalam urutan DOM.
- `details#grid-replay-details` tidak memiliki atribut `open` di HTML awal.
- `loadGridReplayStatus()` mengatur `elements.replayDetails.open = Boolean(status.available)`.
- Judul `id="grid-replay-title">Historical game reconstruction` tetap ada (dikunci `tests/app.test.mjs:168`).
- `styles.css` memuat aturan `#grid-replay .grid-replay-summary` dan `#c8aa6e` atau `var(--gold)` pada blok replay.
- `history-timeline.mjs` memuat listener `error` yang menambahkan `is-splash-missing`, dan `styles.css` memuat `.event-card.is-splash-missing`.
- `verify:step27`: kriteria aspect ratio 16:9 tetap `pass`; hanya `Splash art loaded` yang boleh `partial` bila jaringan Data Dragon tidak tersedia.

### Edge Cases

- Status `available: false`: lipatan tertutup, unggah dan sample tetap terlihat.
- Permintaan status gagal: lipatan terbuka dan `#grid-replay-error` menampilkan pesan.
- Splash gagal dimuat: `img.event-card-splash` tetap ada, kelas `is-splash-missing` ditambahkan, dan latar navy-emas tampil.
- Regresi: selector `.event-card-splash` dengan `object-fit: cover` (`historyUI.test.mjs:245`) dan `Varus_0.jpg` (`historyUI.test.mjs:82`) tidak berubah.

### Test Changes

- **Tetap** `tests/historyUI.test.mjs`: tes collapse yang sudah ada (sekitar baris 311-323).
- **Tambah** satu `test(...)` baru di `tests/historyUI.test.mjs`: memverifikasi aturan CSS navy-emas untuk `#grid-replay`, aturan `.grid-replay-summary`, dan listener splash `error` beserta kelas `is-splash-missing` di CSS dan `history-timeline.mjs`.
- **Perbarui** angka: `npm test` dari 264 menjadi 266 (264 baseline + 2 tes baru), dan di `.junie/AGENTS.md` serta `public/story-guidelines.txt` pada baris 21 dan 62. Angka `npm run test:vercel` tetap 12.
- **Tidak diubah**: `tests/app.test.mjs`, `tests/vercel.test.mjs`, dan `scripts/verify-step27.mjs`.

# Delivery Steps

### ✓ Step 1: Verifikasi dan finalisasi collapse blok historis di /replay
Halaman replay menampilkan unggah dan sample di atas, dengan blok historis tertutup saat dataset tidak tersedia.

- Verifikasi di `public/replay.html` bahwa `details#grid-replay-details` berada setelah `#grid-file-upload` dan `#load-sample-btn`, serta tidak memiliki atribut `open` awal. Perubahan ini sudah ada di working tree dan tidak diterapkan ulang.
- Verifikasi di `public/replay.js` bahwa `loadGridReplayStatus()` mengatur `open` sesuai `status.available` dan membukanya saat error.
- Pastikan `h2#grid-replay-title` tetap berisi teks `Historical game reconstruction` agar `tests/app.test.mjs:168` tetap lulus.
- Jalankan `node --test tests/historyUI.test.mjs` dan pastikan tes collapse yang sudah ada lulus.

### ✓ Step 2: Terapkan gaya navy dan emas pada panel replay di styles.css
Panel `#grid-replay` memakai palet infografis dan ringkasan lipatan tampil rapi.

- Tambahkan aturan scoped `#grid-replay` dengan latar `#0b1522` ke `#060c14`, border `#1f3a56`, dan judul ringkasan memakai `var(--gold)` (`#C8AA6E`).
- Tambahkan `.grid-replay-details`, `.grid-replay-summary` (flex, `list-style: none`, sembunyikan `::-webkit-details-marker`), dan `.grid-replay-summary-copy`.
- Sesuaikan selector `.grid-replay-panel > .microcopy` (baris 589) karena `#grid-replay-note` kini berada di dalam `details`.
- Jangan memaksa 16:9 pada panel; `.event-card` tetap `aspect-ratio: 16 / 9` dan aturan `.event-card-splash { object-fit: cover }` tidak diubah.

### ✓ Step 3: Tambahkan fallback splash Data Dragon pada kartu event
Kartu event tetap rapi dengan latar navy-emas ketika gambar splash gagal dimuat.

- Di `public/history-timeline.mjs` `renderEventCard()`, pasang `splash.addEventListener("error", ...)` sebelum `splash.src` diisi, yang menambahkan kelas `is-splash-missing` pada `card`.
- Elemen `img.event-card-splash` tetap ada di DOM agar selector `verify-step27` dan `tests/historyUI.test.mjs:79-83` tidak berubah.
- Di `public/styles.css` tambahkan `.event-card.is-splash-missing > .event-card-splash { display: none; }` dan gradien emas-navy pada `.event-card.is-splash-missing`.
- Pastikan `.event-card` tetap `aspect-ratio: 16 / 9` dan tidak ada overflow di layar sempit.

### ✓ Step 4: Tambahkan tes dan sinkronkan angka gate
Tes mengunci palet, lipatan, dan fallback splash, serta angka gate sinkron dengan jumlah tes yang lulus.

- Tambahkan satu `test(...)` baru di `tests/historyUI.test.mjs` yang memverifikasi aturan `#grid-replay .grid-replay-summary`, penggunaan `--gold` atau `#c8aa6e`, kelas `is-splash-missing` di CSS, dan listener `error` di `history-timeline.mjs`.
- Ubah angka unit test di `.junie/AGENTS.md` (baris 21 dan 62) dan `public/story-guidelines.txt` (baris 21 dan 62) dari 264 menjadi 266.
- Jangan mengubah `public/story.html`, karena angkanya adalah snapshot historis.
- Jalankan `npm test` (harus 266 pass, 0 fail), `npm run test:vercel` (harus 12 pass, 0 fail), dan `CHROME_BIN=/usr/bin/chromium npm run verify:step27` (harus mencetak `STEP 27 PASSED`).
- Jika `Splash art loaded` menjadi `partial` karena Data Dragon tidak dapat diakses, laporkan sebagai `SPLASH_BROKEN` dan jangan menyebutnya lulus.