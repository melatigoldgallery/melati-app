# Fix Plan 007: Perbaikan Bug & Optimasi Biaya Inventory (Paket 1 & Paket 2)

**Tanggal**: 16 Desember 2026  
**Status**: Menunggu Konfirmasi Pengguna  
**Cakupan**: Perbaikan bug, celah keamanan tampilan, optimasi biaya Firebase (Paket 1), serta index Firestore, export bulanan, dan akurasi counter stok (Paket 2). Di luar cakupan: Paket 3 (perketat aturan akses Firestore & password pengaturan Buyback).

---

## 1. Latar Belakang & Masalah Utama

### Paket 1 — Perbaikan Aplikasi & Penghematan Baca Data
- **Celah keamanan tampilan (XSS)**: kata kunci pencarian di modal Rincian Barcode serta nama sales/barcode di popup penyelesaian Laporan Selisih ditampilkan langsung sebagai HTML tanpa pengaman.
- **Klip Barcode kurang efisien & rawan bentrok**:
  - Membuka klip memicu pengecekan ganda dari dua mekanisme berbeda dan bisa menimpa status klip lain saat berpindah klip dengan cepat.
  - Pengecekan ke server selalu ikut membaca arsip lama meski hanya memeriksa barang aktif.
  - Jika server gagal merespons, aplikasi melakukan pembacaan database satu per satu secara berurutan (lambat & boros).
  - Saat menambah barcode ke klip, kegagalan cek status diabaikan sehingga semua barcode dianggap barang baru.
  - Saat memindahkan klip berisi lebih dari 200 barcode, pemeriksaan tidak dipecah per kelompok.
  - Tombol manual **Sinkronkan Jenis** sudah tumpang tindih dengan fitur sinkronisasi otomatis saat klip dibuka.
- **Perpindahan lantai tidak me-reset data**: di tab Stok Opname, Lacak Barang, dan halaman Mutasi Kode, berpindah lantai (L1 ↔ L2) tidak memutus koneksi/data lantai sebelumnya. Di Mutasi Kode, percobaan ulang saat koneksi gagal juga tidak berhenti dan ikut memicu sinkronisasi ulang.
- **Cache basi & teks tidak sesuai**: riwayat log mutasi di modal Riwayat masih menyimpan data kategori sebelumnya; pesan pemulihan arsip selalu menyebut *Display*; popup tandai terjual di Laporan Selisih selalu menyebut *dari Display*.
- **Pembacaan Firebase berlebih**:
  - Tab Lacak Barang menarik hingga 500 log secara realtime setiap dibuka, dan pencarian barcode tidak diberi batas jumlah.
  - Tab Lacak Barang dan Laporan Selisih masing-masing membuka langganan pengaturan stok ganda padahal sudah diterima dari halaman induk.
  - Pindah ke tab riwayat sinkronisasi di Laporan Selisih selalu mengunduh ulang data meski tanggal tidak berubah.
  - Jika fungsi server gagal mengambil kategori barcode, aplikasi membaca dokumen satu per satu secara paralel.

### Paket 2 — Index, Export Bulanan & Akurasi Stok
- **Index Firestore kurang**: pencarian log mutasi per kategori di modal Riwayat selalu gagal diam-diam karena index gabungan belum tersedia.
- **Export Excel bulanan terpotong**: data export Evaluasi Sales hanya diambil dari 100 laporan selisih terbaru sehingga bulan padat atau bulan sebelumnya tidak lengkap.
- **Selisih counter stok saat transaksi/mutasi**:
  - Saat barang tanpa klasifikasi warna/jenis keluar (termasuk sinkronisasi penjualan desktop), sistem menebak sub-tipe baru sehingga rincian stok tidak seimbang.
  - Pengurangan jumlah total dan rincian warna/jenis dihitung terpisah (keduanya bisa mentok di 0 secara tidak selaras), dan kategori *Lainnya* tidak ikut dikurangi.
  - Penyelesaian selisih satuan belum menormalisasi alias lokasi (mis. *display* vs *barang-display*).
  - Mutasi kode manual tetap mengurangi stok manual meski barang tidak berkode (`-`).
  - Pemulihan barcode dari arsip di modal Rincian Barcode belum ikut menambah counter stok lokasi tersebut.

---

## 2. Arsitektur & Solusi Teknis

