# Rencana Perbaikan: Logika "Replace / Reconcile Display" Langsung di Web

Dokumen ini berisi rencana arsitektur dan teknis implementasi fitur **Rekonsiliasi / Replace Display Massal** untuk menyinkronkan 100% data barcode di etalase toko (POS Desktop) dengan sistem Web App Melati.

---

## 1. Latar Belakang & Masalah Saat Ini

1. **Peran Sistem:**
   - **POS Desktop** adalah sistem kasir utama dan pencatatan fisik toko harian.
   - **Web App** digunakan sebagai sistem bantu operasional (stok opname, kontrol brankas, pelacakan barcode, dan pencocokan closing).
2. **Akar Masalah Selisih:**
   - Adanya transaksi penjualan desktop di masa lalu yang berstatus *Dilewati* (*ignored*) atau *Selisih* (*discrepancy*), sehingga barcode barang yang sudah laku di toko fisik masih tersangkut di lokasi `barang-display` web (contoh: Kalung di tabel stok = 1.049 pcs, namun di database rincian barcode = 1.247 pcs).
   - Adanya barang display baru di desktop yang belum terinput ke web.
3. **Solusi Optimal:**
   Pengguna cukup mengekspor 1 kolom daftar seluruh barcode Display yang aktif dari POS Desktop, lalu memasukkannya ke Web App. Sistem web akan melakukan pencocokan (*reconciliation*) otomatis dengan aman.

---

## 2. Alur Kerja Rekonsiliasi (4 Langkah Utama)

```mermaid
flowchart TD
    A["Daftar Barcode Display dari POS Desktop (1 Kolom)"] --> B["Langkah 1: Baca Database Web Aktif"]
    B --> C["Langkah 2: Proteksi Lokasi Non-Display"]
    C -->|Abaikan barcode di Brankas / Posting / Rusak| D["Langkah 3: Sinkronisasi Display"]
    D -->|Ada di Desktop, Belum di Web Display| E["Daftarkan ke Display (location: barang-display)"]
    D -->|Ada di Web Display, TIDAK ADA di Desktop| F["Ubah ke Terjual (location: laku)"]
    D -->|Ada di Keduanya| G["Pertahankan di Display (Tetap)"]
    E & F & G --> H["Langkah 4: Auto-Heal Counter (stocks/barang-display)"]
    H --> I["Bersihkan Cache Browser & Selesai (100% Sinkron)"]
```

---

### Langkah 1: Pembacaan Barcode Aktif di Web
- Sistem membaca dokumen di koleksi `floors/{floorId}/barcodes` untuk kategori yang dipilih (atau seluruh kategori jika rekonsiliasi total).
- Mengelompokkan barcode web menjadi 2 kelompok besar:
  1. **`webDisplayBarcodes`**: Barcode yang saat ini berada di lokasi `barang-display` (`location == 'barang-display'` atau `in_display == true`).
  2. **`webNonDisplayBarcodes`**: Barcode yang berada di lokasi fisik lain (`brankas`, `posting`, `barang-rusak`, `batu-lepas`, `manual`, `admin`, `DP`, dll.).

---

### Langkah 2: Proteksi Lokasi Non-Display (Zero Risk of False Mutation)
- **Aturan Ketat:** Barcode yang sedang berada di **Brankas**, **Posting**, atau lokasi simpan lainnya **TIDAK AKAN DISENTUH** dan tidak akan dipaksa masuk ke Display tanpa mutasi resmi.
- Jika ada barcode di daftar POS Desktop yang ternyata tercatat di `brankas` atau `posting`, sistem otomatis:
  - Melewatinya (*skip*) dari pemindahan display, ATAU
  - Memberikan ringkasan peringatan di panel preview: *"X barcode sedang berada di Brankas/Posting, tidak dipindahkan."*

---

### Langkah 3: Sinkronisasi Display (Add & Retire)

Sistem membandingkan set barcode `desktopList` dengan `webDisplayBarcodes`:

| Kondisi | Status | Tindakan Database |
| :--- | :--- | :--- |
| **Ada di Desktop List, tapi Belum Ada di Display Web** | **Barang Baru / Display Masuk** | Didaftarkan / dimutasikan ke `location: "barang-display"`, `in_display: true`, `in_mutasi: false`. Kategori & jenis warna/hala di-parse otomatis dari format kode. |
| **Ada di Display Web, tapi TIDAK ADA di Desktop List** | **Barang Sudah Terjual (Laku)** | Diubah statusnya menjadi `location: "laku"`, `in_display: false`, `in_mutasi: true`. Keterangan: *"Rekonsiliasi POS Desktop: Otomatis Terjual"*. |
| **Ada di Desktop List DAN Ada di Display Web** | **Cocok / Tetap** | Tidak dilakukan perubahan lokasi (tetap di Display). |

