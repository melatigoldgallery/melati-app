# Fix Plan 006: Manajemen Stok Khusus Event Pabrik Lain (Non-Barcode, Per-Lantai)

**Tanggal**: 24 Desember 2026  
**Status**: Disetujui Pengguna — Siap Eksekusi (`/ponytail`)  
**Cakupan**: Menambah mode manajemen stok sementara untuk event pabrik lain (label dinamis, default `"Ayu Gold"`), dipisah per lantai (`L1`/`L2`), tracking barcode selalu OFF, memakai 6 kategori card default (`KALUNG`, `LIONTIN`, `ANTING`, `CINCIN`, `GELANG`, `GIWANG`) dengan grid 3 kolom × 2 baris dan input angka total langsung (`detailMode: "default"` tanpa rincian warna), lokasi `Stok Brankas`, `Display`, dan `Admin`, serta toggle di Manajemen Stok dan Laporan Harian (tanpa export Excel).

---

## 1. Latar Belakang & Analisis Masalah

Toko memerlukan pencatatan stok sementara selama event pabrik lain (mis. Ayu Gold, dan bisa diganti namanya sewaktu-waktu untuk event pabrik lain) di menu Manajemen Stok dan Laporan Harian tanpa mengganggu stok toko utama yang sudah berjalan dengan barcode tracking & sync-agent MySQL.

Jika data event digabung ke koleksi `stocks` atau `dailyStockLogs` yang sudah ada:
1. `fetchAllStockData` / `subscribeStocksRealtime` menarik seluruh dokumen `stocks` di setiap PC.
2. `extractLatestPhysicalStockStamp` membaca seluruh key fisik di `stocks`, sehingga update stok event dapat memicu false sync pada `CatalogSearchPanel`.
3. `groupLogsByMainCategory` di `LaporanStokHarianView` akan mencampur log event ke export Excel bulanan toko.
4. Mengaktifkan barcode tracking pada stok event tidak relevan karena seluruh ekosistem barcode (`barcodes`, `clipCodes`, `syncDesktopSales`) hanya terikat pada stok toko.

---

## 2. Arsitektur & Solusi Teknis

1. **Konfigurasi di `floors/{floorId}/settings/inventoryManajemen`**:
   - Menambah objek `externalStock: { enabled: false, label: "Ayu Gold" }` ke dokumen pengaturan lantai yang sudah di-subscribe (0 extra read).
   - Supervisor dapat mengaktifkan/menonaktifkan toggle event dan mengubah nama pabrik kapan saja di `PengaturanManajemenStokView.vue`.
2. **Isolasi Penyimpanan Per-Lantai (0 Risiko ke Stok Toko)**:
   - Stok Event: `floors/{floorId}/externalStocks/{subDoc}` (`brankas`, `barang-display`, `admin`, `stok-komputer`).
   - Log Harian Event: `floors/{floorId}/externalDailyStockLogs/{YYYY-MM-DD}`.
   - Snapshot Edit Harian Event: `floors/{floorId}/externalDailyStockReports/{YYYY-MM-DD}`.
3. **Aturan Tampilan & Efisiensi Multi-PC**:
   - Listener `externalStocks` hanya diaktifkan ketika `externalStock.enabled === true` **dan** user menekan toggle ke mode pabrik lain (0 extra read di luar event atau saat tetap di tab `Stok Toko`).
   - Pada mode pabrik lain, `isBarcodeEnabled` dipaksa `false` (manual input + riwayat), card dibatasi ke 6 kategori default (`KALUNG`, `LIONTIN`, `ANTING`, `CINCIN`, `GELANG`, `GIWANG` + `STOK KOMPUTER`) dengan grid summary 3 kolom × 2 baris dan `detailMode: "default"` (input angka total langsung tanpa rincian warna), lokasi dibatasi ke `brankas` (`Stok Brankas`), `barang-display` (`Display`), dan `admin` (`Admin`), dan cache `localStorage` dipisah per scope (`melati-stock-cache-v2:${floorId}:external`).
   - Di `LaporanStokHarianView.vue`, toggle pabrik lain menampilkan laporan & rincian `Stok Brankas` / `Display` tanpa card Export Excel.
