# Fix Plan 005: Optimasi Kebocoran Reads, Writes/Deletes Firestore & Cloud Functions (Non-TTS)

**Tanggal**: 8 Desember 2026 (Revisi 2 — Audit Top-4 Koleksi Reads & Pengaman Logic Bisnis)  
**Status**: Menunggu Konfirmasi Pengguna (`/ponytail`)  
**Cakupan Khusus**: Menekan kebocoran pada **4 koleksi Reads terbesar** (`barcodes`, `stokAksesorisTransaksi`, `barcodesHistory`, `clipCodes`), kebocoran koleksi >1 tahun, dan Cloud Functions — **tanpa mengubah logic bisnis** dan **tanpa rencana perubahan untuk Google TTS** (`getSpeechTTS` / `audio-service.js` / `functions/services/media.js`).

---

## 1. Latar Belakang & Analisis Masalah

Berdasarkan audit metrik Firebase/GCP periode **1–7 Desember 2026** (total biaya **Rp22.313** dalam 7 hari vs rekor sebelumnya maksimal Rp35.000/bulan), **Query Insights 7 hari** (`1.693.341 Reads`, `265.464 Writes+Deletes`), serta **Metrics Explorer Cloud Run**:

### Fokus Utama: 4 Koleksi Penyumbang Reads Terbesar (>96% Total Reads)
1. **`barcodes` — `1.214.820` Reads (`L1: 927.007` + `L2: 287.813` = `71,7%`) + `L1/catalogDeltas` (`35.636` Reads / `1,37 GB`)**:
   - **Self-healing & tombol Refresh modal**: [BarcodeRincianModal.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue#L836-L878) masih memanggil `fetchCategoryBarcodesFromServer()` (tarik penuh kategori+lokasi) pada `force = true` dan saat counter lokasi non-Display (`stocks/{loc}`) berbeda dari `loc-base`, dengan `verifiedMismatchStamps` hanya disimpan di RAM komponen (hilang tiap reload/tutup halaman). Plus [L1127-L1159](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue#L1127-L1159) berpotensi double-load jika modal render >150ms.
   - **Overwrite palsu `lastUpdated` dari `mutasiKode`**: [mutasi-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/mutasi-service.js#L200-L260) (`syncActiveMutasiKodeToBarcodes`, dipanggil tiap buka [MutasiKodeView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/MutasiKodeView.vue#L673)) menimpa `barcodes` + `lastUpdated: serverTimestamp()` secara membabi buta meski data tidak berubah, memicu 15 PC men-download ulang delta `barcodes`.
   - **`loc-base` & `details-base` hanya rebuild malam**: [sync-catalog-details.cjs](file:///d:/Coding/Melati/melati-app/melati-app-vue/sync-agent/sync-catalog-details.cjs#L1109-L1149, L1700-L1726) punya helper `refreshLocBaseSnapshot` yang belum dipanggil otomatis di siklus daemon siang hari, dan `uploadDetailsBase` baru berjalan jam 02:30 WITA (`DELTA_RETENTION_MS = 2 hari`), membuat klien L1 membaca ulang `catalogDeltas` (~38,5 KB/dok -> `1,37 GB`).
   - **Panggilan berulang `checkBarcodesStatus`**: [ClipManager.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/barcode-tracking/ClipManager.vue#L676, L769-L819) me-reset `barcodeStatuses = {}` tiap pilih klip lalu memicu ulang verifikasi Cloud Function (`db.getAll` ke `barcodes`); [BarcodeUpdateModal.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeUpdateModal.vue#L386-L424) menembak `checkBarcodesStatus` tiap jeda 600ms termasuk input ketikan yang belum selesai; [DiscrepancyDashboard.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/barcode-tracking/DiscrepancyDashboard.vue#L1070-L1076) loop `fetchBarcodeCategory` satu per satu untuk `unindexedBarcodes`.
   - **Function Zombie di Cloud Run**: `getCategoryBarcodeStrings` (dihapus dari repo 30 Nov `19cc7a3`, backend lamanya query penuh koleksi `barcodes` pada `512MiB`) dan `revertSingleBarcode` masih ter-deploy & masih menerima request dari sesi/build PC lama.

2. **`stokAksesorisTransaksi` — `178.632` Reads (`L1: 159.837` + `L2: 18.795` = `10,5%`) + Trigger per-Transaksi**:
   - [snapshot-helpers.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/helpers/snapshot-helpers.js#L64-L66) (`aggregateTransactionsUntilByScope`) membaca **seluruh riwayat >1 tahun** (`where("timestamp", "<=", endTs)`) setiap malam (~22.834 dok/malam di L1).
   - [snapshots.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/services/snapshots.js#L26-L52) menjalankan trigger `ensureYesterdaySnapshotOnFirstTxFloor` (`onDocumentWritten` di setiap transaksi aksesoris) + cron ganda `scheduledCreateDailyStockReports` (23:40 WITA) setelah `scheduledCreateDailySnapshot` (23:30 WITA).
   - **Jalur Frontend (`fetchStockReport`)**: [processSale](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/stock-service.js#L87) tetap memanggil `fetchStockReport` (baca `stokAksesoris` + `dailyStockSnapshot` + `stokAksesorisTransaksi` hari ini) saat transaksi hanya berisi `kotak` (`stockLines.length === 0`); setelah transaksi, `PenjualanView`/`DataPenjualanView`/`ReturnBarangView`/`TambahBarangView` memanggil lagi `refreshComputedStocks` atau loop `Promise.all(items.map(refreshSingleStock))` ([accessories.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/stores/accessories.js#L76-L100)) — menggandakan read `stokAksesorisTransaksi` hari ini dan `stokAksesoris`.

3. **`clipCodes` — `140.254` Reads (`L2: 84.698` + `L1: 55.556` = `8,3%`)**:
   - [ManajemenStokView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/ManajemenStokView.vue#L390) memasang `<ClipManager v-else-if="mainTab === 'klipBarang'" />`, sehingga setiap staff berpindah tab keluar-masuk `Klip Barang`, listener [`subscribeClips`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/clip-service.js#L133-L153) (`onSnapshot` seluruh koleksi `clipCodes` tanpa filter/limit) dimatikan lalu dibuat ulang dan **mengunduh penuh semua dokumen `clipCodes` termasuk klip kosong lama (`barcodes: []`)**.
   - Catatan historis: lonjakan awal 1–2 Des ikut disumbang versi pre-`669e96a` (3 Des) yang dulu men-scan penuh `clipCodes` di dalam `executeMutationLogic`; versi baru memakai `array-contains-any` hanya saat mutasi keluar dari `posting`.

4. **`barcodesHistory` — `101.055` Reads (`L1: 54.045` + `L2: 47.010` = `6,0%`) + `35.268` Write/Delete Ops (`18,9K` L2 / `16,3K` L1)**:
   - **Penyebab Reads**:
     - Scan satu-kali `--backfill-archive` di [sync-catalog-details.cjs](file:///d:/Coding/Melati/melati-app/melati-app-vue/sync-agent/sync-catalog-details.cjs#L1540) (`collectInactiveBarcodesByMonth` membaca semua dokumen + index `barcodesHistory`).
     - Di [checkBarcodesStatus](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/services/barcodes.js#L42-L48): **setiap barcode yang belum terdaftar di `barcodes` aktif** (seperti scan/input ratusan barang **Input Baru**, ketikan belum selesai di `BarcodeUpdateModal`, atau reset verifikasi di `ClipManager`) memicu `db.getAll` kedua ke **`barcodesHistory`**!
     - Di [desktop-sync.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/services/desktop-sync.js#L77-L87): barang MySQL berprefix emas (`GOLD_PREFIX_REGEX`) yang belum terdaftar di sistem barcode web selalu miss di `barcodes`, lalu dicek lagi ke `barcodesHistory`.
   - **Penyebab Writes/Deletes berlebih (`Write ops >> Written docs`)**: [barcode-helpers.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/helpers/barcode-helpers.js#L242-L243) menjalankan `t.delete(historyRef)` membabi buta pada **setiap** barcode saat mutasi/penjualan meski dokumen tidak pernah berasal dari arsip.

5. **Kebocoran Akumulasi >1 Tahun Lainnya (Absensi, Servis, Laporan & Listener)**:
   - **Absensi**: [`subscribeTodayLeaves`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/absensi-service.js#L964-L970) memuat seluruh `leaveRequests` `"Disetujui"` sejak >1 tahun; [`SupervisorView.vue`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/absensi/SupervisorView.vue#L825) memanggil `fetchAllLeaves()` setiap ganti bulan.
   - **Servis & Aksesoris**: [`ManajemenServisView.vue`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/servis/ManajemenServisView.vue#L1010) menjalankan `cleanupLegacyServisManagementDocs()` (**4× `getDocs`**) di tiap `onMounted`; listener tanpa `limit` di [LaporanPenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/LaporanPenjualanView.vue#L955-L964), [servis-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/servis-service.js#L136-L152), dan [mutasi-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/mutasi-service.js#L901).
   - **Manajemen Stok Discrepancy**: [`ManajemenStokView.vue`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/ManajemenStokView.vue#L976) belum memanggil `barcodeDiscrepanciesStore.stopSubscription()` pada `onUnmounted`.

---

## 2. Arsitektur & Solusi Teknis (Optimal, Efektif, Efisien & 100% Aman Logic Bisnis)

### A. Solusi Koleksi #1 — `barcodes` & `catalogDeltas`
1. **Validasi Ringan `BarcodeRincianModal` ([BarcodeRincianModal.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue))**:
   - Pada cek mismatch lokasi non-Display (`items.length !== stockQty`), gunakan **`getCountFromServer()`** terlebih dahulu (`1` unit read per `1.000` dok). **Pengaman**: jika jumlah server cocok dengan lokal `items.length`, hindari query dokumen penuh; **jika jumlah berbeda**, jalankan `fetchCategoryBarcodesFromServer()` + `reconcileLocalCategoryLocations()`. Simpan status verifikasi mismatch di `sessionStorage` keyed by `floor:loc:cat:stockStamp`.
   - Tombol **Refresh** (`force = true`): jalankan `syncCatalogIndex(floorId, { force: true })` lalu cek `getCountFromServer()` (hanya tarik penuh `fetchCategoryBarcodesFromServer()` apabila jumlah masih selisih atau index belum ada). Menjaga kemampuan pemulihan manual tetap 100% utuh.
   - Hilangkan risiko double-call antara `watch([location, mainCat])` dan `handleModalShown` dengan flag `lastLoadKey` / dedup promise aktif.
2. **Refresh `loc-base` & Cleanup `catalogDeltas` Otomatis ([sync-catalog-details.cjs](file:///d:/Coding/Melati/melati-app/melati-app-vue/sync-agent/sync-catalog-details.cjs))**:
   - Panggil `refreshLocBaseSnapshot` saat jumlah mutasi `barcodes` sejak `locAt` melewati ambang batas (mis. `>= 50` dok pada siklus incremental) agar klien 15 PC cukup mengambil `loc-base.json.gz` dari Storage + delta minimal. Sertakan pula penerapan `meta.recentDeleted` dan penghapusan key `recentDeleted` usang di `refreshLocBaseSnapshot` (menyamai `patchLocBaseSnapshot` di `barcodes.js`) agar pada skala 40.000++ barcode item yang dihapus permanen siang hari tidak tertinggal di `loc-base.json.gz`.
   - Picu `uploadDetailsBase` + hapus `catalogDeltas` lama lebih cepat apabila jumlah dokumen `catalogDeltas` melewati ambang batas (mis. `>= 15` dok) tanpa menunggu jam 02:30 WITA -> memangkas egress `1,37 GB`.
3. **Stop Overwrite Palsu di `syncActiveMutasiKodeToBarcodes` ([mutasi-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/mutasi-service.js))**:
   - Sebelum menulis `barcodes/{id}`, cek apakah dokumen `barcodes` yang aktif (`isMutated == false`) sudah pernah sinkron atau batch-read statusnya (atau cek `barcodeSyncedAt` / kondisi perubahan `mainCat`/`detailType`). Hanya lakukan `setDoc` ke `barcodes` jika **belum ada atau field berubah**, sehingga `lastUpdated` tidak diperbarui setiap kali user membuka `MutasiKodeView`.
4. **Batch Category Lookup di [DiscrepancyDashboard.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/barcode-tracking/DiscrepancyDashboard.vue)**:
   - Ganti loop `unindexedBarcodes.map(fetchBarcodeCategory)` per item menjadi pemanggilan chunked `checkBarcodesStatus`.

### B. Solusi Koleksi #2 — `stokAksesorisTransaksi`
1. **Snapshot Malam Incremental ([snapshot-helpers.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/helpers/snapshot-helpers.js))**:
   - Di `buildSnapshotStockDataByScope({ yesterdayYmd, scopeConfig })`: ambil snapshot `H-1` (`shiftYmd(yesterdayYmd, -1)`). Jika ada, hitung dari **`stokAkhir(H-1)` + delta transaksi pada rentang `timestamp > prevEnd && timestamp <= endOfDay`** (tetap mendukung seluruh `jenis` termasuk `adjustment` -> `stokSesudah`). **Pengaman**: bila snapshot `H-1` belum ada (celah hari libur/backfill), fallback otomatis ke `aggregateTransactionsUntilByScope()`.
   - Menghapus **~178K reads/minggu** pada `stokAksesorisTransaksi`.
2. **Hapus Trigger per-Transaksi & Duplikasi Cron ([snapshots.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/services/snapshots.js))**:
   - Ganti `ensureYesterdaySnapshotOnFirstTxFloor` (`onDocumentWritten` di tiap transaksi) menjadi **2 cron backup pagi (`05 00 * * *` dan `00 06 * * *` WITA)** untuk verifikasi snapshot kemarin sebelum toko buka — 0 invocation sepanjang jam kerja!
   - Hapus duplikasi `scheduledCreateDailyStockReports` (`23:40`) karena `scheduledCreateDailySnapshot` (`23:30`) sudah membuat `dailyStockSnapshot` + `daily_stock_reports`.
3. **Hapus Double-Read & Loop Per-Item Frontend ([stock-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/stock-service.js), [accessories.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/stores/accessories.js), [PenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/PenjualanView.vue), [DataPenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/DataPenjualanView.vue), [ReturnBarangView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/ReturnBarangView.vue), [TambahBarangView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/TambahBarangView.vue))**:
   - Di `processSale()`: lewati `fetchStockReport()` bila `stockLines.length === 0` (`kotak`-only); dan bila `stockLines.length > 0`, kembalikan peta sisa stok (`updatedStockMap`) hasil pengurangan transaksi agar `PenjualanView` bisa memperbarui state toko lokal **tanpa** membaca ulang `fetchCurrentStockMap()`.
   - Di `fetchSalesCatalogWithComputedStock` & `loadCatalog`: teruskan `preloadedCatalog` hasil `fetchCatalog` ke `fetchStockReport` agar `stokAksesoris` hanya dibaca **1×**, tidak **2× paralel**.
   - Ganti `Promise.all(items.map(i => store.refreshSingleStock(i.kode)))` di `DataPenjualanView`, `ReturnBarangView`, `TambahBarangView` menjadi **1× `store.refreshComputedStocks(kodes)`**, + dedup `inFlightStockMap` di Pinia store.

### C. Solusi Koleksi #3 — `clipCodes`
1. **Hentikan Re-subscribe Penuh Saat Pindah Tab ([ManajemenStokView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/ManajemenStokView.vue), [ClipManager.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/barcode-tracking/ClipManager.vue))**:
   - Pertahankan cache `clips` per `floorId` di composable/store modul atau gunakan lazy-mount + `v-show` setelah tab `Klip Barang` pertama kali dibuka (cleanup tetap berjalan saat keluar dari `ManajemenStokView` di `onUnmounted`). Pindah antar tab (`Agregat` <-> `Lacak Barang` <-> `Klip Barang` <-> `Cari Barang`) menjadi **0 extra reads** `clipCodes`.
2. **Pengaman `autoDeleteClip = false` ([barcode-helpers.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/helpers/barcode-helpers.js))**:
   - **Jangan** menghapus dokumen `clipCodes` kosong di dalam `executeMutationLogic` supaya fitur `autoDeleteClip = false` di `ClipManager.vue` (`updateClip` setelah mutasi) tetap bekerja tanpa `NotFoundError`. Pembersihan dokumen klip kosong lama (>7/30 hari & `barcodes: []`) dilakukan terpisah lewat opsi bersih manual / maintenance aman.

### D. Solusi Koleksi #4 — `barcodesHistory` (Reads + Writes/Deletes)
1. **Hindari Query Gagal ke `barcodesHistory` Saat Input Baru & Ketik ([ClipManager.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/barcode-tracking/ClipManager.vue), [BarcodeUpdateModal.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeUpdateModal.vue), [barcodes.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/services/barcodes.js))**:
   - Di `checkBarcodesStatus`: dukung parameter opsional `skipHistory = false`. Saat dipanggil dari alur **`isInputBaruMode === true`** (mendaftarkan barang baru, di `BarcodeUpdateModal` maupun `addBarcodesToClip` di `ClipManager`), `skipHistory: true` melewatkan `db.getAll(barcodesHistory)` — atau hanya cek `barcodesHistory` saat dibutuhkan validasi restore!
   - Di `ClipManager.vue`: pertahankan `barcodeStatuses` cache dalam sesi (jangan `barcodeStatuses.value = {}` saat klik klip di lantai yang sama kecuali sudah mutasi atau >TTL singkat); saat `addBarcodesToClip` / `executeMoveData` / `deleteSingleBarcodeFromClip` sukses, update `barcodeStatuses` lokal langsung daripada memicu ulang `checkBarcodesStatus` untuk ratusan barcode klip.
   - Di `BarcodeUpdateModal.vue`: perpanjang debounce ketik manual (`600ms` -> mis. `900ms`, atau segera proses saat mengandung newline `\n` dari barcode scanner) dan pastikan panjang minimum barcode valid sebelum cek ke server, sehingga potongan ketikan belum selesai tidak miss ke `barcodes` & `barcodesHistory`.
2. **Hapus Blind `t.delete(historyRef)` ([barcode-helpers.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/helpers/barcode-helpers.js#L242-L243))**:
   - Di `executeMutationLogic`, panggil `t.delete(historyRef)` **hanya** saat `!info.exists` (dokumen tidak ada di `barcodes` aktif, misal kasus restore dari `barcodesHistory`), bukan delete membabi buta di setiap penjualan/mutasi normal (~18K delete ops/minggu dihilangkan!).
3. **Turunkan Memory `checkBarcodesStatus` ([barcodes.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/services/barcodes.js#L16-L85))**: `512MiB` -> `256MiB`.

### E. Kebocoran Koleksi >1 Tahun & Pembersihan Server
1. **Absensi ([absensi-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/absensi-service.js), [SupervisorView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/absensi/SupervisorView.vue), [firestore.indexes.json](file:///d:/Coding/Melati/melati-app/melati-app-vue/firestore.indexes.json))**:
   - `subscribeTodayLeaves`: tambah `where("leaveEndDate", ">=", today)` + composite index `leaveRequests (status ASC, leaveEndDate ASC)`.
   - `SupervisorView.vue`: ganti `fetchAllLeaves()` ke `fetchLeavesByRange` bulan aktif **+ pengaman fallback** (opsi/pengecekan data legacy berbasis `leaveDate` jika membuka bulan historis).
2. **Servis, Laporan & Mutasi ([ManajemenServisView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/servis/ManajemenServisView.vue), [servis-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/servis-service.js), [LaporanPenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/LaporanPenjualanView.vue), [mutasi-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/mutasi-service.js))**:
   - Cabut `cleanupLegacyServisManagementDocs()` dari `onMounted` `ManajemenServisView.vue`, dan skip refresh background via `storage` saat `document.hidden`.
   - Listener 1-hari (`LaporanPenjualanView`, `DataServisView`) pakai batas besar aman `limit(1000)`.
   - Di `mutasi-service.js` (`setupRealtimeListener`): **pisahkan query** — `where("isMutated", "==", false)` **tanpa `limit`** (semua barang manual aktif 100% tampil meski >500 mutasi terbaru), sedangkan `where("isMutated", "==", true)` dibatasi `limit(500)` + `orderBy` (disertai composite index bila diperlukan).
   - Panggil `barcodeDiscrepanciesStore.stopSubscription()` di `onUnmounted` `ManajemenStokView.vue`.
3. **Server Cleanup (CLI setelah verifikasi build PC)**:
   - Pastikan seluruh PC toko (L1 & L2) reload build web/Electron terbaru, lalu hapus 2 zombie functions (`getCategoryBarcodeStrings`, `revertSingleBarcode`) + bersihkan image lama di Artifact Registry (`Non-Firebase Services`).

---

## 3. Daftar File yang Dimodifikasi

| File | Fokus Koleksi / Peran Perubahan |
|---|---|
| `src/components/inventory/BarcodeRincianModal.vue` | **[barcodes]** Cek `getCountFromServer()` + `sessionStorage` pada non-Display; Refresh pakai `syncCatalogIndex` + validasi count; dedup double-load `watch` vs `shown`. |
| `sync-agent/sync-catalog-details.cjs` | **[barcodes / catalogDeltas]** Panggil `refreshLocBaseSnapshot` (termasuk sinkron `recentDeleted`) saat delta menumpuk siang hari & trigger `uploadDetailsBase` lebih awal bila `catalogDeltas` melewati ambang batas. |
| `src/services/mutasi-service.js` | **[barcodes / mutasiKode]** Stop tulis ulang `barcodes` (`lastUpdated`) yang identik di `syncActiveMutasiKodeToBarcodes`; pisahkan listener aktif (`isMutated == false`, tanpa limit) vs riwayat (`limit(500)`). |
| `src/components/inventory/barcode-tracking/ClipManager.vue` | **[barcodes / barcodesHistory / clipCodes]** Pertahankan cache status per sesi & perbarui status lokal pasca mutasi tanpa re-check penuh `checkBarcodesStatus`. |
| `src/components/inventory/BarcodeUpdateModal.vue` | **[barcodes / barcodesHistory]** Hindari request `checkBarcodesStatus` untuk ketikan setengah jadi & lewati lookup `barcodesHistory` saat mode Input Baru (jika aman). |
| `src/components/inventory/barcode-tracking/DiscrepancyDashboard.vue` | **[barcodes]** Batch lookup kategori untuk `unindexedBarcodes` memakai `checkBarcodesStatus` ketimbang loop per-item. |
| `functions/services/barcodes.js` & `functions/helpers/barcode-helpers.js` | **[barcodesHistory / barcodes]** Tambah opsi `skipHistory` pada `checkBarcodesStatus` & downgrade ke `256MiB`; hentikan blind `t.delete(historyRef)` bila dokumen aktif ada *(tanpa delete `clipCodes` kosong di transaksi)*. |
| `functions/helpers/snapshot-helpers.js` & `functions/services/snapshots.js` | **[stokAksesorisTransaksi]** Snapshot incremental dari `H-1` + transaksi hari target (fallback full-history jika `H-1` kosong); ganti trigger `onDocumentWritten` ke 2 backup cron dini hari; hapus cron duplikat `23:40`. |
| `src/services/stock-service.js`, `src/stores/accessories.js`, `PenjualanView.vue`, `DataPenjualanView.vue`, `ReturnBarangView.vue`, `TambahBarangView.vue` | **[stokAksesorisTransaksi / stokAksesoris]** Skip `fetchStockReport` untuk `kotak`-only & kembalikan `updatedStockMap`; reuse `preloadedCatalog` agar tidak baca `stokAksesoris` 2×; satukan loop `refreshSingleStock` + dedup `inFlight`. |
| `src/views/inventory/ManajemenStokView.vue` | **[clipCodes / discrepancies]** Pertahankan tab `ClipManager` tetap terpasang (`v-show` setelah lazy init) selama di halaman Stok agar tidak re-subscribe penuh `clipCodes`; panggil `stopSubscription()` di `onUnmounted`. |
| `src/services/absensi-service.js`, `SupervisorView.vue`, `firestore.indexes.json` | **[absensi / mutasiKode]** Filter `leaveEndDate >= today` di `subscribeTodayLeaves` + composite index `leaveRequests` & `mutasiKode`; range query di `SupervisorView` dengan pengaman data legacy `leaveDate`. |
| `src/views/aksesoris/LaporanPenjualanView.vue`, `ManajemenServisView.vue`, `servis-service.js` | **[penjualan / servis]** Cabut `cleanupLegacyServisManagementDocs()` dari `onMounted` + skip refetch background hidden; `limit(1000)` aman pada listener hari ini. |

*(Di luar cakupan atas permintaan pengguna: `src/services/audio-service.js` dan `functions/services/media.js` untuk Google TTS tidak diubah).*

---

## 4. Tahapan Pengerjaan & Checklist Operasional (Agen + Pengguna / `M3200`)

### Fase A — Persiapan Pra-Implementasi / Pra-Deploy (Pengguna di `M3200` & Lokal)
1. **Pastikan `functions/.env` terisi `SYNC_API_KEY`**: samakan persis nilainya dengan `SYNC_API_KEY` pada `.env` worker kasir di `M3200` (`C:\Sync\.env`, lihat acuan [functions/.env.example](file:///d:/Coding/Melati/melati-app/melati-app-vue/functions/.env.example)) sebelum menjalankan `firebase deploy --only functions`.
2. **Cek status Windows Service NSSM katalog di `M3200`**: buka PowerShell/CMD Administrator di `M3200`, pastikan `MelatiCatalogL1` & `MelatiCatalogL2` berstatus berjalan normal (penumpukan `1,37 GB` pada `L1/catalogDeltas` menjadi indikasi kuat rebuild harian `L1` perlu dipastikan aktif).

### Fase B — Implementasi Kode & Pengujian Lokal (Oleh Agen Setelah Konfirmasi)
1. **Konfirmasi Rencana**: Menunggu persetujuan pengguna atas fix plan ini sebelum menyunting file kode apa pun.
2. **Backend Cloud Functions (`functions/`) & Indexes (`firestore.indexes.json`)**:
   - Terapkan snapshot incremental + cron backup `00:10` & `06:00` WITA di `snapshot-helpers.js` & `snapshots.js`.
   - Terapkan optimasi `barcodes.js` (`skipHistory` & `256MiB`) dan `barcode-helpers.js` (kondisional `t.delete(historyRef)` tanpa menghapus klip `autoDeleteClip = false`).
   - Tambahkan composite index untuk `leaveRequests (status ASC, leaveEndDate ASC)` dan `mutasiKode (isMutated ASC, timestamp/tanggalMutasi DESC)` di `firestore.indexes.json`.
3. **Sync Agent (`sync-agent/sync-catalog-details.cjs`)**:
   - Tambahkan pemanggilan periodik `refreshLocBaseSnapshot` (dengan dukungan `recentDeleted`) dan rebuild `details-base` berdasarkan ambang jumlah `catalogDeltas`.
4. **Frontend Katalog, Mutasi, Clip, Absensi, Aksesoris & Servis (`src/`)**:
   - Perbarui `BarcodeRincianModal.vue`, `BarcodeUpdateModal.vue`, `DiscrepancyDashboard.vue`, `ClipManager.vue`, `ManajemenStokView.vue`, dan `mutasi-service.js`.
   - Perbarui `stock-service.js`, `accessories.js`, views aksesoris (`PenjualanView`, `DataPenjualanView`, `ReturnBarangView`, `TambahBarangView`, `LaporanPenjualanView`), `absensi-service.js`, `SupervisorView.vue`, `ManajemenServisView.vue`, dan `servis-service.js`.
5. **Pengujian & Build Lokal**:
   - Tambah/sesuaikan unit test di `tests/` (snapshot incremental + `adjustment`, skip `t.delete(historyRef)` saat aktif, `syncActiveMutasiKodeToBarcodes` no-op check, `stock-service` `preloadedCatalog` & `updatedStockMap`, `mutasi` filter query, serta helper `sync-catalog-details`).
   - Jalankan `npm test`, `npm run build`, dan cek syntax backend/sync-agent.

### Fase C — Deployment Firebase (Urutan Wajib, oleh Pengguna/CLI)
1. **Deploy Index Firestore lebih dulu**:
   - Jalankan `firebase deploy --only firestore:indexes`
   - Cek Firebase Console (**Firestore Database -> Indexes**) sampai semua index baru berstatus **`Enabled`** sebelum klien baru dipakai.
2. **Deploy Cloud Functions**:
   - Jalankan `firebase deploy --only functions`
   - **Penting**: Saat CLI menanyakan apakah akan menghapus `getCategoryBarcodeStrings` & `revertSingleBarcode`, jawab **`N` (jangan hapus dulu)** sampai Fase E selesai agar PC yang masih membuka build lama tidak error di tengah jam kerja.
3. **Build & Deploy Web Hosting**:
   - Jalankan `npm run build` lalu `firebase deploy --only hosting` (target `melatigold` -> `https://melatigold.web.app`).

### Fase D — Pembaruan Skrip & Siklus Rebuild di PC Server `M3200` (`C:\Sync-Data\`)
*(Worker kasir `MelatiSyncL1` & `MelatiSyncL2` di `C:\Sync\sync-agent-inventory.cjs` tidak diubah dan tetap dibiarkan berjalan).*
1. **Hentikan sementara service katalog di `M3200`** (PowerShell/CMD Administrator):
   - `net stop MelatiCatalogL1`
   - `net stop MelatiCatalogL2`
2. **Salin skrip baru** [`sync-catalog-details.cjs`](file:///d:/Coding/Melati/melati-app/melati-app-vue/sync-agent/sync-catalog-details.cjs) ke folder katalog di `M3200` (`C:\Sync-Data\sync-catalog-details.cjs`).
   - **JANGAN timpa/hapus** file kredensial & state lokal di `C:\Sync-Data\`: `serviceAccountKey.json`, `.env`, `catalog_state_L1.json`, `catalog_state_L2.json`, maupun `catalog_archive_state_*.json`.
3. **Jalankan 1× rebuild base manual segera (supaya tidak menunggu jam 02:30 WITA)** untuk langsung membersihkan penumpukan `catalogDeltas` & memadatkan `loc-base.json.gz` (40.000++ item):
   - `node sync-catalog-details.cjs L1 --dry-run --limit=20` *(uji cepat kompatibilitas & path sebelum eksekusi cloud)*
   - `node sync-catalog-details.cjs L1 --rebuild-base --once`
   - `node sync-catalog-details.cjs L2 --rebuild-base --once`
4. **Nyalakan kembali kedua service NSSM** dan pantau log siklus pertama:
   - `net start MelatiCatalogL1`
   - `net start MelatiCatalogL2`
   - Pastikan log `[INCREMENTAL]` / `refreshLocBaseSnapshot` berjalan mulus tanpa error.

### Fase E — Refresh Semua PC Toko & Pembersihan Server Akhir (GCP)
1. **Segarkan aplikasi di seluruh ~15 PC toko (L1 & L2)**:
   - **Browser (Chrome/Edge)**: tekan **`Ctrl + Shift + R`** di semua tab aplikasi yang terbuka (Manajemen Stok, Absensi, Penjualan, Servis, Antrian).
   - **Aplikasi Kasir Electron**: cukup **tutup total lalu buka ulang** aplikasinya (sesuai [electron/main.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/electron/main.js#L350-L361), Electron langsung memuat `https://melatigold.web.app` setelah membersihkan HTTP cache saat start — tidak perlu rebuild Electron).
   - Cek di halaman **Manajemen Stok -> Cari Barang** pada L1 & L2 bahwa sinkronisasi index lokal berhasil dengan versi terbaru.
2. **Hapus 2 Zombie Functions + Image Lama Artifact Registry**:
   - Buka **Metrics Explorer (`Cloud Run Revision - Request Count`)** dan pastikan trafik `getcategorybarcodestrings` serta `revertsinglebarcode` sudah **0 request** setelah seluruh PC refresh.
   - Hapus kedua function lama dari server:
     - `firebase functions:delete getCategoryBarcodeStrings revertSingleBarcode --region asia-southeast2`
   - Di Google Cloud Console -> **Artifact Registry** (`gcf-artifacts`, region `asia-southeast2`), hapus revisi container image lama / aktifkan cleanup policy (simpan 2–3 image terbaru) untuk menekan pos `Non-Firebase Services`.
3. **Evaluasi Pasca-Rollout (24–48 Jam)**:
   - Cek **Query Insights (1 day)** dan **Billable Metrics** untuk memastikan puncak siang `L1/barcodes`, jarum tengah malam `stokAksesorisTransaksi`, `catalogDeltas`, `clipCodes`, dan delete ops `barcodesHistory` turun tajam.

---

## 5. Mitigasi Risiko & Batasan

- **Google TTS Tetap Aktif Seperti Semula**: Sesuai permintaan Anda, `getSpeechTTS` dan `audio-service.js` tidak masuk perubahan ini.
- **Akurasi Snapshot Saldo Negatif Historis**: Di `snapshot-helpers.js`, `fetchStockReport` di web saat ini memang sudah menghitung dari snapshot `H-1` + mutasi hari berjalan; pengecualian teoretis hanya jika ada kode aksesoris lama yang pernah bersaldo negatif (`< 0`) pada `H-1` lalu ditambah stok besoknya (di mana full-history mengurangkan saldo negatif dulu, sedangkan incremental mulai dari clamped `0`).
- **`barcodesHistory` di `desktop-sync.js`**: `syncDesktopSales` tetap dibiarkan mengecek `barcodesHistory` agar jika ada barang `mutasi` terarsip (>30 hari) yang terjual di desktop tetap tercatat sebagai selisih yang benar; penghematan `barcodesHistory` difokuskan pada menghilangkan blind deletes (`barcode-helpers.js`) dan read ganda saat input baru / ketik (`checkBarcodesStatus` / `ClipManager` / `BarcodeUpdateModal`).
- **Urutan Deploy Index & Cache PC**: `firestore.indexes.json` harus di-deploy sebelum frontend baru memakai query komposit `leaveRequests` dan `mutasiKode`. Penghapusan 2 zombie functions (`getCategoryBarcodeStrings`, `revertSingleBarcode`) dilakukan setelah semua PC toko diperbarui agar tidak ada error di build lama.
