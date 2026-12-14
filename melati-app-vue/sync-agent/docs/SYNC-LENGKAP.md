# Arsitektur & Rencana Implementasi: Sinkronisasi Detail Barang, Pencarian Atribut & Foto Barcode
## Integrasi Desktop `tblmasterbarang2` (`M3200`) ke Inventori Web Multi-Lantai

**Melati Gold Gallery**  
**Referensi Terkait:** [PRD_Stock_Sync.md](./PRD_Stock_Sync.md) | [sync-agent-inventory.cjs](./sync-agent-inventory.cjs)

---

## 1. Dokumen Kontrol & Ringkasan Eksekutif

| Item | Keterangan |
| :--- | :--- |
| **Nama Modul** | Desktop Barcode Details, Foto & Pencarian Atribut Inventori (`Sync Lengkap`) |
| **Lantai Tercakup** | `L1` (Melati Bawah — `core_dbtokomasmelatibawah`) & `L2` (Melati Atas — `core_dbtokomasmelatiatas`) |
| **Host Server Lokal** | PC `M3200` (berisi DB MySQL via port `3307`, folder foto `L1` & `L2`, dan Windows Service Sync Agent) |
| **Stack Aplikasi** | Node.js Sync Agent + `sharp` -> Firebase Storage & Firestore <- Cloud Functions v2 <- Vue 3 (IndexedDB) |
| **Target Skala** | Puluhan ribu barcode aktif per lantai (±30.000 item/lantai) dari ratusan ribu histori desktop (`Primary` > 329k di L2, > 525k di L1) |
| **Prinsip Utama** | Biaya Firebase nyaris datar walau diakses banyak PC bersamaan, transaksi kasir tidak terganggu, dan lolos uji di PC terpisah sebelum masuk `M3200` |

### Tujuan
Menyediakan informasi barang lengkap (`barcode`, `nama barang`, `berat`, `kadar`, `size`, `pabrik`, dan `foto barang`) di modul Manajemen Stok web agar:
1. Staf yang mencari barang fisik (misalnya di `Stok Brankas`, `Belum Posting`, atau `Display`) dapat langsung melihat rincian dan foto barang tanpa harus kembali ke PC aplikasi desktop.
2. Staf dapat melakukan **pencarian & filter bebas** lintas kategori dan lokasi berdasarkan atribut barang (nama/model, kadar, rentang berat, ukuran lingkar cincin / panjang kalung-gelang, maupun pabrik).
3. Foto dan detail hanya aktif untuk barang yang masih berstatus aktif di stok (tidak membuka foto untuk barang yang sudah lama terjual/`laku`).
4. Pertambahan beban **Firestore Reads/Writes, Cloud Functions Invocations, dan Firebase Storage Storage/Egress tetap sangat rendah** meskipun dibuka oleh 5–10+ PC secara bersamaan sepanjang hari kerja.

---

## 2. Masalah yang Ingin Diselesaikan & Analisis Kondisi Nyata

Berdasarkan hasil inspeksi langsung terhadap database MySQL desktop (`tblmasterbarang2`), folder foto jaringan di `M3200`, dan codebase `melati-app-vue` saat ini, ditemukan 7 tantangan inti yang wajib diselesaikan lewat desain arsitektur:

1. **Firestore Tidak Mendukung Pencarian Substring & Filter Multi-Atribut Bebas:**
   - Firestore tidak memiliki query `LIKE '%FLOWER ROSE%'`, dan kombinasi filter bebas (`lokasi` + `kadar` + `berat >= x && berat <= y` + `size`) membutuhkan banyak *composite index* serta tetap gagal pada pencarian kata tengah nama barang.
   - Modul [BarcodeRincianModal.vue](../src/components/inventory/BarcodeRincianModal.vue) saat ini hanya menarik barcode per `(category, location)` dan belum memiliki rincian deskripsi, berat, kadar, size, ataupun foto.

2. **Beban Read Meledak Jika Query Puluhan Ribu Dokumen dari Banyak PC:**
   - Jika 10 PC melakukan query langsung ke koleksi `barcodes` berisi ~30.000 dokumen per lantai beberapa kali sehari, read Firestore melonjak ke ratusan ribu hingga jutaan read per hari dan biaya ikut naik sebanding jumlah PC.

3. **Ukuran File Foto PNG Asli Terlalu Besar (~272–535 KB/file):**
   - Dari observasi folder `\\M3200\FotoBarangJanganDihapus(Atas)`, file PNG berkisar **272 KB – 535 KB**.
   - Jika 30.000 foto aktif × 2 lantai (60.000 foto) di-upload mentah: total Storage membengkak hingga **±22 GB**, lambat dibuka oleh staf, dan memakan kuota download (*egress*) Storage berlipat ganda.

4. **Akses Langsung Browser ke Folder Lokal/LAN `\\M3200\...` Tidak Layak:**
   - Browser modern memblokir akses path SMB (`\\M3200\...`) maupun `file://` dari halaman web HTTPS.
   - Membuka akses PC `M3200` ke internet (tunnel/reverse proxy) menambah risiko keamanan dan membuat foto mati total bila `M3200` sibuk, sleep, atau jaringan lokal bermasalah.

