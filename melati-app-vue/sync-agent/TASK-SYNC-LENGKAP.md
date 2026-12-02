# Checklist Implementasi & Uji Coba: Sinkronisasi Detail Barang, Foto & Pencarian Inventori (`Sync Lengkap`)

Dokumen panduan eksekusi langkah demi langkah mengacu pada arsitektur di [SYNC-LENGKAP.md](./SYNC-LENGKAP.md).  
**Aturan Keras:** Jangan menjalankan backfill penuh maupun daemon ke PC Server `M3200` sebelum **Fase 2 (Dry-Run Offline + Canary `TEST_L2` di PC Terpisah)** seluruhnya berstatus lulus.

---

## Ringkasan Progres Utama

- [ ] **Fase 0:** Prasyarat Keamanan Repo, CORS Storage Bucket & Rules *(0.1–0.3 selesai di repo; 0.4 verifikasi fisik `M3200` menunggu eksekusi)*
- [x] **Fase 1:** Pembuatan Skrip Worker Desktop (`sync-agent/sync-catalog-details.cjs`)
- [ ] **Fase 2:** Uji Coba & Simulasi Multi-PC di PC Lain (Dry-Run Offline + Canary `TEST_L2`, Tanpa Emulator)
- [x] **Fase 3:** Backend Cloud Functions (Auto-Prune `.webp` & Patch `loc-base.json.gz`)
- [x] **Fase 4:** Service Frontend Katalog IndexedDB & Delta Sync
- [x] **Fase 5:** Integrasi UI Pencarian Bebas & Detail Foto di Manajemen Stok
- [ ] **Fase 6:** Pre-Flight, Rollout Bertahap ke `M3200` & Pemantauan Biaya 72 Jam

---

## Rincian Tugas Per Fase

### FASE 0: Prasyarat Keamanan, Bucket CORS & Storage Rules
*Tujuan: Menutup celah kebocoran kredensial di Git dan menyiapkan akses baca Storage serta CORS untuk file katalog `.json.gz`.*

- [x] **0.1 Perbarui `.gitignore`**
  - Tambahkan pola agar file sensitif dan state lokal tidak pernah ikut ter-commit:
    - `sync-agent/serviceAccountKey*.json`
    - `sync-agent/catalog_state_*.json`
    - `sync-agent/catalog_state_*.tmp`
    - `sync-agent/_dry_run_out/`
    - `sync-agent/*.log`
- [x] **0.2 Konfigurasi [storage.rules](../storage.rules)**
  - Tambahkan akses `allow read: if isAuthenticated(); allow write, delete: if false;` untuk:
    - `/floors/{floorId}/barcode-photos/{fileName}`
    - `/floors/{floorId}/catalog/{fileName}`
- [x] **0.3 Skrip Setup CORS Bucket Storage (`sync-agent/setup-storage-cors.cjs`)**
  - Buat skrip sekali jalan menggunakan `firebase-admin` (`bucket.setCorsConfiguration`) agar `GET`/`HEAD` file `.json.gz` dari origin lokal (`localhost:5173`) dan origin hosting produksi tidak diblokir CORS browser.
- [ ] **0.4 Verifikasi Path Folder Lokal di `M3200` & Contoh `serviceAccountKey.json`**
  - Pastikan folder fisik `FotoBarangJanganDihapus(Atas)` dan `FotoBarangJanganDihapus(Bawah)` pada harddisk `M3200` tercatat untuk konfigurasi `.env` / argumen (plus fallback ke UNC `\\M3200\...`).

---

### FASE 1: Pembuatan Worker Katalog Desktop (`sync-agent/sync-catalog-details.cjs`)
*Tujuan: Membuat worker Node.js independen dari [sync-agent-inventory.cjs](./sync-agent-inventory.cjs) yang dapat mengompres foto WebP, mengekstrak `size`, mendeteksi edit secara lokal, dan mendukung mode uji aman di PC lain.*

