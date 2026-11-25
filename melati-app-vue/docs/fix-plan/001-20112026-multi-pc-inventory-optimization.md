# Rencana Perbaikan: Optimasi Multi-PC & Jaminan Integritas Perpindahan Barcode

Dokumen ini berisi arsitektur teknis, analisis beban 15 PC, akar masalah bug "Notif Berhasil tapi Barcode Belum Pindah", serta rencana perbaikan menyeluruh untuk modul **Inventory & Manajemen Stok** pada Melati Gold Gallery Web App.

---

## 1. Analisis Beban Skala 15 PC (Kondisi Eksisting vs Masalah)

Di toko fisik, sistem web digunakan secara paralel oleh hingga **15 PC / Tablet** (kasir lantai 1, kasir lantai 2, staf display, brankas, supervisor, dan admin).

### Simulasi Beban Saat 15 PC Berjalan Bersamaan (Cara Eksisting):
| Titik Operasi | Aksi di 15 PC | Beban Reads Firestore | Beban Jaringan & Memori | Risiko Kritis |
| :--- | :--- | :--- | :--- | :--- |
| **Buka Modal Rincian Display** (~8.000 barcode) | 15 PC membuka rincian barcode saat stok opname/cek pagi | **120.000 reads** *(15 PC × 8.000 docs)* | **~60 MB data transfer**, RAM browser naik tajam | Kuota gratis Firestore (50.000 read/hari) langsung habis dalam 1 sesi, biaya melonjak. |
| **Kegagalan Cache Browser** (`readBarcodeCache`) | Cache dibuang jika `expectedQty ≠ count` | Berulang terus di setiap klik | Data diunduh berulang-ulang | PC kasir dengan spesifikasi standar mengalami freeze / lag. |
| **Widget Selisih Realtime** (`UnscannedSalesWidget`) | 15 PC mendengarkan seluruh dokumen tanpa batas | **15 × N dokumen selisih** (ribuan dokumen) | Listener aktif terus menerus di 15 tab | Tagihan Firestore bertambah setiap detik saat ada transaksi baru. |
| **Update Manual Display** | Staf mengetik angka di kolom update Display | Write ke `stocks/barang-display` | Tidak menyentuh koleksi `barcodes` | Kolom "Jumlah" di tabel menjadi tidak sama dengan modal rincian barcode. |
| **Auto-Write Konkuren** (Jika auto-heal dijalankan di klien) | 15 PC mendeteksi selisih lalu serentak menulis | 15 concurrent writes ke 1 dokumen | Write contention | Konflik konkurensi data (*race condition*). |

---

## 2. Analisis Mendalam Bug: "Notifikasi Berhasil, tapi Barcode Belum Berpindah"

Berdasarkan audit menyeluruh terhadap kode mutasi barcode (`BarcodeUpdateModal.vue`, `ClipManager.vue`, `barcode-service.js`, dan Cloud Functions `executeMutationLogic`), ditemukan **5 akar penyebab utama** mengapa barcode seolah tidak berpindah ke lokasi/jenis tujuan padahal muncul notifikasi sukses:

### Akar Masalah 1: Stale Cache di Frontend (`sessionStorage` & In-Memory Cache)
- Saat membuka rincian barcode, `BarcodeRincianModal.vue` menyimpan daftar barcode di `sessionStorage` dengan key prefix `melati-bc-strict-cat-v2:*`.
- Ketika staf memindahkan barcode lewat `BarcodeUpdateModal.vue` atau `ClipManager.vue`:
  - Transaksi Firestore berhasil dieksekusi.
  - Namun, **`sessionStorage` dan memory cache TIDAK PERNAH DIHAPUS / DI-INVALIDASI** untuk lokasi asal maupun lokasi tujuan!
  - Saat staf membuka kembali modal rincian di lokasi tujuan, browser langsung mengambil data lama dari `sessionStorage`. Akibatnya, barcode baru tersebut **tidak tampak di layar**.
  - Staf mengira mutasi gagal, padahal di database Firestore barcode sudah berada di tujuan.

### Akar Masalah 2: Inkonsistensi Key Lokasi (Location Aliases Mismatch)
- Sistem memiliki variasi penamaan lokasi yang berbeda antara konfigurasi tabel dan database:
  - Display: `barang-display` vs `display`
  - Belum Posting: `posting` vs `belum-posting` vs `belum_posting`
  - Sudah Posting / Admin: `admin` vs `sudah-posting` vs `sudah_posting`
  - Barang Rusak: `barang-rusak` vs `rusak`