5. **Skema `tblmasterbarang2` Memiliki Keunikan Khusus:**
   - **Data historis sangat besar:** `Primary` sudah mencapai `329.486` (L2) dan `525.392` (L1), sedangkan mayoritas baris lama sudah terjual.
   - **Nomor file foto tidak sama 1:1 dengan `Primary`:** contoh `Primary = 329486` (`CM-007116`) memiliki `AlamatFoto = ...\325771.png`. Agent wajib membaca nilai kolom `AlamatFoto`, bukan menebak dari `Primary`.
   - **Foto bersifat 1:1 unik per barcode:** Query `GROUP BY AlamatFoto HAVING COUNT(*) > 1` menghasilkan **0 baris**. Artinya setiap barcode memiliki file foto unik dan aman dihapus 1:1 saat barang diarsipkan.
   - **Tidak ada kolom `updated_at`:** Deteksi edit `Keterangan` (nama), `Persen Kadar`, `Pabrik`, atau penggantian file foto harus dilakukan secara ringan di sisi agent tanpa mengunci database kasir.
   - **Kolom `size` tergabung di dalam kolom `Pabrik`:** Ditemukan tiga pola nyata:
     - Panjang `CM` / rentang (L1 & L2): `P 43CM`, `P 67CM`, `UBS 35 CM`, `MJJ 16-17CM`, `HTM 17-18CM`
     - Prefix ukuran: `SIZE 19`, `SIZE 8`, `LG SIZE 17`, `ILY S10`, `CRM S11`
     - Angka langsung di akhir teks: `LG 15`
   - **Kolom `Lokasi Barang` desktop (mis. `CM`) bukan lokasi fisik web (`brankas`, `posting`, `barang-display`, `laku`):** Lokasi fisik di web bersumber dari Firestore `floors/{floorId}/barcodes`, sehingga Sync Agent **tidak boleh** menimpa field `location` milik Firestore.

6. **Kedua Sumber DB & Folder Foto Berada di PC `M3200`:**
   - `L1`: database `core_dbtokomasmelatibawah` + folder `\\M3200\FotoBarangJanganDihapus(Bawah)\...`
   - `L2`: database `core_dbtokomasmelatiatas` + folder `\\M3200\FotoBarangJanganDihapus(Atas)\...`
   - Karena Sync Agent dijalankan langsung di `M3200`, pembacaan foto dapat langsung dipetakan ke path drive lokal di `M3200` (I/O disk lokal, zero SMB network lag) sambil tetap menyertakan fallback UNC path.

7. **Keamanan Pipeline Kasir Berjalan:**
   - Daemon transaksi kasir [sync-agent-inventory.cjs](./sync-agent-inventory.cjs) berjalan tiap 30 detik. Pemrosesan gambar/katalog **harus berada di proses service terpisah** agar kompresi gambar tidak pernah menunda sinkronisasi penjualan/void kasir.

---

## 3. Sasaran Fitur

### Fitur di Web Aplikasi (`melati-app-vue`)
Staf memiliki **2 jalur akses** yang saling melengkapi (keduanya memakai 1 cache IndexedDB yang sama tanpa ekstra biaya read), dan dilindungi kontrol akses per user **`Akses Cari & Detail Barang`** (`settings/inventoryManajemen.catalogAccessUsers`):
1. **Pencarian Bebas Multi-Atribut via Tombol / Tab "Cari Barang" di [ManajemenStokView.vue](../src/views/inventory/ManajemenStokView.vue) ([CatalogSearchPanel.vue](../src/components/inventory/barcode-tracking/CatalogSearchPanel.vue)):**
   - Hanya tampil untuk Supervisor dan user yang diberi izin di `catalogAccessUsers` (user tanpa izin menjalankan `syncCatalogIndex(..., { syncDetails: false })` sehingga melewati unduhan `details-base.json.gz`, query `catalogDeltas`, dan shard arsip `details-archive-*.json.gz`).
   - Staf berizin dapat mengisi **satu atau kombinasi beberapa filter sekaligus**:
     - Teks bebas (`nama barang`, `barcode`, `pabrik`, atau `no nota reg`)
     - Lokasi fisik web (`Semua Aktif`, `Stok Brankas`, `Belum Posting`, `Display`, `Barang Rusak`, dll.)
     - Kategori (`CINCIN`, `KALUNG`, `GELANG`, dll.)
     - `Kadar (%)` (contoh `33.33`, `37.50`)
     - Rentang `Berat (gram)` min–max
     - `Size` (lingkar cincin maupun panjang kalung/gelang)
   - Default hanya menampilkan barang aktif (non-`laku` & non-`mutasi`), lengkap dengan badge lokasi real-time via [formatLocationLabel](../src/services/inventory-setting-service.js), thumbnail foto `loading="lazy"`, dan klik zoom detail barang.
2. **Melihat dari Modal "Rincian Barcode" ([BarcodeRincianModal.vue](../src/components/inventory/BarcodeRincianModal.vue)) & Riwayat Mutasi ([MutationLog.vue](../src/components/inventory/barcode-tracking/MutationLog.vue), [HistoryModal.vue](../src/components/inventory/HistoryModal.vue), [BulkDetailModal.vue](../src/components/inventory/barcode-tracking/BulkDetailModal.vue)):**
   - `BarcodeRincianModal` mengambil daftar barcode aktif dari cache lokal (`loc-base.json.gz` + delta), menggabungkannya di memori dengan detail katalog (jika `canViewCatalogDetails`), serta menampilkan tombol **Sinkronkan Data** (untuk Supervisor & Admin, memperbarui `quantity` sekaligus `details` subtype via `getCountFromServer` lalu memuat ulang via index lokal) dan **Muat Langsung Server** (khusus Supervisor).
   - Untuk item berstatus `laku`, `mutasi`, atau `barcodesHistory` pada modal riwayat/mutasi, detail teks dimuat secara *lazy on-demand* dari shard arsip bulanan `details-archive-{YYYY-MM}.json.gz`, sementara foto aktif-only tetap disembunyikan bagi barang tidak aktif.