- [x] **1.1 Setup Argumen CLI & Konfigurasi Aman**
  - Dukung argumen lantai: `L1` (`core_dbtokomasmelatibawah`) & `L2` (`core_dbtokomasmelatiatas`).
  - Wajib sediakan flag pengujian sebelum menyentuh produksi:
    - `--dry-run`: hanya membaca MySQL + sample foto lokal, output ke `sync-agent/_dry_run_out/`, **0 request ke Firebase**.
    - `--audit-parser`: cek distribusi parsing kolom `Pabrik` pada seluruh baris aktif/sample untuk mengaudit akurasi regex `size`.
    - `--backfill`: sinkronisasi awal khusus `ID Barang` yang aktif di `floors/{floorId}/barcodes` Firestore.
    - `--limit=N`: batasi jumlah item yang diproses saat testing.
    - `--once`: jalankan 1 siklus lalu keluar (untuk tes manual atau cron).
    - `--photo-dir-override="PATH"`: timpa prefix `\\M3200\FotoBarangJanganDihapus(...)` ke folder sample lokal saat uji di PC non-`M3200`.
    - `--target-floor=TEST_L2`: arahkan output Storage/Firestore ke floor uji terisolasi (tanpa menyentuh `L1`/`L2`).
    - `--cleanup-test`: hapus bersih data & foto pada floor uji (`TEST_L2`) setelah testing selesai.
    - `--rebuild-base`: paksa bangun ulang `details-base.json.gz` (untuk job jam 02:30 WITA).
- [x] **1.2 Implementasi Parser 3-Lapis Kolom `Pabrik` (`extractSize`), Normalisasi Null-Safe & Unit Test**
  - Tangani pola `CM` / range (`P 43CM`, `UBS 35 CM`, `MJJ 16-17CM`, `HTM 17-18CM`).
  - Tangani pola keyword (`SIZE 19`, `SIZE 8`, `LG SIZE 17`, `ILY S10`, `CRM S11`).
  - Tangani fallback angka ekor cincin (`LG 15` -> `^[A-Z]{1,6}\s+(\d{1,2}(?:[.,]5)?)\s*$` dengan `4 <= n <= 35`).
  - Pastikan input `null`, `""`, `"-"`, `Pabrik` tanpa ukuran, serta `Berat EK`/`Persen Kadar`/`AlamatFoto` kosong menghasilkan nilai default aman (`""` / `null` / `pv: 0`) tanpa throw.
  - Tulis unit test di `tests/` untuk memverifikasi semua pola nyata dan kasus nilai `null`/kosong tersebut.
- [x] **1.3 Implementasi Kompresor WebP (`sharp`) + Mapper Path Lokal**
  - Konversi PNG sumber -> WebP maks sisi `600px`, quality `75`, tanpa metadata EXIF berlebih.
  - Upload langsung via `firebase-admin` Storage ke `floors/{floorId}/barcode-photos/{BARCODE}.webp` dengan `cacheControl: 'public, max-age=31536000'` dan token unduh `pt`.
- [x] **1.4 Query MySQL Read-Only & Deduplikasi `MAX(Primary)`**
  - Query backfill per batch 500 `ID Barang` aktif dari Firestore (mengambil baris dengan `Primary` tertinggi jika kode pernah duplikat).
  - Query incremental `WHERE Primary > lastPrimary ORDER BY Primary ASC`.
  - Query edit detector berkala (`SELECT` keyset by `Primary` batas batch ringan agar tidak membebani InnoDB kasir).
- [x] **1.5 State Lokal Atomic JSON & Zero-Change Suppression**
  - Simpan hash `(Keterangan, Persen Kadar, Pabrik, AlamatFoto)` + `mtimeMs/size` file foto ke `catalog_state_{floorId}.json` (tulis via `.tmp` lalu rename atomik).
  - Hanya naikkan `pv` (photo version) dan upload ulang jika foto baru ada atau `mtimeMs/size` berubah.
  - Hanya tulis dokumen delta `floors/{floorId}/catalogDeltas/{deltaId}` ke Firestore bila ada minimal 1 item baru/berubah.
  - Tambahkan retensi: saat `--rebuild-base` malam hari, hapus dokumen `catalogDeltas` lama (> 2 hari sebelum `base.generatedAt`).

---

### FASE 2: Uji Coba di PC Lain Sebelum Menjalankan di `M3200` *(Mandatory Gate — Tanpa Emulator)*
*Tujuan: Memastikan akurasi parser, efisiensi ukuran foto/index, CORS/rules Storage asli, dan keamanan read/write multi-PC langsung dari PC testing tanpa butuh Java/Emulator dan tanpa menyentuh data `L1`/`L2` maupun `M3200`.*