4. **Keamanan (`firestore.rules`)**:
   - Mendaftarkan `externalStocks`, `externalDailyStockLogs`, dan `externalDailyStockReports` ke daftar `invCol` agar role non-inventory (`hrd`) tetap terblokir.

---

## 3. Daftar File yang Dimodifikasi

| File | Peran Perubahan |
|---|---|
| `src/services/inventory-setting-service.js` | Tambah normalisasi `externalStock` (`enabled`, `label`), `EXTERNAL_STOCK_KEYS`, dan helper `resolveScopedTableRows`. |
| `src/services/inventory-service.js` | Tambah mapping `getStockScopeCollections(scope)` serta parameter opsional `stocksCollection` & `logsCollection` pada `fetchAllStockData`, `subscribeStocksRealtime`, `updateStockItem`, `updateKomputerStock`, `cleanupDeletedDetailTypes`. |
| `src/views/pengaturan/PengaturanManajemenStokView.vue` | Tambah card **Mode Event / Pabrik Lain** (switch aktifkan + input nama pabrik dinamis + validasi) di panel kanan khusus Supervisor. |
| `src/views/inventory/ManajemenStokView.vue` | Tambah toggle `Stok Toko` vs `{{ externalLabel }}`, banner status mode event, isolasi `localStorage` cache & listener `externalStocks`, paksa `isBarcodeEnabled = false`, dan filter lokasi hanya `Stok Brankas` & `Display`. |
| `src/views/inventory/LaporanStokHarianView.vue` | Tambah toggle `Stok Toko` vs `{{ externalLabel }}` dengan isolasi cache/snapshot, filter lokasi `Stok Brankas` & `Display`, dan sembunyikan card Export Excel saat mode event. |
| `firestore.rules` | Tambahkan `externalStocks`, `externalDailyStockLogs`, dan `externalDailyStockReports` ke allowlist `invCol` (dan eksklusi `otherCol`). |
| `tests/inventory-ops.test.js` | Unit test untuk `normalizeExternalStockConfig`, `resolveScopedTableRows`, `getStockScopeCollections`, dan `getScopedStockCacheKey`. |

---

## 4. Tahapan Pengerjaan

1. Tambahkan `externalStock` dan helper `resolveScopedTableRows` di `inventory-setting-service.js`.
2. Parameterisasi `stocksCollection` / `logsCollection` & helper `getStockScopeCollections` di `inventory-service.js`.
3. Tambahkan pengaturan toggle & nama pabrik dinamis di `PengaturanManajemenStokView.vue`.
4. Tambahkan toggle mode event, isolasi cache/listener, dan guard keamanan state di `ManajemenStokView.vue` serta `LaporanStokHarianView.vue`.
5. Perbarui `firestore.rules` untuk koleksi event baru.
6. Tambahkan unit test di `tests/inventory-ops.test.js`, lalu jalankan test dan `npm run build`.

---

## 5. Mitigasi Risiko & Batasan

- **Alur Toko Tetap 100% Sama**: Koleksi `stocks`, `barcodes`, `dailyStockLogs`, `daily_stock_reports`, `sync-agent`, dan Cloud Functions tidak diubah.
- **Pencegahan Salah Input Antar Mode**: Toggle selalu default di `Stok Toko`, terkunci saat proses simpan (`saving`), menutup modal aktif saat pindah mode, dan menampilkan banner kuning jelas ketika Mode Event aktif.
- **Retensi Data Event**: Menonaktifkan toggle event hanya menyembunyikan UI; data historis di `externalStocks` tetap aman di Firestore tanpa membebani PC operasional.