### Fitur di Desktop Sync Agent (`sync-agent/sync-catalog-details.cjs`)
1. **Backfill Awal Selektif (Active-Only) & Backfill Arsip (`--backfill-archive`):** Menarik dan mengompres foto WebP hanya untuk barcode aktif (`floors/{floorId}/barcodes`), dengan deduplikasi `MAX(Primary)` per `ID Barang`, serta dapat membangun shard arsip teks bulanan `details-archive-{YYYY-MM}.json.gz` untuk histori item `laku`/`mutasi`/`barcodesHistory` tanpa foto WebP.
2. **Kompresi WebP Otomatis:** Resize maksimal sisi terpanjang `600px`, format `WebP` (quality `75`), turun dari ~380 KB menjadi **±15–25 KB/foto**.
3. **Sync Incremental, Edit Detector & Daily Rebuild Terjadwal:**
   - Item baru (`Primary > lastPrimary`) tiap **5 menit** (`INCREMENTAL_INTERVAL_MS`).
   - Deteksi edit langka (`Keterangan`, `Persen Kadar`, `Pabrik`, `AlamatFoto`, plus `mtimeMs`/`size` file foto) tiap **2 jam** (`EDIT_SCAN_INTERVAL_MS`) berbasis cache state atomik lokal JSON tanpa native build tools (`node-gyp`), serta *rebuild* harian `details-base.json.gz` pukul **02:30 WITA** (pruning item non-aktif ke shard arsip bulanan).
   - *Zero-Change Suppression:* Jika tidak ada perubahan, **0 write** ke Firestore maupun Storage.

---

## 4. Arsitektur Solusi ("Compressed Catalog Index + Incremental Delta + Lazy WebP")

Kunci efisiensi biaya untuk multi-PC adalah **tidak memakai Firestore sebagai mesin search full-scan** dan **tidak men-download ulang index besar berkali-kali dalam sehari**.

### Diagram Alur End-to-End

```mermaid
flowchart LR
    subgraph M3200["PC Server M3200 (Lokal)"]
        DB["MySQL :3307 (L1 & L2 tblmasterbarang2)"]
        IMG["Folder Foto Lokal (Bawah & Atas PNG)"]
        AGENT["sync-catalog-details.cjs (L1 & L2 terpisah dari Sales Daemon)"]
        STATE["catalog_state_L1/L2.json (Checksum + mtime)"]
        DB -->|"SELECT Non-Locking"| AGENT
        IMG -->|"fs.stat & sharp WebP 600px"| AGENT
        AGENT <--> STATE
    end

    subgraph FIREBASE["Firebase (asia-southeast2)"]
        ST_PHOTO["Storage: floors/{floorId}/barcode-photos/{BARCODE}.webp"]
        ST_BASE["Storage: details-base, loc-base & details-archive-YYYY-MM .json.gz"]
        FS_META["Firestore: floors/{floorId}/meta/catalogIndex (+ recentDeleted & archiveShards)"]
        FS_DELTA["Firestore: floors/{floorId}/catalogDeltas/{batchId}"]
        FS_BC["Firestore: floors/{floorId}/barcodes/{BARCODE}"]
        CF["Cloud Function: scheduledArchiveInactiveBarcodes (02:00 WITA)"]
        CF -->|"Prune laku >30h & hapus foto"| ST_PHOTO
        CF -->|"Patch loc-base & prune recentDeleted"| ST_BASE
    end

    subgraph BROWSER["Browser Staf (5-15 PC Bersamaan)"]
        IDB["IndexedDB Lokal Browser (Base + Archives Store)"]
        UI["ManajemenStokView, BarcodeRincianModal, StockOpname & Log"]
        IDB <-->|"Filter <15ms (0 Firestore reads)"| UI
    end

    AGENT -->|"Upload .webp & base/archive .json.gz (Admin SDK)"| ST_PHOTO
    AGENT -->|"02:30 WITA rebuild details-base & shard arsip"| ST_BASE
    AGENT -->|"Hanya item baru/ubah"| FS_DELTA
    AGENT -->|"Bump pointer versi & archiveShards"| FS_META

    FS_META -->|"1 read cek versi"| UI
    ST_BASE -->|"loc-base semua user; details-base & arsip hanya user berizin"| IDB
    FS_DELTA -->|"Delta detail (hanya user berizin)"| IDB
    FS_BC -->|"Delta lokasi: lastUpdated > locBaseAt"| IDB
    ST_PHOTO -->|"Lazy load 15 item/halaman + Disk Cache 1 tahun"| UI
```

### Skenario Banyak PC Membuka Aplikasi Bersamaan

```mermaid
sequenceDiagram
    participant PC1 as PC Kasir / Gudang 1
    participant PCN as PC Staf ke-N (Serentak)
    participant FS as Firestore (meta + delta)
    participant ST as Firebase Storage (CDN & Cache)

    Note over PC1,PCN: Jam 08:00 Pagi (Cold Sync Harian)
    PC1->>FS: Baca 1 doc meta/catalogIndex
    PCN->>FS: Baca 1 doc meta/catalogIndex
    FS-->>PC1: detailsVersion & locBaseAt
    FS-->>PCN: detailsVersion & locBaseAt
    PC1->>ST: Download loc-base.json.gz (+ details-base.json.gz jika berizin)
    PCN->>ST: Download loc-base.json.gz (+ details-base.json.gz jika berizin)
    PC1->>FS: Query barcodes (lastUpdated > locBaseAt) + catalogDeltas (jika berizin)
    PCN->>FS: Query barcodes (lastUpdated > locBaseAt) + catalogDeltas (jika berizin)
    Note over PC1,PCN: Gabung di IndexedDB masing-masing PC

    Note over PC1,PCN: Sepanjang Jam Kerja (Staf Search & Filter Bebas)
    PC1->>PC1: Ketik "FLOWER", kadar 37.5, brankas (0 reads, <15ms)
    PCN->>PCN: Filter berat 1.0-1.5gr, size 12, display (0 reads, <15ms)
    PC1->>ST: Lazy load 15 thumbnail .webp halaman 1 (Cache-Control 1 tahun)
```

---

## 5. Desain Skema Data, Parser Atribut, Storage & Keamanan

### A. Format Index Terkompresi (`details-base.json.gz` & `loc-base.json.gz`)

Agar 30.000 barang aktif ringan di Storage (~600–800 KB gzip untuk `details-base` dan ~200–300 KB gzip untuk `loc-base`) dan cepat di-parse di RAM browser:

**1. `floors/{floorId}/catalog/details-base.json.gz`**
```json
{
  "version": "20261201-023000",
  "floorId": "L2",
  "generatedAt": 1796063400000,
  "maxPrimary": 329486,
  "items": {
    "CM-007116": {
      "n": "CINCIN CHUBBY LOVE GOLD",
      "b": 1.01,
      "ep": 0,
      "k": 33.33,
      "s": "15",
      "sm": 15,
      "sx": 15,
      "p": "LG 15",
      "nr": "10072023",
      "pv": 1,
      "pt": "a9f3c1e2"
    }
  }
}
```
*Penjelasan field ringkas:*
* `n`: `Keterangan` (nama barang)
* `b`: `Berat EK` (number)
* `ep`: `Berat EP` (number, 0 bila kosong)
* `k`: `Persen Kadar` (number)
* `s`: `size` hasil ekstraksi terformat (mis. `"15"`, `"16-17cm"`, `"43cm"`)
* `sm` / `sx`: `sizeMin` / `sizeMax` numerik agar mudah filter range angka ukuran
* `p`: `Pabrik` asli (mis. `"LG 15"`, `"UBS 35 CM"`)
* `nr`: `No Nota Reg`
* `pv`: `photoVersion` (`0` = tidak ada foto; `>= 1` = punya foto WebP, angka naik tiap kali foto di-edit untuk *cache-busting* `?v=${pv}`)
* `pt`: 8-karakter token unduh Firebase Storage (`firebaseStorageDownloadTokens`)

**2. `floors/{floorId}/catalog/loc-base.json.gz`**
```json
{
  "version": "20261201-020500",
  "generatedAt": 1796061900000,
  "items": {
    "CM-007116": ["brankas", "CINCIN", null]
  }
}
```
*Nilai array:* `[location, category, detailType]` — hemat ukuran JSON hingga 60% dibanding object berulang.

**3. `floors/{floorId}/catalog/details-archive-{YYYY-MM}.json.gz` (Lazy Archive Shards)**
Menyimpan metadata teks item tidak aktif (`laku`, `mutasi`, `barcodesHistory`) yang dipartisi per bulan WITA untuk riwayat di `MutationLog`, `HistoryModal`, dan `BulkDetailModal` tanpa menggelembungkan `details-base.json.gz`. Hanya diunduh *on-demand* saat user berizin membuka riwayat item arsip yang belum ada di cache lokal.

**4. `floors/{floorId}/meta/catalogIndex` (1 Dokumen Firestore)**
```json
{
  "detailsVersion": "20261201-023000",
  "detailsAt": "Timestamp",
  "detailsPath": "floors/L2/catalog/details-base.json.gz",
  "detailsToken": "d8f21b40",
  "locVersion": "20261201-020500",
  "locAt": "Timestamp",
  "locPath": "floors/L2/catalog/loc-base.json.gz",
  "locToken": "7e11c409",
  "totalActiveDetails": 28450,
  "archiveShards": {
    "2026-11": { "v": "20261201-023000", "p": "floors/L2/catalog/details-archive-2026-11.json.gz", "t": "4b9c210e", "c": 1420 }
  },
  "recentDeleted": {
    "C-12345": 1796063500000
  }
}
```
*Field `recentDeleted`* dicatat dalam transaksi penghapusan/pembatalan (`deleteSingleBarcode`, `deleteBarcodesBatch`, `revertMutationLog`, mutasi manual) agar klien langsung menghapus barcode terhapus dari `locs`/`details` lokal sebelum rebuild malam berikutnya.

**5. `floors/{floorId}/catalogDeltas/{deltaId}` (Dokumen Delta Harian Firestore)**
Setiap kali Sync Agent menemukan barang baru atau edit (bukan tiap 5 menit kalau kosong), tulis 1 dokumen kecil (retensi 2 hari):
```json
{
  "floorId": "L2",
  "createdAt": "serverTimestamp()",
  "items": {
    "CM-007117": { "n": "...", "b": 1.25, "k": 37.5, "s": "12", "p": "SIZE 12", "pv": 1, "pt": "c19e002a" }
  }
}
```
Browser cukup menjalankan query `where("createdAt", ">", lastDeltaAtInIndexedDB)` — hanya membaca dokumen delta baru setelah sync terakhir PC tersebut!

### B. Spesifikasi Parser 3 Lapis Kolom `Pabrik` -> `size`

Diurutkan dari aturan paling spesifik ke umum:
1. **Lapis 1 (Panjang `CM` / Range — Kalung & Gelang):**
   Regex: `/(\d+(?:[.,]\d+)?)\s*(?:-\s*(\d+(?:[.,]\d+)?))?\s*CM\b/i`
   - `P 43CM` -> `s: "43cm"`, `sm: 43`, `sx: 43`
   - `UBS 35 CM` -> `s: "35cm"`, `sm: 35`, `sx: 35`
   - `MJJ 16-17CM` -> `s: "16-17cm"`, `sm: 16`, `sx: 17`
2. **Lapis 2 (Keyword `SIZE` / `SZ` / `S` — Cincin):**
   Regex: `/(?:SIZE|SZ|\bS)\s*[:.-]?\s*(\d+(?:[.,]\d+)?)/i`
   - `SIZE 19` -> `s: "19"`, `sm: 19`, `sx: 19`
   - `LG SIZE 17` -> `s: "17"`, `sm: 17`, `sx: 17`
   - `ILY S10` -> `s: "10"`, `sm: 10`, `sx: 10`
3. **Lapis 3 (Fallback Angka di Akhir — Misal `LG 15`):**
   Regex (hanya jika tidak mengandung `CM` & diawali kode pabrik huruf): `/^[A-Z]{1,6}\s+(\d{1,2}(?:[.,]5)?)\s*$/i` dengan batas wajar ukuran `4 <= angka <= 35`.
   - `LG 15` -> `s: "15"`, `sm: 15`, `sx: 15`
4. **Lainnya / Kosong (`NULL`, `""`, `"-"`):** Jika kosong atau tidak cocok ketiganya (misal barcode tanpa `Pabrik` atau hanya nama pabrik tanpa ukuran), `s: ""`, `sm: null`, `sx: null`. `p` disimpan sebagai `""` (bila kosong) atau teks pabrik asli.