- [ ] **2.1 Uji Dry-Run Terhadap DB Nyata dari PC Lain (Read-Only LAN, `0` Firebase)**
  - Dari PC testing (yang sudah terhubung ke DB seperti DBeaver), jalankan:
    - `node sync-catalog-details.cjs L1 --dry-run --audit-parser`
    - `node sync-catalog-details.cjs L2 --dry-run --audit-parser`
  - Evaluasi daftar nilai kolom `Pabrik` yang belum terbaca oleh `extractSize`; perbaiki regex bila masih ada pola umum yang terlewat.
  - Salin 30–100 sample file PNG (`Atas` & `Bawah`) ke PC testing dan jalankan `--dry-run --limit=100 --photo-dir-override=...`:
    - Target validasi: rata-rata ukuran `.webp` **<= 30 KB**, output `details-base.json.gz` terbentuk valid ke `_dry_run_out/` tanpa error.
- [ ] **2.2 Uji Tampilan & Search Offline di Vite Dev Server (`npm run dev`)**
  - Arahkan mode dev lokal ke hasil `_dry_run_out/` untuk menguji halaman **Cari Barang** & **Rincian Barcode** di `http://localhost:5173` tanpa menyentuh cloud.
  - Pastikan item dengan `Pabrik`/`size`/`foto` kosong tampil aman (`"-"` + ikon placeholder) dan tidak lolos palsu di filter numerik (`null <= max`).
- [ ] **2.3 Canary Test Cloud Nyata di Floor Terisolasi `TEST_L2` (50–100 Item)**
  - Deploy `storage.rules` & jalankan `setup-storage-cors.cjs` lebih dulu, lalu jalankan Sync Agent untuk sample kecil:
    - `node sync-catalog-details.cjs L2 --target-floor=TEST_L2 --backfill --limit=100 --once`
  - Buka frontend web (`npm run dev` mode katalog `TEST_L2`) bersamaan dari **3–4 browser/profil** (`Chrome`, `Chrome Incognito`, `Edge`, atau PC lain via IP LAN):
    - [ ] **Cold Sync & CORS Asli:** Pastikan download `.json.gz` dari Firebase Storage lolos CORS dan tersimpan di **IndexedDB**.
    - [ ] **Warm Reload & Cooldown:** Buka-tutup modal `BarcodeRincianModal` & panel `Cari Barang` berulang kali dalam 2 menit -> pantau DevTools Network bahwa **0 query berulang** dan **0 unduh ulang `.json.gz`**.
    - [ ] **Search Atribut Bebas:** Verifikasi filter kombinasi (nama, range berat, kadar, size `CM`/`SIZE`, lokasi `Stok Brankas`) berjalan < 50 ms dengan hasil akurat.
    - [ ] **Edit Jarang (Nama/Kadar/Foto):** Ubah data uji / ganti 1 sample PNG -> jalankan `--target-floor=TEST_L2 --once` -> pastikan hanya 1 item berubah, `pv` naik `+1`, dan foto di UI ikut terbarui.
    - [ ] **Aktif-Only & Simulasi `laku`/`void`:** Ubah 1 barcode test di `floors/TEST_L2/barcodes` menjadi `laku` -> foto langsung tersembunyi di UI; kembalikan (`void`) -> foto muncul kembali.
    - [ ] **Putus Koneksi / Cleanup Uji:** Uji simulasi gagal upload (pastikan watermark `lastPrimary` tidak melompat), lalu jalankan `node sync-catalog-details.cjs L2 --target-floor=TEST_L2 --cleanup-test` untuk membersihkan seluruh data uji `floors/TEST_L2`.

---

### FASE 3: Pembaruan Backend Cloud Functions
*Tujuan: Otomatisasi pembersihan foto barang arsip dan pembaruan snapshot lokasi harian secara hemat read.*

- [x] **3.1 Auto-Prune Foto di `performBarcodeArchiving` ([barcodes.js](../functions/services/barcodes.js))**
  - Saat barcode berstatus `laku`/`mutasi` > 30 hari dipindahkan ke `barcodesHistory`, hapus `floors/{floorId}/barcode-photos/{barcodeId}.webp` via `admin.storage().bucket().file(...).delete({ ignoreNotFound: true })` secara paralel aman tanpa menggagalkan batch archiving bila foto tidak ada.