### Paket 1 — Perbaikan Aplikasi
1. **Amankan tampilan HTML & perbaiki teks**: bersihkan teks pengguna sebelum ditampilkan di modal Rincian Barcode dan popup Laporan Selisih; tampilkan nama lokasi tujuan/asal yang sebenarnya (bukan selalu *Display*).
2. **Reset saat ganti lantai & batasi retry**: tambahkan pembersihan/muat ulang data ketika lantai aktif berubah di Stok Opname, Lacak Barang, dan Mutasi Kode; batasi percobaan ulang Mutasi Kode maksimal 3 kali, hentikan timer saat halaman ditutup, dan jangan menjalankan sinkronisasi barcode manual di dalam retry.
3. **Reset cache riwayat**: kosongkan cache log mutasi di modal Riwayat setiap kali kategori atau lantai berubah.
4. **Optimasi Klip Barcode (auto-sync & auto-cleanup tetap otomatis)**:
   - Satukan pemicu pengecekan menjadi satu jalur dan tambahkan penanda sesi agar hasil klip lama tidak menimpa klip yang sedang aktif.
   - Tampilkan status awal instan dari cache/indeks lokal (0 baca server), tetapi jalankan sinkronisasi & pembersihan otomatis **hanya** berdasarkan hasil terverifikasi server (tanpa membaca arsip lama).
   - Samakan pengecekan kategori + huruf besar/kecil sub-tipe, pecah transaksi per 200 barcode, cegah kirim ulang untuk barcode yang sudah disinkronkan dalam sesi yang sama, dan jangan menandai selesai jika gagal agar otomatis dicoba ulang saat klip dibuka kembali.
   - **Hapus tombol manual *Sinkronkan Jenis*** dan fungsinya agar antarmuka lebih ringkas; tampilkan peringatan jika sinkronisasi otomatis gagal.
   - Pembersihan otomatis barcode yang sudah pindah lokasi memakai penghapusan item spesifik secara atomik (bukan menimpa seluruh daftar klip) supaya barcode baru yang ditambahkan PC lain tidak ikut hilang.
   - Hapus fallback baca database satu per satu saat server gagal, dan tampilkan error bila cek status gagal saat menambah barcode ke klip.
5. **Hemat baca data di tab lain**:
   - Lacak Barang: turunkan batas realtime dari 500 ke 100 log, dan batasi setiap query pencarian maksimal 50 hasil.
   - Hapus langganan pengaturan stok ganda di Lacak Barang dan Laporan Selisih (gunakan data kiriman halaman induk).
   - Simpan data tab riwayat sinkronisasi berdasarkan lantai + tanggal agar bolak-balik tab tidak mengunduh ulang.
   - Hapus fallback baca kategori satu per satu di Laporan Selisih.

### Paket 2 — Index, Export & Akurasi Stok
1. **Tambah index gabungan** untuk log mutasi per kategori dan urutan waktu agar fitur riwayat bekerja normal.
2. **Export bulanan berbasis rentang tanggal**: ambil data selisih langsung sesuai bulan yang dipilih **hanya saat tombol Export Excel diklik** (memakai index bawaan tanggal, tanpa index tambahan).
3. **Seragamkan perhitungan counter stok**:
   - Normalisasi sub-tipe ke huruf besar saat data ditulis (Firestore tidak mendukung pencarian abaikan huruf besar/kecil).
   - Jangan menebak sub-tipe baru untuk barang yang sudah terdaftar ketika sub-tipe aslinya kosong.
   - Saat mengurangi stok bertipe, kurangi sub-tipe aslinya; jika kosong/0 dan ada saldo di *Lainnya*, kurangi *Lainnya*.
   - Normalisasi alias lokasi saat menyelesaikan selisih satuan.
   - Lewati barang berkode `-` saat mengurangi stok manual pada Mutasi Kode.
   - Ikut naikkan counter stok lokasi saat memulihkan barcode dari arsip di modal Rincian Barcode.

### Estimasi Efisiensi Sumber Daya (Skala hingga ~15 PC Bersamaan)
- **Firestore Reads**: turun drastis di Lacak Barang (500 → 100 log menghemat ~6.000 reads sekali buka di 15 PC), pencarian kini dibatasi 50 hasil, 2 langganan pengaturan ganda per PC dihapus, Klip Barcode tidak membaca arsip lama, dan tab riwayat sinkronisasi tidak mengunduh ulang tanpa ganti tanggal.
- **Firestore Writes/Deletes**: sinkronisasi otomatis klip dicegah menulis ulang data yang sama, pembersihan klip aman terhadap penulisan paralel antar PC, dan pembaruan counter saat pemulihan arsip berjalan dalam satu transaksi batch.
- **Cloud Functions**: panggilan cek status berkurang karena pemicu ganda dihapus dan arsip dilewati.
- **Firebase Storage**: mencegah unduhan ulang file arsip katalog saat bolak-balik tab riwayat sinkronisasi.
- **Hosting / Bandwidth**: tanpa tambahan library atau aset baru.

---

## 3. Daftar File yang Dimodifikasi