**Aturan Defensif Nilai Kosong / Nullable (`tblmasterbarang2` & Web UI):**
Di skema MySQL `tblmasterbarang2`, hampir seluruh kolom (`ID Barang`, `Berat EK`, `Persen Kadar`, `Keterangan`, `Pabrik`, `AlamatFoto`, `No Nota Reg`) bersifat *nullable*. Untuk menjamin **0 error** saat sync maupun render di web:
- **Di Sync Agent:** Coerce string nullable dengan `String(val ?? "").trim()`, angka dengan `Number.isFinite(Number(val)) ? Number(val) : null` (jangan kirim `NaN`), dan jika `AlamatFoto` kosong atau file `.png` tidak ditemukan (`ENOENT`), tetap lanjutkan sync data teks dengan `pv: 0, pt: ""`.
- **Di Search Engine Frontend (`catalog-index-service.js`):**
  - Barcode aktif yang baru di-scan di web namun detail desktopnya belum ada di index tidak boleh crash (`detail` diperlakukan sebagai `{}`).
  - Pencarian teks bebas selalu memakai fallback `(item.n || "").toLowerCase()` dst.
  - **Filter numerik anti-jebakan JS:** Di JavaScript, `null <= 5` atau `"" <= 5` bernilai `true`. Saat filter `beratMin`/`beratMax`/`kadar`/`size` **diisi user**, wajib cek tipe dulu (`if (typeof item.b !== "number" || !Number.isFinite(item.b)) return false`). Sebaliknya jika filter `Size`/`Berat`/`Kadar` **tidak diisi**, barang yang tidak memiliki `Pabrik`/`size`/`berat` tetap aman tampil.
  - Dropdown opsi unik `Kadar` & `Size` menyaring nilai kosong/`null` sehingga tidak ada pilihan kosong di filter.
- **Di UI Vue (`ManajemenStokView.vue` & `BarcodeRincianModal.vue`):**
  - Tampilkan fallback `"-"` secara konsisten jika `nama`, `berat`, `kadar`, `size`, atau `pabrik` kosong (jangan render `"NaN"`, `"undefined"`, atau `"0 gr"` untuk berat kosong).
  - Jika `pv === 0` atau gambar gagal dimuat (`@error`), tampilkan ikon placeholder *"Tanpa Foto"* alih-alih ikon gambar pecah.

### C. Keamanan Foto, URL Token vs `getBlob()`, Storage Rules & CORS

1. **Mengapa Pakai Download Token `pt` di Katalog + `Cache-Control: public, max-age=31536000`:**
   - Memanggil `getDownloadURL()` satu per satu untuk 15 foto per halaman membutuhkan 15 API call tambahan sebelum `<img>` mulai loading.
   - Dengan menyertakan `firebaseStorageDownloadTokens` (`pt`) saat Sync Agent meng-upload `.webp` via `firebase-admin` lalu menyimpan `pt` di dalam file katalog (yang baru dapat diunduh user login terotentikasi):
     - URL gambar terbentuk instan di klien: `https://firebasestorage.googleapis.com/v0/b/<BUCKET>/o/<ENCODED_PATH>?alt=media&token=<pt>&v=<pv>`.
     - **0 request RPC tambahan** ke Storage metadata API; 15 foto langsung dimuat paralel dalam 1 roundtrip dan tersimpan di cache disk browser hingga 1 tahun (`?v=${pv}` memutus cache hanya bila foto diganti).
   - **Rule Storage di [storage.rules](../storage.rules):**
     Tambahkan blok read-only terotentikasi (client web dilarang menulis/menghapus):
     ```
     match /floors/{floorId}/barcode-photos/{fileName} {
       allow read: if isAuthenticated();
       allow write, delete: if false;
     }
     match /floors/{floorId}/catalog/{fileName} {
       allow read: if isAuthenticated();
       allow write, delete: if false;
     }
     ```
2. **Wajib Konfigurasi CORS Bucket Storage:**
   Tag `<img>` tidak terkena CORS, **tetapi** `fetch()` untuk mendownload `details-base.json.gz` dan `loc-base.json.gz` dari `https://firebasestorage.googleapis.com` **akan diblokir CORS browser** bila bucket Storage belum disetel.
   Konfigurasi CORS cukup dijalankan sekali dari skrip Node memakai `firebase-admin` (`bucket.setCorsConfiguration(...)`, tanpa perlu install `gsutil` di Windows) untuk origin `http://localhost:5173`, `https://sistem-antrian-76aa8.web.app`, dan domain produksi toko.

### D. Keamanan MySQL Desktop, Sync API Key, Firestore Rules & State Lokal M3200
- **Query MySQL 100% Read-Only:** Hanya memakai `SELECT` dengan koneksi yang sama (`192.168.18.180` / `localhost`, port `3307`) seperti [sync-agent-inventory.cjs](./sync-agent-inventory.cjs). Tidak ada `INSERT`/`UPDATE`/`DELETE` ke tabel desktop.
- **Query Tanpa Lock:**
  - Incremental memakai `WHERE Primary > ?` (Primary Key terindeks, < 2 ms).
  - Edit detector tiap **2 jam** memakai `SELECT` kolom teks ringkas secara bertahap (`LIMIT/keyset by Primary`) dengan consistent MVCC read InnoDB.
- **Keamanan Webhook Kasir & Firestore Rules:**
  - Endpoint HTTP Cloud Functions (`syncDesktopSales`, `syncDesktopVoid` di [desktop-sync.js](../functions/services/desktop-sync.js)) memvalidasi header `x-api-key` terhadap `process.env.SYNC_API_KEY` menggunakan `crypto.timingSafeEqual` (fail-closed tanpa token hardcoded); nilai `SYNC_API_KEY` diset pada [functions/.env](../functions/.env.example) dan `.env` di folder worker kasir `M3200`.
  - [firestore.rules](../firestore.rules) menggunakan pola default-deny dengan kontrol akses berbasis lantai & role (`settings/inventoryManajemen` dan `settings/passwords` hanya dapat ditulis `supervisor`; koleksi inventori & `users`/`userRoles` dibatasi sesuai role).