- Di `BarcodeRincianModal.vue` (baris 805), toleransi alias hanya dibuat untuk display (`["barang-display", "display"]`). Untuk lokasi lain, query menggunakan `where("location", "in", [loc])` secara kaku.
- Jika klip memutasikan barang ke lokasi dengan key `"admin"`, tetapi tabel stok diatur dengan key `"sudah-posting"`, barcode tersebut tidak akan pernah muncul saat mengklik rincian "Sudah Posting"!

### Akar Masalah 3: Parameter `defaultDetailType` Terlewat di `ClipManager.vue`
- Pada `ClipManager.vue` baris 1286:
  ```javascript
  const targetDetailType = getClipSubType(selectedClip.value) || inputDetailType.value || "";
  ```
  Nilai `targetDetailType` sudah dihitung, namun pada pemanggilan `executeBarcodeMutation` di baris 1289–1298, parameter `defaultDetailType` **LUPA DIKIRIMKAN**.
- Akibatnya, barcode yang dipindahkan jenisnya tidak ter-update ke klasifikasi sub-tab yang sesuai (misal: tetap berada di sub-tab lama atau masuk tab `LAINNYA`), sehingga staf mengira barang belum berpindah jenis.

### Akar Masalah 4: Fallback Kategori Statis di Cloud Functions (`PREFIX_TO_CATEGORY`)
- Pada `functions/helpers/barcode-helpers.js`:
  ```javascript
  mainCat = PREFIX_TO_CATEGORY[prefix] || "CINCIN";
  ```
- Jika toko menambahkan jenis card baru di `PengaturanManajemenStokView.vue` (misal perhiasan dengan prefix custom), dan parameter kategori dari UI tidak tersalurkan dengan benar, backend otomatis memaksa kategori barang menjadi `"CINCIN"`. Barang masuk ke tab Cincin, bukan ke kategori yang dipilih!

### Akar Masalah 5: Desinkronisasi Antar 15 PC Toko
- Jika PC-1 memindahkan barcode ke Display, PC-2 yang sudah membuka halaman display tidak mengetahui adanya perpindahan tersebut karena PC-2 memegang cache lokal.
- Tanpa validasi berbasis timestamp server (`lastUpdated`), PC-2 akan terus menampilkan daftar lama sampai browser di-refresh paksa.

---

## 3. Strategi Arsitektur & Solusi Tuntas (6 Pilar Utama)

```mermaid
flowchart TD
    subgraph Multi_PC["15 PC Kasir / Staf Toko"]
        PC1["PC 1 (Kasir L1)"]
        PC2["PC 2 (Kasir L2)"]
        PC3["PC 3 (Display)"]
        PCn["PC 4..15 (Staf / Supervisor)"]
    end

    subgraph Mutation_Integrity["Jaminan Integritas Perpindahan Barcode"]
        M1["1. Normalisasi Kanonikal Lokasi (Canonical Location Mapping)"]
        M2["2. Kirim Eksplisit Category & defaultDetailType"]
        M3["3. Purge Cache Lokal Klien saat Mutasi Sukses"]
        M4["4. Sinkronisasi Antar-PC via Server Timestamp (lastUpdated)"]
    end

    subgraph Read_Optimization["Optimasi Performa & Biaya (Hemat 99,8% Reads)"]
        R1["5. Tab & Counter pakai getCountFromServer (8 Reads untuk 8.000 docs)"]
        R2["6. Tabel Barcode pakai Server Pagination: limit 15 (15 Reads)"]
    end

    subgraph Defensive_UI["Proteksi Antarmuka"]
        D1["7. Matikan Tombol Update Display via Pengaturan (Kolom Aksi Sembunyi)"]
        D2["8. Tombol 'Sinkronkan Angka' Khusus Supervisor"]
    end

    Multi_PC --> Mutation_Integrity
    Mutation_Integrity --> Read_Optimization
    Read_Optimization --> Defensive_UI
```

---

## 4. Rincian Rencana Perbaikan

### Pilar 1: Jaminan Integritas Perpindahan Barcode & Pembersihan Cache
1. **Helper Invalidasi Cache Terpusat**:
   - Buat fungsi `invalidateBarcodeCache(floorId, category, [locOrigin, locDest])`:
     - Menghapus entri `sessionStorage` yang relevan.
     - Membersihkan in-memory cache di Vue ref.
   - Dipanggil seketika pada:
     - `BarcodeUpdateModal.vue` saat mutasi selesai (sebelum modal tertutup).
     - `ClipManager.vue` saat klip dipindahkan atau disinkronkan.
     - Fungsi rekonsiliasi dan pembatalan mutasi.