- [x] **3.2 Patch Harian `loc-base.json.gz` pada `scheduledArchiveInactiveBarcodes`**
  - Baca `loc-base.json.gz` kemarin dari Storage (jika belum ada, lakukan 1x inisialisasi full aktif; hari-hari berikutnya cukup query delta `barcodes where lastUpdated > prevLocAt`), hapus barcode yang baru diarsip, kompres ulang ke Storage, dan update `meta/catalogIndex.locVersion` & `locAt`.
- [x] **3.3 Unit Test & Cek Sintaks Functions**
  - Tambah unit test untuk logic pembersihan path foto & patch `loc-base`, lalu verifikasi `node --check`.

---

### FASE 4: Service Katalog IndexedDB di Frontend (`src/services/catalog-index-service.js`)
*Tujuan: Menjamin semua PC staf memiliki index pencarian lokal yang cepat, sinkron delta ringan, dan hemat read.*

- [x] **4.1 Pengelolaan IndexedDB per Lantai (`L1` / `L2`)**
  - Simpan object store terpisah per lantai (`detailsBase`, `locBase`, `mergedMeta`, `deltasApplied`) beserta timestamp `lastCheckedAt`.
- [x] **4.2 Pipeline Sinkronisasi Ringan (`syncCatalogIndex`)**
  - Baca 1 doc `floors/{floorId}/meta/catalogIndex`.
  - Bandingkan `detailsVersion` & `locVersion` dengan IndexedDB; hanya download `.json.gz` dan dekompres (`DecompressionStream('gzip')` / fallback) bila versi di server lebih baru.
  - Tarik `catalogDeltas` (`where createdAt > lastDeltaAt`) dan `barcodes` (`where lastUpdated > locAt`) untuk merangkai state lokasi & detail terkini di browser.
  - Terapkan **cooldown 2 menit** agar perpindahan tab/modal tidak mengulang query, plus opsi paksa refresh untuk tombol manual.
- [x] **4.3 Engine Pencarian & Filter Lokal + Helper URL Foto (Null-Safe)**
  - Buat fungsi `searchCatalogItems(filters)` mendukung: query bebas (`barcode`, `nama`, `pabrik`, `noNota`), `location` (`all_active` / spesifik seperti `brankas`), `category`, `kadar`, `beratMin`, `beratMax`, `sizeQuery` dengan guard ketat (`typeof === "number" && Number.isFinite(...)` untuk filter angka; `(val || "")` untuk string; dan aman saat item baru belum memiliki entry detail desktop).
  - Saring nilai kosong/`null` saat membentuk daftar opsi unik `Kadar` & `Size` untuk dropdown filter.
  - Sediakan helper `getBarcodePhotoUrl(floorId, barcode, itemDetail, location)` yang mengembalikan URL WebP dengan `?v=${pv}` **hanya bila** `location` masih aktif (`!["laku", "mutasi"].includes(location)` dan `pv > 0`).

---

### FASE 5: Integrasi UI Web ([ManajemenStokView.vue](../src/views/inventory/ManajemenStokView.vue) & [BarcodeRincianModal.vue](../src/components/inventory/BarcodeRincianModal.vue))
*Tujuan: Memudahkan staf mencari barang di brankas/lokasi lain dengan foto dan rincian lengkap tanpa mengorbankan performa UI.*

- [x] **5.1 Tambah Tab/Panel "Cari Barang" di `ManajemenStokView.vue`**
  - Tampilkan di navigasi inventori saat `isBarcodeEnabled === true`.
  - Filter cepat: Lokasi (opsi cepat `Stok Brankas`, `Display`, `Belum Posting`, `Semua Aktif`), Input Cari Bebas, Kategori, Kadar, Berat Min–Max, Size, dan tombol **"Muat Terbaru"** (indikator waktu sync terakhir).
  - Tabel hasil berpaginasi (15–25 baris/halaman), thumbnail foto `loading="lazy"` (fallback placeholder ikon bila `pv === 0` atau `@error`), fallback `"-"` untuk atribut kosong (`size`/`pabrik`/`berat`/`kadar`), badge lokasi fisik saat ini, dan modal zoom saat foto/baris diklik.