- **State Lokal Berbasis Atomic JSON (`catalog_state_{floorId}.json`) — Tanpa `better-sqlite3`:**
  - Untuk 30.000 item aktif (`{ pr, h, fm, fs, pv, pt }`), ukuran JSON ±2.2 MB dan dimuat Node.js dalam < 30 ms.
  - Disimpan memakai pola *write `.tmp` then `renameSync`* agar kebal mati lampu dan **tidak membutuhkan C++ Build Tools / `node-gyp`** saat deploy di PC Windows Server `M3200`.

---

## 6. Analisis Optimalisasi Sumber Daya & Estimasi Biaya Firebase

*(Seluruh angka berikut adalah **estimasi operasional** untuk skala ±30.000 item aktif/lantai dan 10 PC aktif bersamaan sepanjang hari, bukan hasil pengukuran live).*

| Komponen Firebase | Pendekatan Naif (Query Langsung + PNG Asli) | Pendekatan Terencana (`Index .json.gz + Delta + WebP`) | Dampak Penghematan |
| :--- | :--- | :--- | :--- |
| **Storage Size (60k foto aktif L1+L2)** | ~22,8 GB (`~380 KB/PNG`) | **~1,2 – 1,5 GB** (`~20 KB/WebP 600px`) + ~2 MB index gzip | **Hemat ~93% Storage**, konstan karena foto barang arsip terhapus |
| **Storage Egress / Bulan (10 PC)** | Download ulang ribuan data & PNG besar (~10+ GB/bulan) | Base gzip 1x/hari/PC (~10 MB/hari) + lazy foto 20 KB/klik dengan 1-yr browser cache (**~1,2 – 1,8 GB/bulan**) | Sangat kecil; jika kelak naik jauh, URL foto mudah dialihkan ke Cloudflare R2 (0 egress fee) |
| **Firestore Reads / Hari (10 PC)** | Buka modal/ketik filter scan ribuan dok (~300.000+ reads/hari) | 1 doc `meta` + `catalogDeltas` baru + `barcodes` mutasi hari itu (**±500 – 2.500 reads total semua PC/hari**) | **Hemat > 98% Reads**, tidak naik linier per ketikan/pencarian |
| **Firestore Writes / Hari** | Menulis 60k dokumen + update berulang | Backfill detail tidak menulis 60k dok ke `barcodes`; harian hanya tulis dokumen delta kecil saat ada item baru/edit (**puluhan writes/hari**) | **Hemat > 95% Writes** |
| **Cloud Functions Invocations** | Proxy upload/resize foto & search API via HTTP calls | **0 invocation tambahan** untuk transfer foto/detail (pakai Admin SDK dari `M3200`), hanya menumpang `scheduledArchiveInactiveBarcodes` jam 02:00 WITA | **0 extra compute cost** & tidak pernah terkena HTTP timeout/memory limit |

**Mekanisme Penjaga Biaya Tambahan di Frontend (`catalog-index-service.js` & Modul Inventori):**
1. **Sync Cooldown 5 Menit di Memori ([catalog-index-service.js](../src/services/catalog-index-service.js)):** Bila staf membuka-tutup panel pencarian, modal rincian, atau memulai Stock Opname berkali-kali dalam 5 menit (`SYNC_COOLDOWN_MS`), klien memakai data RAM/IndexedDB tanpa menembak ulang Firestore (`event-driven sync` hanya menyinkronkan delta lokasi saat ada mutasi lokal).
2. **Gating `syncDetails: false` bagi User Non-Berizin:** Akun yang tidak termasuk `catalogAccessUsers` melewati unduhan `details-base.json.gz`, query `catalogDeltas`, dan `details-archive-*.json.gz` (hemat Storage egress & Firestore Reads), sekaligus tetap memakai `loc-base.json.gz` untuk daftar barcode & Stock Opname.
3. **Tanpa `onSnapshot` ke `barcodes` atau `catalogDeltas` & Query Terbatas:** `StockOpname` membaca barcode aktif dari cache lokal; `fetchBarcodeDiscrepancies` dibatasi `limit(100)` plus item `resolved == false` dengan fallback kategori dari cache lokal; `autoResolveDiscrepancies` di-skip jika listener live memastikan `0` selisih atau di-chunk per 30 item.
4. **Zero-Change Suppression:** Bila pada siklus 5 menit maupun 2 jam tidak ada item baru/berubah, Sync Agent langsung berhenti lokal (0 write ke Storage & Firestore).

---

## 7. Rencana Integrasi dengan Sistem yang Sudah Berjalan