2. **Koneksi Cache Antar-PC Berbasis Timestamp Server**:
   - Di `BarcodeRincianModal.vue`: Simpan data cache bersama field `timestamp`.
   - Sebelum menggunakan cache, bandingkan timestamp cache dengan field `stocks[location][category].lastUpdated` dari Firestore.
   - Jika timestamp dokumen stok di server lebih baru dari cache (artinya ada PC lain yang baru saja melakukan mutasi), **cache langsung dibuang otomatis dan data terbaru ditarik**.

### Pilar 2: Normalisasi Lokasi Kanonikal (Canonical Location Resolver)
1. **Penyatuan Alias Lokasi**:
   - Buat fungsi resolver kanonikal di `inventory-service.js` dan backend:
     ```javascript
     export function getCanonicalLocationVariants(locKey) {
       const clean = String(locKey || "").trim().toLowerCase();
       if (clean === "barang-display" || clean === "display") return ["barang-display", "display"];
       if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return ["posting", "belum-posting", "belum_posting"];
       if (clean === "admin" || clean === "sudah-posting" || clean === "sudah_posting") return ["admin", "sudah-posting", "sudah_posting"];
       if (clean === "barang-rusak" || clean === "rusak") return ["barang-rusak", "rusak"];
       return [locKey];
     }
     ```
   - Di `BarcodeRincianModal.vue`, gunakan `getCanonicalLocationVariants(props.location)` pada klausul `where("location", "in", variants)`.
   - Di `executeMutationLogic`, selalu simpan lokasi dalam bentuk standar (`barang-display`, `posting`, `admin`, `brankas`, dll.).

### Pilar 3: Perbaikan Parameter Mutasi Klip & Override Kategori
1. **Perbaikan `ClipManager.vue` (Baris 1289)**:
   - Tambahkan parameter `defaultDetailType: targetDetailType` pada pemanggilan `executeBarcodeMutation`.
   - Pastikan kategori (`category`) yang dikirim selalu valid sesuai ID card aktif.
2. **Proteksi Backend `executeMutationLogic`**:
   - Jangan pernah default ke `"CINCIN"` jika kategori telah ditentukan oleh caller.
   - Simpan audit log mutasi yang mencatat secara akurat: `origin`, `destination`, `category`, dan `detailType`.

### Pilar 4: Optimasi Modal Rincian Display (Hemat 99,8% Reads)
1. **Firestore Aggregation Query (`getCountFromServer`)**:
   - Tab `Semua` dan tab warna/hala dihitung menggunakan `count()` native Firestore $\rightarrow$ 8.000 barcode hanya memakan **8 reads**.
2. **Server-Side Cursor Pagination**:
   - Tampilkan tabel barcode dengan `limit(15)` dan cursor pagination $\rightarrow$ hanya **15 reads** per halaman.
3. **Ekspor / Salin Semua Barcode**:
   - Menggunakan endpoint Cloud Function callable ringan `getCategoryBarcodeStrings` yang hanya mengembalikan array string barcode (payload ~80 KB vs 4 MB).

### Pilar 5: Menjadikan Barcode Sebagai Rujukan Utama (Penyelarasan Kolom Jumlah)
1. **Sinkronisasi Terkendali**:
   - Nilai kolom "Jumlah" di tabel stok di-sync langsung dari hasil hitungan fisik barcode riil via tombol supervisor: **"🔄 Sinkronkan ke Tabel Stok"** atau saat opname selesai.
   - Mencegah auto-write konkuren dari 15 PC yang dapat memicu race condition.

### Pilar 6: Fitur Aktif/Nonaktifkan Tombol Update Display & Sembunyikan Kolom Aksi
1. **Di `PengaturanManajemenStokView.vue`**:
   - Tambah toggle switch `allowDisplayManualUpdate` (Default: `false` / nonaktif).
2. **Di `ManajemenStokView.vue`**:
   - Sembunyikan header `<th class="text-center">Aksi</th>` dan seluruh `<td>` kolom Aksi jika update display dinonaktifkan.
   - Menghilangkan celah staf kasir mengetik angka display secara manual yang memicu selisih dengan barcode fisik.