---

### Langkah 4: Auto-Heal Counter (`stocks/barang-display`)

Setelah status barcode diperbarui:
1. Sistem menghitung ulang jumlah riil barcode per kategori (`KALUNG`, `CINCIN`, `GELANG`, dll.) dan per sub-tipe (warna: `HIJAU`, `BIRU`, dsb. / hala: `KA`, `LA`, dsb.).
2. Menimpa dokumen counter `floors/{floorId}/stocks/barang-display` dengan jumlah riil tersebut.
3. Mencatat riwayat mutasi penyesuaian di `history` stok dengan keterangan:  
   *"Rekonsiliasi Stok Display POS Desktop (Total Riil: N pcs)"*.
4. Menghapus seluruh cache browser (`sessionStorage` berawalan `melati-bc-*`), sehingga saat modal rincian dibuka kembali, angka 100% cocok dengan tabel Manajemen Stok.

---

## 3. Desain Tampilan UI & Interaksi Pengguna

### A. Titik Akses (Tombol Pemicu):
1. **Di Header Modal Rincian Barcode Display ([`BarcodeRincianModal.vue`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/components/inventory/BarcodeRincianModal.vue)):**
   - Ditambahkan tombol: `[ 🔄 Rekonsiliasi Display Desktop ]` khusus saat membuka lokasi Display.
2. **Di Tabel Manajemen Stok ([`ManajemenStokView.vue`](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/inventory/ManajemenStokView.vue)):**
   - Tombol opsi di dropdown / baris `barang-display`.

### B. Modal Rekonsiliasi (2 Tahap - Aman):
1. **Tahap 1: Input & Preview:**
   - Area Textarea: Pengguna cukup *copy-paste* 1 kolom barcode dari file Excel POS Desktop (dipisahkan baris baru / koma).
   - Opsi Kategori: Pilihan kategori yang direkonsiliasi (misal: "Hanya KALUNG" atau "Semua Kategori").
   - Tombol **"Analisis & Preview"**:
     Sistem menampilkan kartu kalkulasi sebelum eksekusi:
     - 📥 **Baru Masuk Display**: *X barcode*
     - 🛒 **Dipindah ke Laku (Terjual)**: *Y barcode*
     - 🛡️ **Dilewati (Ada di Brankas/Posting)**: *Z barcode*
     - 保持 **Tetap di Display**: *N barcode*
2. **Tahap 2: Eksekusi:**
   - Tombol konfirmasi merah: **"Eksekusi Rekonsiliasi Sekarang"**.
   - Dilengkapi *progress bar* untuk eksekusi batch Firestore.

---

## 4. Rincian File yang Akan Dimodifikasi / Dibuat

| No | File | Peran / Modifikasi |
| :--- | :--- | :--- |
| 1 | `src/services/reconcile-display-service.js` *(Baru)* | Berisi logika pemrosesan batch Firestore: pemindaian set barcode, chunk write batch (maks 300 doc per batch), proteksi non-display, update counter `stocks/barang-display`, dan invalidasi cache. |
| 2 | `src/components/inventory/ReconcileDisplayModal.vue` *(Baru)* | Komponen modal UI untuk input teks 1 kolom barcode, tampilan kartu preview selisih, dan tombol eksekusi dengan konfirmasi Swal. |
| 3 | `src/components/inventory/BarcodeRincianModal.vue` | Menambahkan tombol pemanggil modal rekonsiliasi di toolbar atas saat lokasi adalah Display. |
| 4 | `src/views/inventory/ManajemenStokView.vue` | Integrasi komponen modal rekonsiliasi dan reload data otomatis setelah rekonsiliasi berhasil. |

---

## 5. Keamanan & Batasan Teknis (Guardrails)

1. **Firestore Batch Limit:**
   - Firestore membatasi maksimal 500 operasi write per commit. Service akan memecah eksekusi ke dalam chunk berukuran **200–250 dokumen per batch commit**.
2. **Hak Akses:**
   - Fitur rekonsiliasi dibatasi hanya untuk user berhak akses **Supervisor** atau **Admin**.
3. **Audit Trail (Log Riwayat):**
   - Setiap barcode yang dipindahkan ke status `laku` atau didaftarkan ke `barang-display` akan dicatatkan ke koleksi log (`desktopSyncLogs` / `barcodeMutationLogs`) dengan label petugas dan timestamp yang jelas.
4. **Perlindungan Stok Non-Display:**
   - Filter `where("location", "not-in", ["barang-display"])` dijalankan untuk menjamin stok brankas, posting, dan barang rusak tidak berkurang atau berubah secara tidak sengaja.

