# Rencana Implementasi: Integrasi Detail Barang (Lacak Barang `Lazy Archive` + Optimasi Akurat `BarcodeRincianModal`)

Dokumen ini merancang dua peningkatan yang saling melengkapi pada modul pelacakan & rincian barcode:
1. **Integrasi Detail Barang di Lacak Barang** ([MutationLog.vue](../../src/components/inventory/barcode-tracking/MutationLog.vue) & [BulkDetailModal.vue](../../src/components/inventory/barcode-tracking/BulkDetailModal.vue)) menggunakan **Lazy Archive Snapshot** untuk barang aktif maupun terjual/arsip.
2. **Arsitektur Optimal `BarcodeRincianModal`** ([BarcodeRincianModal.vue](../../src/components/inventory/BarcodeRincianModal.vue)): akurat detik-itu-juga lewat **Event-Driven Delta Sync + `recentDeleted`** tanpa *Count Check* pemicu fallback pada `barang-display`, sehingga hemat >95% Firestore Read meski Display tetap bisa diedit manual.

---

## 1. Tujuan & Batasan Desain

1. **Input pertama tetap barcode murni:** Form scan/input awal di [BarcodeUpdateModal.vue](../../src/components/inventory/BarcodeUpdateModal.vue) dan form tambah di [ClipManager.vue](../../src/components/inventory/barcode-tracking/ClipManager.vue) tidak diubah agar input harian (`500–2.000` barcode/hari/lantai) tetap cepat dan ringan.
2. **Cek kode barcode menampilkan rincian lengkap:** Saat staf mengecek kode di **Lacak Barang** (klik barcode di tabel log, buka **Detail Perpindahan Gabungan**, atau cari di **Timeline Lacak Barcode**), UI langsung menampilkan Nama Barang, **Berat EK**, tanpa **Berat EP**, Kadar, Size, Pabrik, No Nota Reg, Lokasi Terkini, dan Foto (khusus barang aktif).
3. **Update Display manual tetap kompatibel:** Edit jumlah langsung khusus `barang-display` di [StockUpdateModal.vue](../../src/components/inventory/StockUpdateModal.vue) tetap berfungsi, sementara mutasi masuk dan penjualan kasir (`laku`) tetap berjalan relatif (`+1`/`-1`) di `executeMutationLogic` tanpa memicu query ribuan dokumen ulang di `BarcodeRincianModal`.
4. **Hemat sumber daya Firebase (0 koleksi baru):** Tidak membuat koleksi Firestore baru; metadata arsip disimpan per shard bulanan di Storage (`details-archive-{YYYY-MM}.json.gz`), foto `.webp` barang laku > 30 hari tetap dihapus ([performBarcodeArchiving](../../functions/services/barcodes.js#L164-L226)), dan `BarcodeRincianModal` membaca indeks lokal + delta berubah saja.

---

## 2. Analisis Kondisi Saat Ini & Titik Pemborosan

| Komponen / Alur | Kondisi Saat Ini | Masalah Biaya / UX | Solusi dalam Rencana Ini |
| :--- | :--- | :--- | :--- |
| **1. Log Mutasi Fisik** ([MutationLog.vue](../../src/components/inventory/barcode-tracking/MutationLog.vue#L112-L130)) | Baris tunggal (`KP-003750`) hanya teks biru non-interaktif. *(Query `loadLogs` tetap `onSnapshot(limit(500))` agar perilaku tabel tidak berubah.)* | Tidak bisa langsung klik cek detail/foto item dari tabel mutasi. | Jadikan barcode tunggal tombol interaktif → buka `BarcodePhotoPreviewModal` tanpa memuat arsip di awal. |
| **2. Detail Perpindahan Gabungan** ([BulkDetailModal.vue](../../src/components/inventory/barcode-tracking/BulkDetailModal.vue#L37-L60)) | Tabel 10 baris/halaman hanya menampilkan `No`, `Barcode`, `Detail/Warna`, `Asal`. | Log `Mutasi`/`Laku` tidak menampilkan nama/berat/kadar itemnya. | Perkaya 10 baris halaman aktif (Nama, Berat EK, Kadar, Size, + foto untuk item aktif) dan klik baris untuk pratinjau penuh. |
| **3. Timeline Lacak Barcode** (`#timelineModal` di [MutationLog.vue](../../src/components/inventory/barcode-tracking/MutationLog.vue#L235-L308)) | Hanya menampilkan `KODE BARCODE` + riwayat rute perpindahan. | Saat cek 1 kode, staf harus pindah menu untuk tahu bentuk/berat/kadar barangnya. | Tambah **Kartu Ringkasan Barang** di bawah `KODE BARCODE` (`Nama`, `Berat EK`, `Berat EP`, `Kadar`, `Size`, `Pabrik`, `No Nota Reg`, `Lokasi`, thumbnail/status foto). |
| **4. Arsip Katalog** ([sync-catalog-details.cjs](../../sync-agent/sync-catalog-details.cjs#L816-L826)) | `pruneInactiveStateItems` menghapus item `laku`/`mutasi`/arsip dari `details-base.json.gz` tiap jam `02:30 WITA`. | Detail teks barang yang laku lewat 1 malam ikut hilang di browser (`null`), dan volume `10.000–15.000` arsip/bulan/lantai (`240.000–360.000`/tahun total) terlalu besar bila digabung dalam 1 file tunggal. | Pindahkan metadata teks ringkas item ter-prune ke shard bulanan `details-archive-{YYYY-MM}.json.gz` (~250–450 KB/bulan/lantai) yang *immutable* & diunduh *lazy* sesuai bulan yang dilacak. |
| **5. Rincian Barcode Modal** ([BarcodeRincianModal.vue](../../src/components/inventory/BarcodeRincianModal.vue#L849-L855)) | `loadCategoryBarcodes` menjalankan `getDocs(qActive)` setiap `stocks.lastUpdated` berubah. | **1x klik Kalung/Liontin Display = 3.200–3.700+ Firestore Reads** (penyebab utama lonjakan 640K Reads saat banyak transaksi). | Pakai `loc-base` + **Event-Driven Delta Sync** + `recentDeleted`; tanpa fallback berulang pada `barang-display`. |

---

## 3. Arsitektur `Lazy Archive Snapshot` (Untuk Lacak Barang)

```
[Cek Barcode di Lacak Barang]
   │
   ├─► 1. Cek `state.details` aktif (details-base + catalogDeltas di RAM/IndexedDB)
   │      └─ Ketemu → Render rincian (+ foto jika lokasi aktif & pv > 0). [0 extra read]
   │
   └─► 2. Tidak ketemu di `state.details`
          ├─ Cek indikasi lokasi (dari loc-base / log terakhir):
          │    • Masih aktif & baru diinput (mis. <5–10 mnt)? → Tampilkan "Menunggu sync detail desktop" [0 download arsip]
          │    • Non-aktif (`laku`/`mutasi`/tidak ada di loc-base) → lanjut ke langkah 3
          └─ 3. Panggil `syncCatalogArchiveShards(floor, months)` secara LAZY (cooldown 5 menit per shard)
                 ├─ Tentukan bulan target dari `hintTimestamps` (`log.timestamp` ± bulan sebelah; atau terbaru→lama saat cari manual)
                 ├─ Cek `meta/catalogIndex.archiveShards[YYYY-MM].v` (pakai `lastMeta` hasil syncCatalogIndex)
                 ├─ Unduh `details-archive-{YYYY-MM}.json.gz` 1x per bulan yang belum mutakhir → simpan ke IDB store `archives` (`shardKey`)
                 └─ Ketemu → Render rincian teks + placeholder "Foto dihapus/diarsipkan" [0 request foto]
```

### A. Kontrak Data Storage & Firestore (0 Koleksi Baru)
Menggunakan path `/floors/{floorId}/catalog/{fileName}` yang sudah diizinkan di [storage.rules](../../storage.rules#L188-L191) (`allow read: if isAuthenticated()`):
1. **File Arsip Shard Bulanan:** `floors/{floorId}/catalog/details-archive-{YYYY-MM}.json.gz`
   - Setiap bulan memiliki shard terpisah (`month` mengikuti zona WITA), sehingga bulan-bulan lampau menjadi *immutable* (tidak pernah diunggah ulang oleh worker maupun diunduh ulang oleh browser).
   - Hanya metadata teks ringkas (tanpa `pv`/`pt` dan tanpa `sm`/`sx`):
     ```json
     {
       "version": "20261202-023000",
       "floorId": "L1",
       "month": "2026-12",
       "generatedAt": 1796150000000,
       "items": {
         "KP-002531": { "n": "KALUNG ...", "b": 2.15, "ep": 0, "k": 37.5, "s": "42cm", "p": "UBS 42CM", "nr": "10282026" }
       }
     }
     ```
   - Ukuran: ±25–35 byte/item setelah gzip (**±250–450 KB per bulan/lantai** untuk `10.000–15.000` barang arsip; ukuran per file tetap konstan meski total arsip bertahun-tahun mencapai ratusan ribu item).
2. **Map Shard di Dokumen Ada:** tambah map `archiveShards` pada `floors/{floorId}/meta/catalogIndex`, berformat:
   ```json
   "archiveShards": {
     "2026-12": { "v": "20261202-023000", "p": "floors/L1/catalog/details-archive-2026-12.json.gz", "t": "<token>", "c": 12450 }
   }
   ```
   - 5 tahun (60 bulan) hanya ≈ 60 entri (~6 KB) pada dokumen `meta/catalogIndex` yang sama — **0 koleksi & 0 tambahan Firestore Read**.

### B. Kebijakan Foto Barang Terjual / Diarsipkan / Dihapus
- **Aktif (`isActiveLocation(loc) === true` & `pv > 0`):** Foto `.webp` dimuat *lazy*.
- **`laku` / `mutasi` (< 30 hari):** Foto di Storage tetap ada sementara untuk antisipasi *void*, namun [getBarcodePhotoUrl](../../src/utils/catalog-search.js#L48-L64) mengembalikan `""` → **0 request ke Storage**.
- **Arsip (> 30 hari) / foto dihapus:** [performBarcodeArchiving](../../functions/services/barcodes.js#L164-L226) tetap menghapus `.webp` di Storage (file asli aman di server lokal `M3200`). UI menampilkan rincian teks lengkap + placeholder *"Foto disembunyikan / sudah dihapus (>30 hari)"* dengan **0 request 404**.

### C. Worker Desktop ([sync-catalog-details.cjs](../../sync-agent/sync-catalog-details.cjs))
1. **Pisahkan file state arsip per bulan (`catalog_archive_state_{floor}_{YYYY-MM}.json`):**
   - `catalog_state_{floor}.json` tetap khusus item aktif agar siklus incremental 5 menit dan `runEditDetector` (tiap 2 jam) tetap konstan dan tidak ikut melambat seiring bertambahnya barang laku bertahun-tahun.
   - Saat malam (`02:30 WITA`), worker cukup membuka state shard bulan berjalan (`catalog_archive_state_{floor}_{YYYY-MM}.json`), sehingga penggunaan RAM dan waktu tulis JSON tetap konstan.
2. **Pindahkan item saat `pruneInactiveStateItems`:**
   - Ubah `pruneInactiveStateItems(state, activeBarcodeSet)` agar mengembalikan map item yang dipangkas (`prunedEntries`).
   - Saat rebuild malam (`02:30 WITA` / `--rebuild-base`), masukkan `prunedEntries` (field `{ n, b, ep, k, s, p, nr }`) ke shard bulan WITA terkait (bulan `lastUpdated` atau bulan berjalan saat *prune*). Bila suatu item aktif kembali (mis. *void* / `--restore-inactive`), hapus kuncinya dari shard bulan berjalan (dan 1 bulan sebelumnya bila perlu).
   - Terapkan *Zero-Change Suppression* dengan digest SHA-1 per shard: upload `details-archive-{YYYY-MM}.json.gz` dan update `meta/catalogIndex.archiveShards[YYYY-MM]` hanya untuk bulan yang berubah (**maksimal 1 Write/hari**). Shard bulan-bulan lampau tidak tersentuh (*immutable*).
3. **Flag sekali jalan `--backfill-archive`:**
   - Ambil ID dan `lastUpdated` dari `barcodes` (`location in ["laku", "mutasi"]`) dan `barcodesHistory` via `.select("lastUpdated")`, kelompokkan per bulan WITA (`YYYY-MM`), saring yang belum ada di `state.items` maupun `catalog_archive_state_{floor}_{YYYY-MM}.json`, lalu tarik metadata teksnya dari MySQL lewat `fetchMasterRowsForBarcodes` **tanpa proses WebP** dan unggah per shard bulan.

---

## 4. Arsitektur Optimal `BarcodeRincianModal` (Akurat Detik-Itu-Juga + Hemat Firebase)

Karena semua PC sudah berlangganan koleksi `stocks` secara real-time melalui [subscribeStocksRealtime](../../src/services/inventory-service.js#L203-L221) (~9 dokumen kecil), `BarcodeRincianModal` dapat menggantikan `getDocs(qActive)` dengan pola berikut:

### A. *Event-Driven Delta Sync* (Bukan Cooldown Buta 5 Menit Saat Ada Perubahan)
1. Saat `BarcodeRincianModal` dibuka (atau saat `Cari Barang` disegarkan), bandingkan `stockData[loc][cat].lastUpdated` (dari listener real-time `stocks`) dengan `state.lastBarcodesAtMs` di IndexedDB:
   - **Jika `stockMs <= state.lastBarcodesAtMs`:** tidak ada mutasi/penjualan baru → pakai cache lokal (**`0` Firestore Read**).
   - **Jika `stockMs > state.lastBarcodesAtMs`:** panggil `syncCatalogIndex(floorId, { force: true })` → membaca **1 dokumen `meta/catalogIndex` + hanya dokumen `barcodes` yang `lastUpdated > state.lastBarcodesAtMs`** (mis. 1–5 item yang baru laku/dipindah, bukan `3.700+` item).
2. Jika `meta/catalogIndex` atau `locVersion` belum tersedia (floor baru/belum backfill), otomatis fallback ke `getDocs(qActive)`.

### B. Penutupan Celah Hapus Permanen (`recentDeleted` di `meta/catalogIndex`)
Delta query `where("lastUpdated", ">", ...)` menangkap seluruh mutasi dan penjualan (`laku`/`mutasi`), **kecuali** dokumen yang dihapus permanen (`t.delete`) oleh Supervisor:
1. Di Cloud Functions ([deleteSingleBarcode](../../functions/services/barcodes.js#L347-L478), [revertSingleBarcode](../../functions/services/barcodes.js#L480-L711) saat `!isRevert`, dan [revertMutationLog](../../functions/services/barcodes.js#L713-L905) saat `!isRevertOrigin`):
   - Dalam transaksi yang sama, tulis map `{ [barcodeId]: nowMs }` ke field `recentDeleted` pada `floors/{floorId}/meta/catalogIndex` (`t.set(metaRef, { recentDeleted: { ... } }, { merge: true })`) — hanya **1 Write kecil** saat hapus/batal input terjadi.
2. Di Cloud Function malam ([patchLocBaseSnapshot](../../functions/services/barcodes.js#L228-L325), jam `02:00 WITA`):
   - Hapus seluruh ID di `recentDeleted` dari `loc-base.json.gz` dan bersihkan entri `recentDeleted` yang timestamp-nya `<= nextLocAtMs` menggunakan `FieldValue.delete()`.
3. Di Frontend ([catalog-index-service.js](../../src/services/catalog-index-service.js)):
   - Saat membaca `meta/catalogIndex`, setiap kunci di `meta.recentDeleted` dengan `deletedMs > state.lastBarcodesAtMs` langsung dihapus dari `state.locs` (dan `state.details`).

### C. Kebijakan Pengaman Jumlah: Khusus `barang-display` vs Non-Display
Karena `Update Display` manual ([StockUpdateModal.vue](../../src/components/inventory/StockUpdateModal.vue)) tetap diizinkan khusus untuk `barang-display` (sementara mutasi masuk & penjualan `laku` tetap memakai delta relatif `+/-` di `executeMutationLogic`), perlakuan pengaman dibuat berbeda agar tidak memicu *false fallback*:
- **Untuk `barang-display` (`Update` manual diperbolehkan):**
  - **JANGAN** jadikan `items.length !== stockItem.quantity` sebagai pemicu fallback `getDocs(qActive)` (jika dipakai, selisih sengaja seperti edit manual `1621 → 1600` atau kasus Gelang `-18` akan terus-menerus memicu baca ribuan dokumen!).
  - Andalkan **Event-Driven Delta Sync + `recentDeleted`** sepenuhnya untuk menjaga daftar barcode Display selalu akurat dengan mutasi dan penjualan kasir.
  - Jika `categoryBarcodes.length !== stockQty`, tampilkan keterangan ringkas di header modal (*"Angka tabel stok: X pcs · Barcode terdaftar: Y pcs"*) dan sediakan tombol manual **"Muat Langsung Server"** (khusus Supervisor) bila sewaktu-waktu butuh query `getDocs(qActive)` langsung.
- **Untuk lokasi non-Display (`brankas`, `posting`, `sudah-posting`, `barang-rusak`, `admin`, dll.):**
  - Karena tidak ada edit manual angka, terapkan *Self-Healing Count Check*: bila setelah delta sync `items.length !== stockItem.quantity`, barulah lakukan 1x fallback `getDocs(qActive)` untuk kategori+lokasi itu dan perbarui `state.locs` lokal.

### D. Metadata Waktu per Barcode (`Terakhir Update`) di `loc-base`
- Untuk menjaga kolom `Terakhir Update` per barcode di `BarcodeRincianModal` tetap akurat (tidak seragam bertanggal `locAtMs`), perluas format tuple `loc-base.json.gz` dari 3 elemen menjadi 4 elemen `[location, category, detailType, updatedSec]` (epoch detik `lastUpdated`; estimasi tambahan ukuran ±150–250 KB gzip per ±25.000 item aktif, kompatibel mundur untuk tuple 3-elemen lama).

---

## 5. Perubahan Frontend & Integrasi UI

1. **[catalog-index-service.js](../../src/services/catalog-index-service.js):**
   - **IndexedDB v2:** tambah object store `archives` (`keyPath: "shardKey"`, format `"{floorId}:{YYYY-MM}"`) terpisah dari store `floors`, sehingga tab *Cari Barang* dan *Rincian Barcode* tidak pernah memuat data arsip, dan Lacak Barang hanya memuat bulan yang dicek ke RAM.
   - **Event-Driven Sync:** tambah parameter opsional `{ force = false, expectedMinAtMs = 0 }` pada `syncCatalogIndex(floorId, opts)` — bila `expectedMinAtMs > state.lastBarcodesAtMs`, lewati cooldown 5 menit untuk menarik delta perubahan terbaru saja.
   - **Recent Deleted Cleanup:** proses `meta.recentDeleted` di `syncCloudFloor` dan simpan `lastMeta` di memori agar lookup arsip tidak membaca ulang `meta/catalogIndex`.
   - **Helper Lacak & Rincian:**
     - `getBarcodesByCategoryAndLocation(floorId, mainCat, locVariants)`: menyaring `state.locs` (mode cloud & dry-run) dan mempertahankan `updatedSec` bila tersedia.
     - `syncCatalogArchiveShards(floorId, months = [])` & `resolveCatalogDetailsForBarcodes(floorId, barcodes = [], { hintTimestamps = [], skipArchiveIfLikelyNew = false })`: mengunduh hanya shard bulan yang cocok dengan `hintTimestamps` (`log.timestamp` terbaru + bulan berikutnya bila mendekati pergantian bulan, berhenti segera saat barcode ditemukan), plus opsi paksa cari ke shard lebih lama bila pengguna menekan tombol *"Cari di Arsip Lebih Lama"*.
     - `getCatalogDetailAny(floorId, barcode)`: cek `state.details[bc]` dulu, fallback ke shard yang sudah dimuat di `archiveMemoryCache` (memaksa `pv = 0` untuk sumber arsip).
2. **[MutationLog.vue](../../src/components/inventory/barcode-tracking/MutationLog.vue):**
   - **Tabel Utama:** kode barcode tunggal dibuat bisa diklik → panggil `resolveCatalogDetailsForBarcodes` dengan `hintTimestamps: [log.timestamp]` (cek apakah log terakhir aktif & baru hari ini sebelum memicu `syncCatalogArchiveShards`) → buka [BarcodePhotoPreviewModal.vue](../../src/components/inventory/BarcodePhotoPreviewModal.vue).
   - **Modal `Timeline Lacak Barcode` (`#timelineModal`):** tepat di bawah `KODE BARCODE`, render **Kartu Ringkasan Barang** (thumbnail foto bila aktif & `pv > 0`, atau ikon status terjual/arsip, Nama Barang `n`, Kategori, Lokasi Terkini, **Berat EK**, **Berat EP** bila `> 0`, Kadar, Size, Pabrik, No Nota Reg, dan tombol pratinjau/zoom; plus tombol *"Cari di Arsip Lebih Lama"* bila belum ketemu di bulan hint).
3. **[BulkDetailModal.vue](../../src/components/inventory/barcode-tracking/BulkDetailModal.vue):**
   - Saat modal dibuka atau ganti halaman (maks 10 baris), panggil `resolveCatalogDetailsForBarcodes` untuk `pageBarcodes` dengan `hintTimestamps: [selectedLog.timestamp]` (melewati unduhan arsip jika seluruh item berada di lokasi aktif dan baru diinput hari itu).
   - Tambah kolom ringkas Nama, Berat EK, Kadar, Size (+ thumbnail foto untuk item aktif), serta klik baris untuk membuka `BarcodePhotoPreviewModal` di *top-layer* `<dialog>`. Teruskan `isInactive: true` jika tujuan log `laku`/`mutasi` atau lokasi terkini non-aktif.
4. **[BarcodeRincianModal.vue](../../src/components/inventory/BarcodeRincianModal.vue):**
   - Ganti `loadCategoryBarcodes` agar membaca `getBarcodesByCategoryAndLocation` setelah `syncCatalogIndex(floor, { expectedMinAtMs })` (fallback ke `getDocs(qActive)` hanya jika index belum ada, atau non-Display gagal count check, atau Supervisor menekan tombol **Muat Langsung Server**).
   - Tampilkan catatan selisih ringan di header khusus `barang-display` jika `categoryBarcodes.length !== stockQty`.
5. **[BarcodePhotoPreviewModal.vue](../../src/components/inventory/BarcodePhotoPreviewModal.vue):**
   - Bedakan teks keterangan foto kosong antara `isArchived === true` (*"Data arsip — foto dihapus untuk efisiensi"*) vs `isInactive === true` (*"Barang berstatus terjual atau mutasi keluar"*).

---

## 6. Estimasi Sumber Daya Firebase (Skala 15 PC + Input 500–2.000/Hari/Lantai)

| Aspek | Kondisi Saat Ini (`getDocs` di Rincian Modal + Tanpa Arsip) | Setelah Rencana Ini |
| :--- | :--- | :--- |
| **Firestore Reads — `BarcodeRincianModal`** | `3.200–3.700+` Read tiap kali `lastUpdated` stok berubah | **`1` meta + `1–5` dok berubah** saat ada mutasi; **`0` Read** bila belum berubah (`>95%` lebih hemat) |
| **Firestore Reads — `Lacak Barang` (cek detail)** | Tidak terintegrasi | **`0` tambahan Read** per barcode maupun *Bulk Detail* |
| **Firestore Writes tambahan** | — | **`0` koleksi baru**, **`1` Write/hapus permanen** (`recentDeleted`) + maks **`1` Write/hari** ke `meta/catalogIndex` saat arsip berubah |
| **Firebase Storage (Foto)** | Tetap hapus `.webp` > 30 hari | **Tetap sama** (0 request foto untuk barang `laku`/arsip) |
| **Firebase Storage (Data Index & Arsip)** | `details-base` + `loc-base` | Tambah `details-archive-{YYYY-MM}.json.gz` (**±250–450 KB / 10.000–15.000 item/bulan/lantai**, atau ±3–6 MB/tahun/lantai) + `+150–250 KB` di `loc-base` untuk timestamp; bulan lalu *immutable* dan hanya diunduh bulan yang sedang dilacak |

---

## 7. Batasan Diketahui & Urutan Eksekusi

- **Retensi & Pemangkasan Multi-Tahun:** Dengan shard bulanan (`~3–6 MB/tahun/lantai`), biaya Storage tetap sangat kecil meski terjual `240.000–360.000` item/tahun (2 lantai). *Kebijakan pemeliharaan jangka panjang:* jika arsip > 2–3 tahun tidak lagi perlu dilacak di web (masih ada di MySQL desktop), cukup hapus file `details-archive-{YYYY-MM}.json.gz` lama beserta entri bulannya di `meta/catalogIndex.archiveShards`.
- **Ketepatan bulan pada item terjual lama yang belum ada `hintTimestamps`:** Jika pengguna mencari barcode yang tidak tercatat di log mutasi (`hintTimestamps` kosong) dan belum ketemu di bulan berjalan, tombol *"Cari di Arsip Lebih Lama"* memindai shard bulan dari yang terbaru ke terlama dan berhenti segera setelah ketemu (menghindari unduh massal seluruh bulan).
- **Risiko UI:** Pastikan interaksi Bootstrap modal (`#timelineModal`, `#bulkDetailModal`, `#barcodeRincianModal`) dengan native `<dialog>` `BarcodePhotoPreviewModal` tetap rapi pada tombol `Esc` dan fokus keyboard, serta `recentDeleted` di `meta/catalogIndex` terpangkas rutin tiap malam oleh `patchLocBaseSnapshot`.

### Urutan Eksekusi (Menunggu Konfirmasi)
1. **Backend Cloud Functions (`functions/services/barcodes.js`):** Tambah pencatatan `recentDeleted` pada `deleteSingleBarcode`, `revertSingleBarcode`, `revertMutationLog`, dan pembersihan/pemangkasan di `patchLocBaseSnapshot` + unit test di `tests/catalog-archive.test.js`.
2. **Worker Desktop (`sync-agent/sync-catalog-details.cjs`):** Tambah elemen `updatedSec` di `loc-base` (kompatibel 3/4 elemen), pisah `catalog_archive_state_{floor}_{YYYY-MM}.json`, update `pruneInactiveStateItems` + upload shard bulan `details-archive-{YYYY-MM}.json.gz`, dan tambah `--backfill-archive` (dikelompokkan per bulan `lastUpdated`) + unit test di `tests/catalog-worker.test.js`.
3. **Service Frontend (`src/services/catalog-index-service.js` & `src/utils/catalog-search.js`):** Upgrade IDB v2 (`archives` store per `shardKey`), tambah *Event-Driven Delta Sync* (`expectedMinAtMs`), proses `recentDeleted`, `getBarcodesByCategoryAndLocation`, `syncCatalogArchiveShards`, dan `resolveCatalogDetailsForBarcodes` + unit test.
4. **UI (`MutationLog.vue`, `BulkDetailModal.vue`, `BarcodeRincianModal.vue`, `BarcodePhotoPreviewModal.vue`):** Integrasikan Kartu Ringkasan Barang (dengan `Berat EK` & `Berat EP`), baris klik tabel, detail 10-baris gabungan, serta sumber `loc-base + delta` di `BarcodeRincianModal` (tanpa count-check fallback untuk `barang-display`).
5. **Verifikasi:** Jalankan `npm test`, `npm run build`, uji dry-run worker, dan verifikasi alur UI (`barang-display` dengan edit manual `Update Display`, barang non-Display, item baru `< 5 menit`, item `laku`/arsip, dan `deleteSingleBarcode`).
