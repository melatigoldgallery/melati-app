# Fix Plan 006: Single Source of Truth Kolom `JUMLAH` dari Data Barcode

**Tanggal**: 15 Desember 2026  
**Status**: Diterapkan Lokal (Revisi Opsi A — `barang-display` tetap mengikuti `stocks/barang-display`)  
**Cakupan**: Read-side / tampilan kolom `JUMLAH`, `Total Fisik`, dan summary cards di `ManajemenStokView.vue` memakai indeks barcode riil (`catalogIndex`) untuk lokasi non-Display yang sama dengan `BarcodeRincianModal.vue`. Khusus `barang-display` (dan `stok-komputer`) tetap membaca `stocks/{subDoc}` agar update manual Display langsung terlihat di kolom `JUMLAH`. Tombol **Update** manual Display tetap dipertahankan.

---

## 1. Latar Belakang & Analisis Masalah

- **Split-brain data**: Kolom `JUMLAH`, `Total Fisik`, dan summary cards di [ManajemenStokView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/ManajemenStokView.vue#L287) membaca counter `floors/{floorId}/stocks/{subDoc}`, sedangkan [BarcodeRincianModal.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue#L839-L890) membaca data riil dari `catalogIndex` (`loc-base.json.gz` + delta `barcodes`). Akibatnya angka `JUMLAH` sering berbeda dari isi modal (mis. `0` padahal ada 2 barcode, atau `10` padahal rincian warna `5 + 2 = 7`).
- **`ManajemenStokView.vue` belum memuat `catalogIndex`**, sehingga tidak punya akses ke jumlah barcode riil saat halaman dibuka.
- **Bug terkait di jalur tampilan/sync**:
  - [BarcodeRincianModal.vue:L1097](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue#L1097) memanggil `emit("reverted")` tanpa payload sehingga `handleRevertSuccess({ category, location, subType })` di [ManajemenStokView.vue:L1170](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/ManajemenStokView.vue#L1170) error `TypeError`.
  - Restore barcode dari `barcodesHistory` di [BarcodeRincianModal.vue:L974-L987](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue#L974-L987) menulis langsung ke `barcodes` tanpa menandai `catalogIndex` kotor.
  - `deleteSingleBarcode`, `deleteBarcodesBatch`, `revertMutationLog` ([barcode-service.js:L100-L116](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/barcode-service.js#L100-L116)), dan `resolveBarcodeDiscrepancy` ([inventory-service.js:L785-L920](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/inventory-service.js#L785-L920)) belum memanggil `markCatalogLocDirty(floorId)` (berbeda dari `resolveSingleSyncItem` & `resolveAllBarcodeDiscrepancies` yang sudah memanggilnya).

---

## 2. Arsitektur & Solusi Teknis

Gunakan `catalog-index-service.js` yang sudah ada (sudah dipakai `BarcodeRincianModal.vue` & `CatalogSearchPanel.vue`) dengan **`syncDetails: false`**:

- **Sumber data tunggal**: Tambah helper murni `countBarcodesByLocAndCat(locsMap)` di `catalog-search.js` yang menormalisasi lokasi dengan `canonicalizeLocation(loc).toLowerCase()` dan kategori `.trim().toUpperCase()` — aturan identik dengan `filterBarcodesFromLocsMap` di modal. Ekspos via `getBarcodeCountsByLocationAndCategory(floorId)` di `catalog-index-service.js`.
- **Strategi sinkronisasi hemat reads**: Buka halaman + setelah mutasi + cooldown **5 menit** (`SYNC_COOLDOWN_MS` bawaan `catalog-index-service.js`).
  - Buka halaman / ganti lantai / `barcodeEnabled` berubah: panggil `syncCatalogIndex(floorId, { syncDetails: false })`.
  - Setelah mutasi lokal (`handleBarcodeUpdateSuccess`, `handleRevertSuccess`, kembali ke tab `agregat`): panggil `syncCatalogIndex(floorId, { syncDetails: false })`. Tanpa flag `force`, panggilan ini hanya menarik delta bila `markCatalogLocDirty` sudah dipanggil atau cooldown 5 menit habis.
  - Saat `BarcodeRincianModal` merekonsiliasi lokal lewat `reconcileLocalCategoryLocations`, `catalogRevision` naik dan kolom `JUMLAH` otomatis ikut berubah.
- **Fallback & pengecualian aman**: Saat `isBarcodeEnabled` nonaktif, `subDoc === "stok-komputer"`, **`canonicalizeLocation(subDoc).toLowerCase() === "barang-display"`** (revisi Opsi A agar hasil **Update** manual Display langsung tercermin di `JUMLAH` dan cocok dengan `StockUpdateModal`), atau `hasCatalogLocationIndex(floorId)` belum siap (cold start / `meta/catalogIndex` belum ada), tetap baca `stocks/{subDoc}`. `Total Fisik` & summary cards tetap menjumlahkan `getQty` tiap baris aktif agar total selalu sama dengan isi tabel.
- **Estimasi biaya & skala multi-PC (~15 PC bersamaan)**:
  - **Firestore**: 0 full collection scan; 0 extra writes/deletes; saat buka ulang dalam 5 menit = **0 reads**; setelah cooldown/mutasi = **1 read `meta/catalogIndex` + K delta `barcodes` yang berubah**; tanpa listener realtime tambahan.
  - **Cloud Functions**: **0 invocation tambahan**.
  - **Firebase Storage**: `syncDetails: false` tidak mengunduh `details-base.json.gz` maupun `catalogDeltas`; `loc-base.json.gz` ter-cache di IndexedDB dan hanya diunduh ulang bila `locVersion` berubah.
  - **Hosting / Klien**: Tidak ada dependency/aset baru; agregasi 1 pass O(N) di RAM hanya berjalan ulang saat `catalogRevision` berubah.

---

## 3. Daftar File yang Dimodifikasi

| File | Peran Perubahan |
| --- | --- |
| `src/utils/catalog-search.js` | Tambah helper murni `countBarcodesByLocAndCat(locsMap)`. |
| `src/services/catalog-index-service.js` | Tambah wrapper `getBarcodeCountsByLocationAndCategory(floorId)` memakai `state.locs`. |
| `src/services/barcode-service.js` | Panggil `markCatalogLocDirty(floorId)` setelah `deleteSingleBarcode`, `deleteBarcodesBatch`, dan `revertMutationLog` sukses. |
| `src/services/inventory-service.js` | Panggil `markCatalogLocDirty(floorId)` setelah `resolveBarcodeDiscrepancy` sukses. |
| `src/components/inventory/BarcodeRincianModal.vue` | Kirim payload `{ category, location, syncOnly: true }` pada `emit("reverted", ...)`; pasca restore `barcodesHistory`, `await restoreBatch.commit()` lalu panggil `markCatalogLocDirty` + `syncCatalogIndex(..., { syncDetails: false })`. |
| `src/views/inventory/ManajemenStokView.vue` | Sync `catalogIndex` (`syncDetails: false`) saat buka halaman / ganti lantai / kembali ke tab `agregat` / pasca mutasi; arahkan `getQty` (kecuali `stok-komputer`) dan `summary`/`Total Fisik` ke count `catalogIndex` dengan fallback `stocks/{subDoc}`; guard `handleRevertSuccess(payload)` untuk `syncOnly`. Tombol **Update** Display tetap dipertahankan. |
| `tests/catalog-search.test.js` | Unit test `countBarcodesByLocAndCat` cocok dengan panjang `filterBarcodesFromLocsMap` (alias `display`, `belum-posting`, `dp`, case kategori, `detailType` null/mixed-case). |

---

## 4. Tahapan Pengerjaan

1. Tambah `countBarcodesByLocAndCat` di `src/utils/catalog-search.js` dan wrapper `getBarcodeCountsByLocationAndCategory` di `src/services/catalog-index-service.js`.
2. Tambah `markCatalogLocDirty(floorId)` pada helper mutasi/hapus/revert yang belum memilikinya (`barcode-service.js` & `inventory-service.js`).
3. Perbaiki `emit("reverted", ...)` dan restore `barcodesHistory` di `BarcodeRincianModal.vue`.
4. Hubungkan `ManajemenStokView.vue` ke count `catalogIndex` (plus fallback `stocks`, trigger sync buka halaman / ganti lantai / kembali ke tab `agregat` / pasca mutasi, dan guard `handleRevertSuccess`).
5. Tambah unit test di `tests/catalog-search.test.js`, lalu jalankan `npm test` dan `npm run build` untuk verifikasi.

---

## 5. Mitigasi Risiko & Batasan

- **Yang dipertahankan**: Tombol **Update** manual Display (`sub.key === 'barang-display'`), tab `stok-komputer`, alur `LaporanStokHarianView.vue`, cron `daily_stock_reports`, `executeBarcodeMutation`, `syncDesktopSales`/`syncDesktopVoid`, dan logika `stocks/` lainnya tidak diubah.
- **Efek tombol Update manual Display (Revisi Opsi A)**: Karena `barang-display` dikecualikan dari `catalogIndex`, update manual Display langsung mengubah kolom `JUMLAH`, `Total Fisik`, summary cards, `LaporanStokHarianView`, `Riwayat`, dan `daily_stock_reports`. Konsekuensinya, angka `JUMLAH` Display masih bisa berbeda dari isi modal Rincian Barcode sampai Supervisor menyelaraskannya lewat **"Sinkronkan Data"** (`stockMismatchNote` di header modal tetap menandai selisihnya).
- **Jeda lintas-PC maksimal 5 menit**: Perubahan yang dilakukan PC lain (atau sync desktop) baru terlihat di kolom `JUMLAH` PC ini setelah cooldown 5 menit habis, saat halaman dimuat ulang, atau saat modal Rincian Barcode memuat ulang data.
- **Drift write-side di luar cakupan**: Bug counter `stocks/` (`parsed.subType`, clamp `Math.max(0, ...)` terpisah antara `quantity` & `details`, `syncActiveMutasiKodeToBarcodes`, dll.) belum diubah pada tahap ini; `stockMismatchNote` & tombol **"Sinkronkan Data"** tetap berguna untuk menyelaraskan `stocks/` bagi laporan harian.
- **Bypass cache Display**: `loadCategoryBarcodesWithCountGuard` tetap melewatkan cek `count()` otomatis untuk `barang-display` demi hemat reads; jika indeks lokal Display stale, Supervisor memakai tombol **"Muat Langsung Server"** yang langsung merekonsiliasi `state.locs` dan ikut memperbarui kolom `JUMLAH`.