- [x] **5.2 Perkaya Tabel & Pencarian di `BarcodeRincianModal.vue`**
  - Panggil `syncCatalogIndex` saat modal dibuka (terlindung cooldown 2 menit).
  - Gabungkan data `categoryBarcodes` dengan detail dari `catalog-index-service` di memori (0 extra Firestore reads), tetap aman merender `"-"` jika barcode belum tersinkron detailnya.
  - Tambah kolom Thumbnail Foto, Nama Barang, Berat (`gr`), Kadar (`%`), dan Size (fallback `"-"` jika kosong); perluas kotak cari modal untuk mencocokkan atribut-atribut tersebut; dan tampilkan zoom preview foto aktif saat baris diklik.
- [x] **5.3 Verifikasi Build & Pengujian Frontend (`npm test` & `npm run build`)**

---

### FASE 6: Pre-Flight & Rollout Terkendali ke PC Server `M3200`
*Tujuan: Memindahkan skrip teruji ke produksi `M3200` secara bertahap dengan pantauan ketat metrik Firebase.*

- [ ] **6.1 Deploy Infrastruktur Cloud**
  - Deploy `storage.rules` dan jalankan `node sync-agent/setup-storage-cors.cjs`.
  - Deploy Cloud Functions (`scheduledArchiveInactiveBarcodes` terbarui).
  - Deploy build Vue frontend ke Firebase Hosting.
- [ ] **6.2 Persiapan Environment `M3200` (`C:\Sync\`)**
  - Salin `sync-catalog-details.cjs`, file `.env` konfigurasi path drive lokal folder foto `Atas` & `Bawah`, dan `serviceAccountKey.json` ke `C:\Sync\`.
  - Install dependensi di `C:\Sync\` (`sharp`, `firebase-admin`, selain `mysql2` yang sudah ada) dan jalankan uji cepat:
    - `node sync-catalog-details.cjs L2 --dry-run --limit=20` (pastikan akses disk lokal foto & `sharp` WebP sukses tanpa error).
- [ ] **6.3 Backfill Bertahap & Registrasi Service NSSM Terpisah**
  - Jalankan backfill awal **Lantai 2 (`L2`) terlebih dahulu** di luar jam sibuk toko:
    - `node sync-catalog-details.cjs L2 --backfill`
  - Cek langsung fitur **Cari Barang** & **Rincian Barcode** di web dari beberapa PC staf untuk Lantai 2.
  - Setelah Lantai 2 terverifikasi lancar, jalankan backfill **Lantai 1 (`L1`)**:
    - `node sync-catalog-details.cjs L1 --backfill`
  - Daftarkan 2 service daemon terpisah via **NSSM** di `C:\Sync\` (terpisah dari `MelatiSyncL1`/`MelatiSyncL2`) dengan log rotasi `10MB`:
    - `MelatiCatalogL1` -> `node sync-catalog-details.cjs L1`
    - `MelatiCatalogL2` -> `node sync-catalog-details.cjs L2`
  - Verifikasi `sc query MelatiCatalogL1` dan `sc query MelatiCatalogL2` berstatus `RUNNING`.
- [ ] **6.4 Audit Pasca-Rilis (24–72 Jam Pertama)**
  - Pantau log lokal `C:\Sync\catalog_l1_*.log` & `catalog_l2_*.log`.
  - Pantau **Firebase Console -> Usage & Billing** (Firestore Reads/Writes, Storage Size, Storage Bandwidth, Functions Invocations) setelah jam tutup toko selama 3 hari berturut-turut untuk memastikan tidak ada lonjakan tidak wajar saat seluruh PC staf mengakses bersamaan.

---

## Log Tracking Eksekusi

| Tanggal | Fase | Target | Hasil / Status | Catatan / PIC |
| :--- | :--- | :--- | :--- | :--- |
| 30-11-2026 | Perencanaan | Penyusunan `SYNC-LENGKAP.md` & `TASK-SYNC-LENGKAP.md` | Selesai | Menunggu konfirmasi untuk mulai Fase 0–2 |
| 30-11-2026 | Implementasi Kode | Fase 0 (0.1–0.3), 1, 3, 4, 5 | Selesai (`npm test` 22/22 pass, `npm run build` pass) | Siap eksekusi Fase 2 (uji LAN DB & Canary `TEST_L2`) |