---

## 5. Rincian File yang Akan Dimodifikasi

| No | File Target | Perubahan yang Dikerjakan |
| :--- | :--- | :--- |
| **1** | `src/components/inventory/BarcodeUpdateModal.vue` | Invalidate cache pasca-mutasi berhasil, kirim detailType & category yang terstandarisasi. |
| **2** | `src/components/inventory/barcode-tracking/ClipManager.vue` | Perbaiki pengiriman `defaultDetailType` di baris 1289, pasang invalidasi cache pasca-pindah klip. |
| **3** | `src/components/inventory/BarcodeRincianModal.vue` | Implementasi `getCountFromServer`, server pagination `limit(15)`, toleransi alias lokasi kanonikal, dan sinkronisasi cache berbasis server timestamp. |
| **4** | `src/views/pengaturan/PengaturanManajemenStokView.vue` | Tambah toggle pengaturan `allowDisplayManualUpdate` dan simpan ke Firestore. |
| **5** | `src/views/inventory/ManajemenStokView.vue` | Sembunyikan kolom Aksi secara kondisional jika tombol update display dinonaktifkan. |
| **6** | `src/services/inventory-service.js` | Tambahkan helper `getCanonicalLocationVariants`, helper cache invalidation, dan `syncStockCounterFromBarcodes`. |
| **7** | `functions/helpers/barcode-helpers.js` | Perbaiki fallback category dinamis dan normalisasi lokasi kanonikal di backend. |

---

## 6. Matriks Hasil Perbaikan & Keandalan

| Aspek | Kondisi Eksisting | Setelah Perbaikan | Status |
| :--- | :--- | :--- | :--- |
| **Status Barcode Pasca-Pindah** | Sering tidak tampak karena tertutup cache lama | Seketika muncul di lokasi/jenis tujuan (cache otomatis di-purge) | **Tuntas Teratasi** |
| **Ketepatan Jenis & Warna** | Parameter klip hilang, salah tab | Parameter terkirim utuh, masuk ke tab yang benar | **100% Akurat** |
| **Reads saat 15 PC Buka Display** | 120.000 reads | 345 reads (turun 99,7%) | **Sangat Hemat** |
| **Beban Jaringan Toko** | ~60 MB | ~180 KB | **Ringan & Instan** |
| **Kesesuaian Angka Tabel vs Barcode** | Sering selisih akibat update manual | Kolom aksi disembunyikan, rujukan utama adalah barcode | **Konsisten** |

---

## 7. Tahapan Pengerjaan

1. **Tahap 1**: Terapkan perbaikan cache invalidation & normalisasi lokasi kanonikal di frontend (`inventory-service.js`).
2. **Tahap 2**: Perbaiki pengiriman parameter `defaultDetailType` di `ClipManager.vue` dan purge cache di `BarcodeUpdateModal.vue`.
3. **Tahap 3**: Implementasi toggle pengaturan `allowDisplayManualUpdate` di Pengaturan Stok & sembunyikan kolom Aksi di Tabel Manajemen Stok.
4. **Tahap 4**: Terapkan optimasi `getCountFromServer`, cursor pagination, dan tombol sinkronisasi supervisor di `BarcodeRincianModal.vue`.
5. **Tahap 5**: Pengujian mutasi barcode antar-lokasi dan verifikasi performa multi-PC.

---

## 8. Daftar Task Implementasi (Actionable Task List)

Daftar checklist terukur untuk pengerjaan kode:

### Task 1: Layanan Inti & Helper Kanonikal (`src/services/inventory-service.js`)
- [x] **Task 1.1**: Buat helper `getCanonicalLocationVariants(locKey)` untuk memetakan alias lokasi (`display` $\leftrightarrow$ `barang-display`, `belum-posting` $\leftrightarrow$ `posting`, `sudah-posting` $\leftrightarrow$ `admin`, `rusak` $\leftrightarrow$ `barang-rusak`).
- [x] **Task 1.2**: Buat helper `invalidateBarcodeCache(floorId, category, locations)` untuk membersihkan `sessionStorage` (`melati-bc-*`) dan in-memory cache lokasi asal & tujuan.
- [x] **Task 1.3**: Buat fungsi `syncStockCounterFromBarcodes(floorId, mainCat, location, petugas)` berbasis `getCountFromServer` untuk memperbarui counter `stocks/{location}[mainCat]` agar angka kolom jumlah 100% identik dengan barcode fisik.
- [x] **Task 1.4**: Pasang `limit(50)` dan filter tanggal bulan berjalan pada `subscribeBarcodeDiscrepancies` untuk menghentikan pembacaan ribuan dokumen lama.