1. **Sync Agent di `M3200` (`C:\Sync\` & `C:\Sync-Data\`):**
   - Worker kasir [sync-agent-inventory.cjs](./sync-agent-inventory.cjs) (`MelatiSyncL1` & `MelatiSyncL2`) berjalan tiap 30 detik di foldernya (mis. `C:\Sync\`) dan wajib memiliki `SYNC_API_KEY` di file `.env` pada folder skrip tersebut.
   - Worker katalog [sync-catalog-details.cjs](./sync-catalog-details.cjs) (`MelatiCatalogL1` & `MelatiCatalogL2`) dapat berjalan dari folder terpisah (mis. `C:\Sync-Data\`) agar benar-benar terisolasi dari worker kasir; mendukung argumen `L1`/`L2` serta `--dry-run`, `--audit-parser`, `--limit`, `--backfill`, `--backfill-archive`, `--rebuild-base`, `--check-edits`, `--once`, `--photo-dir-override`, `--target-floor=TEST_L2`, `--cleanup-test`. Tidak membutuhkan `SYNC_API_KEY` karena menulis langsung via `serviceAccountKey.json`.

2. **Cloud Functions ([functions/services/barcodes.js](../functions/services/barcodes.js), [barcode-helpers.js](../functions/helpers/barcode-helpers.js), [desktop-sync.js](../functions/services/desktop-sync.js)):**
   - Pada `performBarcodeArchiving(floorId, 30)` yang dipanggil oleh `scheduledArchiveInactiveBarcodes` tiap jam 02:00 WITA:
     - Saat memindah barcode `laku`/`mutasi` > 30 hari ke `barcodesHistory`, hapus file `floors/{floorId}/barcode-photos/{barcodeId}.webp` dari Firebase Storage (`ignoreNotFound: true`).
     - Di akhir proses harian, patch `floors/{floorId}/catalog/loc-base.json.gz` menggunakan query delta `where("lastUpdated", ">", prevLocAt)` (index `location + lastUpdated` di [firestore.indexes.json](../firestore.indexes.json)), hapus ID yang diarsip/tercatat di `recentDeleted` (sekaligus prune penanda lama >7 hari), lalu update pointer `meta/catalogIndex`.
   - `executeMutationLogic` hanya meng-query `clipCodes` (chunk `array-contains-any` per 30) jika item berpindah dari lokasi posting; `deleteBarcodesBatch` memproses penghapusan klip secara atomik per batch transaksi; `syncDesktopSales` turut menyimpan `category` di `barcodeDiscrepancies`.
   - *Catatan:* Barang yang baru `laku` hari ini tetap mempertahankan `.webp` selama jendela arsip (30 hari) agar `syncDesktopVoid` tidak kehilangan foto saat pembatalan faktur; **di UI web foto langsung disembunyikan begitu `location` bernilai `laku` atau `mutasi`**.

3. **Frontend Vue (`src/`):**
   - [catalog-index-service.js](../src/services/catalog-index-service.js) & [catalog-search.js](../src/utils/catalog-search.js): Mengelola cache IndexedDB (`floors` + `archives`), cooldown 5 menit, resolusi lazy shard arsip bulanan, dan filter multi-atribut.
   - [ManajemenStokView.vue](../src/views/inventory/ManajemenStokView.vue) & [CatalogSearchPanel.vue](../src/components/inventory/barcode-tracking/CatalogSearchPanel.vue): Menampilkan tab/tombol **Cari Barang** sesuai hak akses `catalogAccessUsers` (yang diatur Supervisor di [PengaturanManajemenStokView.vue](../src/views/pengaturan/PengaturanManajemenStokView.vue)).
   - [BarcodeRincianModal.vue](../src/components/inventory/BarcodeRincianModal.vue): Menggabungkan daftar barcode lokal dengan detail katalog (jika `canViewCatalogDetails`), tombol **Sinkronkan Data** (`Supervisor` & `Admin`, sinkronisasi `quantity` + `details` subtype), **Muat Langsung Server** khusus `Supervisor`, serta label lokasi terpadu lewat [formatLocationLabel](../src/services/inventory-setting-service.js).
   - [StockOpname.vue](../src/components/inventory/barcode-tracking/StockOpname.vue) & [DiscrepancyDashboard.vue](../src/components/inventory/barcode-tracking/DiscrepancyDashboard.vue): `StockOpname` memanfaatkan `loc-base` lokal + varian lokasi kanonikal tanpa 4-field query ekstra (`firestore.indexes.json` diperbarui); resolusi selisih desktop dijalankan atomik via `runTransaction` lengkap dengan `barcodeMutationLogs` dan penanda `markCatalogLocDirty`.

---

## 8. Strategi Testing di PC Lain Sebelum Menjalankan Langsung di `M3200` (Tanpa Emulator)

Pengujian dilakukan langsung dari terminal **PC testing** tanpa install Java ataupun Firebase Emulator, melalui 3 gerbang berurutan sebelum rollout ke `M3200`:

### Gerbang 1: Uji `--dry-run` Read-Only MySQL & UI Lokal Offline (`0` Biaya Cloud)
Dilakukan dari PC testing yang terhubung ke LAN toko (`192.168.18.180:3307`) dengan foto sample lokal (20–50 PNG disalin ke folder lokal PC testing, atau membaca read-only via UNC `\\M3200\...` dengan `--limit=50`):
1. **Audit Parser Kolom `Pabrik` (`0` koneksi Firebase):**
   - Jalankan `node sync-catalog-details.cjs L1 --dry-run --audit-parser` dan `L2 --dry-run --audit-parser`.
   - Mengaudit ribuan baris `tblmasterbarang2` untuk menguji parser 3-lapis `size` (`LG 15`, `P 43CM`, `MJJ 16-17CM`, `SIZE 19`, `ILY S10`, termasuk baris `Pabrik` yang `NULL`/kosong) dan memperbaiki regex bila ada pola baru yang terlewat.
2. **Kompresi WebP Lokal & Simulasi UI Offline (`npm run dev`):**
   - Jalankan `node sync-catalog-details.cjs L2 --dry-run --limit=100 --photo-dir-override="C:\SampleFoto"`.
   - Verifikasi rasio kompresi `.webp` (target rata-rata <= 30 KB), ukuran `details-base.json.gz`, serta generate sample data lokal ke folder mock dev agar halaman **Cari Barang** & **Rincian Barcode** di `npm run dev` (`http://localhost:5173`) dapat diuji tampilannya secara offline (termasuk fallback `"-"` saat `Pabrik`/atribut kosong dan placeholder saat tanpa foto).
   - Uji deteksi edit: ubah dummy string/mtime 1 file sample di mode test dan pastikan hanya 1 item tersebut yang terdeteksi berubah (`pv` naik `+1`).

### Gerbang 2: Canary Test di Floor Uji Terisolasi `TEST_L2` (50–100 Item di Firebase Asli)
Karena seluruh path Storage dan koleksi Firestore dipisah per `floors/{floorId}/...` dan [storage.rules](../storage.rules) memakai wildcard `{floorId}`, pengujian integrasi cloud nyata dapat memakai floor uji **`TEST_L2`** (~2 MB Storage, praktis Rp 0, dan **sama sekali tidak menyentuh `floors/L1` maupun `floors/L2`**):
1. Pastikan `storage.rules` terbaru ter-deploy dan `setup-storage-cors.cjs` sudah dijalankan sekali.
2. Jalankan Sync Agent dari PC testing mengarah ke `TEST_L2`:
   - `node sync-catalog-details.cjs L2 --target-floor=TEST_L2 --backfill --limit=100 --once`
3. Buka aplikasi Vue (`npm run dev` dengan parameter dev arah katalog `TEST_L2`) secara bersamaan dari **3–4 browser/profil** (`Chrome`, `Chrome Incognito`, `Edge`, atau browser PC lain via IP LAN):
   - **Test Cold Sync & CORS Asli:** Pastikan download `.json.gz` dari Storage berhasil tanpa blokir CORS dan tersimpan di **IndexedDB**.
   - **Test Warm Refresh & Cooldown:** Buka-tutup modal dan filter berkali-kali dalam cooldown **5 menit** -> pantau tab Network DevTools bahwa **0 unduh ulang `.json.gz`** dan **0 query berulang ke Firestore**.
   - **Test Akses Gating & Lazy Archive:** Login sebagai akun non-berizin -> verifikasi tab **Cari Barang** tersembunyi dan Network tidak mengunduh `details-base.json.gz`/`details-archive-*.json.gz`; lalu login sebagai Supervisor / akun berizin dan buka riwayat item non-aktif di `MutationLog`/`HistoryModal` -> pastikan shard `details-archive-YYYY-MM.json.gz` termuat sesuai bulan.
   - **Test Search Akurasi & Performa:** Cari kombinasi *"CINCIN" + lokasi "Stok Brankas" + kadar "37.5" + size "15" + berat "1.0 - 1.5"* serta cek item yang kolom `Pabrik`/fotonya kosong tetap aman tampil.
   - **Test Aktif-Only, `laku`, `void`, & Edit Foto:** Simulasikan 1 barcode test menjadi `laku` di `TEST_L2` -> pastikan foto langsung diblokir di UI; uji kembalikan (`void`) -> foto tampil lagi; lalu ubah 1 foto test & jalankan `--once` untuk memastikan `pv` naik dan Disk Cache browser memperbarui foto.
   - **Test Putus Koneksi & Cleanup:** Simulasikan koneksi terputus di tengah cycle (pastikan `lastPrimary` tidak lompat), lalu setelah tes selesai jalankan `node sync-catalog-details.cjs L2 --target-floor=TEST_L2 --cleanup-test` agar seluruh data `floors/TEST_L2` terhapus bersih.

### Gerbang 3: Pre-Flight & Rollout Bertahap di `M3200` (Sebelum Full Rollout)
1. Uji langsung di `M3200` dengan `node sync-catalog-details.cjs L2 --dry-run --limit=50` untuk memastikan path drive lokal (`D:\FotoBarangJanganDihapus(Atas)` & `Bawah`) terbaca mulus dan binary `sharp` kompatibel dengan OS Server `M3200`.
2. Eksekusi **Backfill `L2` (Atas) terlebih dahulu** di luar jam sibuk toko (`--backfill --once`) -> cek hasil di web dari 2–3 PC staf dan pantau Firebase Console Usage selama 24 jam.
3. Lanjutkan **Backfill `L1` (Bawah)**, lalu daftarkan NSSM services `MelatiCatalogL1` dan `MelatiCatalogL2` (pastikan `.env` berisi path foto lokal serta `serviceAccountKey.json` tersedia di folder worker katalog, dan `SYNC_API_KEY` terpasang di `.env` folder worker kasir `MelatiSyncL1`/`MelatiSyncL2`).

---

## 9. Risiko & Rencana Mitigasi

| Risiko | Dampak | Mitigasi Teknis |
| :--- | :--- | :--- |
| **Bucket Storage belum dipasang CORS** | Gagal fetch `details-base.json.gz` dari web (hanya `<img>` yang jalan) | Sertakan skrip setup CORS 1x pakai `firebase-admin` `bucket.setCorsConfiguration` sebelum rollout UI |
| **Native binary `sharp` gagal di Windows Server M3200** | Worker crash saat start di `M3200` | Uji `--dry-run --limit=10` di `M3200` sebelum daftar NSSM; pastikan versi Node.js LTS kompatibel |
| **Barang baru belum terscan ke web vs belum ter-sync dari desktop** | Jeda ~5 menit sebelum nama/foto barang baru muncul di web | Tampilkan info *"Menunggu sync detail desktop"* bila barcode baru ada di `barcodes` tapi belum masuk `catalogDeltas`, plus tombol refresh delta |
| **Nomor seri `ID Barang` dipakai ulang di desktop** | Detail lama menimpa detail baru | Backfill dan lookup MySQL selalu menggunakan `MAX(Primary)` per `ID Barang` |
| **Koneksi internet toko putus sementara** | Upload foto/delta gagal pada cycle berjalan | Watermark `lastPrimary` dan checksum state JSON lokal **hanya di-update setelah upload Firestore & Storage sukses**; item gagal otomatis terulang pada cycle berikutnya |
| **Kredensial `serviceAccountKey.json` bocor ke Git** | Akses penuh Admin Firebase terekspos | Masukkan `sync-agent/serviceAccountKey.json`, `sync-agent/*.json` state, dan `_dry_run_out/` ke `.gitignore` pada langkah pertama sebelum pembuatan skrip |
| **Kolom `Pabrik`, `AlamatFoto`, atau atribut lain bernilai `NULL` / kosong** | Crash `.trim()`/`.toLowerCase()`, hasil filter berat/size keliru (`null <= x`), atau broken image di UI | Normalisasi null-safe di agent, guard `Number.isFinite` sebelum filter numerik, fallback `"-"` di UI & `@error` fallback placeholder |