| File | Ringkasan Perubahan |
| --- | --- |
| `firestore.indexes.json` | Tambah index gabungan log mutasi per kategori dan waktu. |
| `src/components/inventory/BarcodeRincianModal.vue` | Amankan HTML pencarian, perbaiki teks lokasi pemulihan, dan tambah counter stok saat pulihkan arsip. |
| `src/components/inventory/HistoryModal.vue` | Reset cache log mutasi saat ganti kategori atau lantai. |
| `src/views/inventory/ManajemenStokView.vue` | Teruskan daftar kategori aktif ke tab Lacak Barang. |
| `src/components/inventory/barcode-tracking/MutationLog.vue` | Reset saat ganti lantai, hapus langganan pengaturan ganda, batasi 100 log utama & 50 hasil pencarian. |
| `src/components/inventory/barcode-tracking/StockOpname.vue` | Reset sesi dan putus listener saat ganti lantai. |
| `src/components/inventory/barcode-tracking/DiscrepancyDashboard.vue` | Amankan HTML popup, perbaiki teks lokasi asal, hapus langganan pengaturan ganda, cache tab riwayat sinkronisasi, hapus fallback baca satu per satu, dan ambil data sesuai bulan saat Export Excel. |
| `src/services/clip-service.js` | Tambah opsi hapus item klip secara atomik. |
| `src/components/inventory/barcode-tracking/ClipManager.vue` | Optimasi auto-sync & auto-cleanup, hapus tombol *Sinkronkan Jenis*, cegah pemicu ganda/race, lewati arsip, pecah per 200 barcode, dan rapikan penanganan error. |
| `src/views/inventory/MutasiKodeView.vue` | Reset saat ganti lantai, bersihkan timer saat keluar, batasi retry maks. 3 kali tanpa sinkronisasi ulang. |
| `src/utils/catalog-search.js` | Helper bersama pengurangan rincian stok dengan normalisasi huruf besar dan fallback *Lainnya*. |
| `src/services/inventory-service.js` | Normalisasi lokasi di resolusi selisih satuan, tambah fungsi ambil selisih per bulan, dan seragamkan huruf besar sub-tipe pada sinkronisasi counter. |
| `src/services/mutasi-service.js` | Lewati item berkode `-` dari pengurangan stok manual. |
| `functions/helpers/barcode-helpers.js` | Hapus tebakan sub-tipe pada barang lama, seragamkan huruf besar, dan fallback pengurangan *Lainnya*. |
| `functions/services/barcodes.js` | Gunakan aturan pengurangan rincian & normalisasi huruf besar yang sama saat pembatalan mutasi. |
| `tests/barcode-mutation.test.js` & `tests/catalog-search.test.js` | Tambah pengujian untuk sub-tipe kosong/huruf kecil, fallback *Lainnya*, dan normalisasi lokasi. |

---

## 4. Tahapan Pengerjaan

1. **Paket 2 — Index, backend & logika stok**: perbarui konfigurasi index, fungsi bersama pengurangan stok, layanan inventori/mutasi, fungsi server barcode, dan unit test.
2. **Paket 1 — Frontend**: terapkan perbaikan di modal Rincian Barcode, modal Riwayat, halaman Manajemen Stok, Lacak Barang, Stok Opname, Laporan Selisih, Klip Barcode (termasuk hapus tombol *Sinkronkan Jenis*), dan Mutasi Kode.
3. **Verifikasi lokal**: jalankan unit test, cek sintaks backend, dan build produksi.
4. **Urutan deploy**:
   - Deploy index Firestore terlebih dahulu dan tunggu status aktif (*Enabled*).
   - Deploy Cloud Functions **secara selektif** (hanya 6 fungsi yang terdampak perubahan helper/mutasi barcode, termasuk sinkronisasi penjualan/void desktop yang memakai helper yang sama; fungsi lain seperti cek status barcode, TTS, login, snapshot, dan maintenance tidak perlu di-deploy ulang):
     `firebase deploy --only functions:executeBarcodeMutation,functions:deleteSingleBarcode,functions:deleteBarcodesBatch,functions:revertMutationLog,functions:syncDesktopSales,functions:syncDesktopVoid`
   - Deploy Web Hosting, lalu segarkan browser/aplikasi di semua PC toko.

---

## 5. Mitigasi Risiko & Batasan

- **Fitur yang dipertahankan**: tombol *Update* manual Display beserta pengecualiannya dari Fix Plan 006, tab Cari Barang, Laporan Stok Harian, Restok Barang, Buyback, dan aturan akses Firestore (Paket 3 tidak diubah).
- **Konkurensi Klip Barcode otomatis**: bila 2 PC mengklik klip yang sama pada detik yang persis sama, keduanya tetap dapat memanggil pengecekan/sinkronisasi sekali, tetapi penghapusan atomik mencegah hilangnya barcode baru yang baru ditambahkan PC lain.
- **Data lama huruf kecil**: normalisasi sub-tipe berlaku untuk transaksi/mutasi baru; data lama berhuruf kecil yang sudah tercatat di *Lainnya* akan rapi saat tersentuh mutasi atau dinormalisasi terpisah.
- **Pemulihan arsip**: penambahan otomatis `+1` pada counter stok mengasumsikan counter belum mencakup barcode arsip tersebut; jika sempat terhitung, Supervisor tetap dapat menyelaraskan lewat tombol *Sinkronkan Data*.
- **Risiko di luar cakupan**: aturan akses Firestore masih longgar untuk peran non-supervisor, password Buyback masih tertulis di frontend, dan widget *Sales Tidak Scan* masih dibatasi 50 selisih terbaru.