### Task 2: Perbaikan Bug Perpindahan Barcode & Cache Purge (`BarcodeUpdateModal.vue` & `ClipManager.vue`)
- [x] **Task 2.1**: Di `src/components/inventory/BarcodeUpdateModal.vue`, pasang panggilan `invalidateBarcodeCache` seketika saat `executeBarcodeMutation` sukses (sebelum modal ditutup).
- [x] **Task 2.2**: Di `src/components/inventory/barcode-tracking/ClipManager.vue` (baris 1289), kirimkan parameter `defaultDetailType: targetDetailType` pada pemanggilan `executeBarcodeMutation`.
- [x] **Task 2.3**: Di `src/components/inventory/barcode-tracking/ClipManager.vue`, pasang panggilan `invalidateBarcodeCache` pada fungsi mutasi klip dan auto-sync jenis klip.
- [x] **Task 2.4**: Pastikan nilai `destination` dan `category` yang dikirim dari form selalu dinormalisasi sesuai key kanonikal.

### Task 3: Pengaturan Toggle Update Display & Sembunyikan Kolom Aksi
- [x] **Task 3.1**: Di `src/views/pengaturan/PengaturanManajemenStokView.vue`, tambahkan switch pengaturan `allowDisplayManualUpdate` (Default: `false`) di panel samping pengaturan.
- [x] **Task 3.2**: Simpan dan load setting `allowDisplayManualUpdate` dari dokumen `floors/{floorId}/settings/inventory` dengan proteksi hak akses supervisor.
- [x] **Task 3.3**: Di `src/views/inventory/ManajemenStokView.vue`, tambahkan computed `showActionColumn` berbasis kondisi: `!isBarcodeEnabled || formSettings.allowDisplayManualUpdate === true`.
- [x] **Task 3.4**: Pasang `v-if="showActionColumn"` pada header `<th class="text-center">Aksi</th>` dan seluruh `<td>` kolom Aksi pada tabel stok fisik.

### Task 4: Optimalisasi Ekstrem Modal Rincian Barcode (`src/components/inventory/BarcodeRincianModal.vue`)
- [x] **Task 4.1**: Ganti query seluruh 8.000 dokumen untuk badge tab dengan Firestore Aggregation `getCountFromServer(qCount)` (hemat 99,8% reads).
- [x] **Task 4.2**: Terapkan `getCanonicalLocationVariants(props.location)` pada query pencarian barcode aktif.
- [x] **Task 4.3**: Terapkan server-side pagination dengan `limit(15)` dan cursor `startAfter` untuk tabel daftar barcode, menggantikan client-side slicing 8.000 item.
- [x] **Task 4.4**: Sinkronkan cache lokal dengan membandingkan timestamp lokal terhadap field `stocks[location][category].lastUpdated` server (auto-purge saat PC lain melakukan mutasi).
- [x] **Task 4.5**: Tambahkan tombol khusus supervisor **"🔄 Sinkronkan ke Tabel Stok"** yang memicu `syncStockCounterFromBarcodes` dengan konfirmasi Swal.
- [x] **Task 4.6**: Optimasi fitur "Salin Semua Barcode" agar mengambil daftar string secara lazy on-demand tanpa merender ribuan elemen ke DOM.

### Task 5: Pengujian & Verifikasi Menyeluruh
- [ ] **Task 5.1**: Uji coba mutasi barcode satuan & kelompok: verifikasi barcode langsung muncul di lokasi tujuan dan hilang dari lokasi asal seketika.
- [ ] **Task 5.2**: Uji coba pemindahan klip di `ClipManager.vue`: verifikasi barcode masuk ke `detailType` (warna/hala) yang tepat di modal rincian.
- [ ] **Task 5.3**: Uji coba switch `allowDisplayManualUpdate`: verifikasi kolom Aksi hilang saat nonaktif dan muncul kembali saat aktif.
- [ ] **Task 5.4**: Verifikasi konsumsi Firestore reads saat membuka modal rincian Display (~8.000 barcode) turun ke $\le 25$ reads.
- [ ] **Task 5.5**: Uji coba pembukaan bersamaan di 2 tab browser berbeda untuk memastikan data antar-klien selalu sinkron tanpa lag.
