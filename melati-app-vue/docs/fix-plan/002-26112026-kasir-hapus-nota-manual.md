# Fix Plan 002: Input Nama Kasir (CRUD Dinamis) saat Hapus Nota Manual & Kolom Kasir di Laporan Nota Manual

**Tanggal**: 26 November 2026  
**Status**: Selesai (Terimplementasi & Build Sukses)

---

## 1. Latar Belakang & Analisis Masalah

Pada alur penghapusan transaksi saat ini:
1. Di [DataPenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/DataPenjualanView.vue), saat menghapus nota manual (`isDeleteTargetManual === true`), modal konfirmasi hanya meminta **Alasan Hapus Nota** (`deleteReason`) dan **Password Supervisor** (`supervisorPass`).
2. Di [accessories.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/stores/accessories.js#L219-L233) (`removeTransaction`), field `deletedBy` otomatis diisi dari `authStore.currentUser?.email || authStore.currentUser?.displayName || "Supervisor"` (akun login perangkat, bukan nama kasir fisik yang bertugas menghapus nota).
3. Di [stock-service.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/services/stock-service.js#L335-L350) (`deleteSale`), arsip ke koleksi `floors/{floorId}/penjualanManualHapus` belum menyimpan field nama kasir penghapus nota secara eksplisit.
4. Di [LaporanNotaManualView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/LaporanNotaManualView.vue#L105-L163), tabel hanya menampilkan kolom `No | Tanggal | Jam | Sales | Kode | Nama Barang | Berat | Kadar | Harga | Keterangan Hapus`, tanpa kolom untuk menampilkan nama kasir yang menghapus nota.

---

## 2. Arsitektur & Solusi Teknis

Mengikuti prinsip perubahan minimal yang lengkap (*ponytail*) dan efisiensi multi-PC (hingga 15 PC bersamaan):

1. **Penyimpanan Daftar Kasir Dinamis (Floor-Scoped Single Document)**:
   - Disimpan di 1 dokumen Firestore per lantai: `floors/{floorId}/settings/kasirHapusNota` menggunakan helper `floorDoc(db, "settings", "kasirHapusNota", floorId)`.
   - Struktur dokumen: `{ list: ["TYAS", "DEWI", "PIPIT", "WIDI", "HAPPY", "AYU J", "ALIM"], updatedAt: serverTimestamp() }`.
   - **Efisiensi Read/Write & Multi-PC**:
     - Hanya 1 document read saat modal hapus nota manual dibuka (atau pakai state lokal yang di-refresh saat modal dibuka), jauh lebih hemat dibanding 1 koleksi berisi banyak dokumen.
     - Jika dokumen belum ada di Firestore, frontend menggunakan default list `["TYAS", "DEWI", "PIPIT", "WIDI", "HAPPY", "AYU J", "ALIM"]` secara in-memory **tanpa auto-write** saat read (mencegah race condition antar PC). Write ke Firestore hanya terjadi saat pengguna menambah, mengubah, atau menghapus nama kasir melalui fitur CRUD.
     - Nama kasir dinormalisasi ke huruf kapital (`UPPERCASE`), di-trim, dan divalidasi agar tidak kosong atau duplikat.

2. **Form Input & CRUD Nama Kasir di `DataPenjualanView.vue`**:
   - Pada modal `Hapus Transaksi` (khusus ketika `isDeleteTargetManual` bernilai `true`):
     - Menambahkan dropdown `<select>` **Nama Kasir** (wajib dipilih sebelum tombol `Hapus` dapat mengeksekusi penghapusan).
     - Menambahkan tombol **Kelola** di samping dropdown **khusus untuk role `supervisor`** (`isSupervisor = authStore.userRole?.toLowerCase() === "supervisor"`). Role selain `supervisor` (`admin`, `staff`, `hrd`, `admin_custom`) hanya melihat dropdown pilihan nama kasir.
     - Tombol **Kelola** (khusus `supervisor`) membuka panel/mode CRUD daftar kasir (Tambah nama baru, Edit/rename nama yang ada, dan Hapus nama dari daftar) secara langsung di modal, dilengkapi guard `if (!isSupervisor.value) return;` pada handler CRUD.

3. **Alur Penyimpanan ke Arsip `penjualanManualHapus`**:
   - Menambahkan parameter opsional `kasirHapus = ""` pada `removeTransaction(saleId, saleData, alasanHapus = "", kasirHapus = "")` di `src/stores/accessories.js` dan `deleteSale(saleId, saleData, floorId = "", alasanHapus = "", deletedBy = "", kasirHapus = "")` di `src/services/stock-service.js`.
   - Menyimpan field `kasirHapus` pada dokumen `penjualanManualHapus` dengan tetap mempertahankan `deletedBy` (audit akun login) untuk kompatibilitas data lama.

4. **Kolom Kasir di `LaporanNotaManualView.vue`**:
   - Menambahkan kolom **Kasir Hapus** (antara `Harga` dan `Keterangan Hapus`, atau setelah `Keterangan Hapus`) untuk menampilkan `row.trx.kasirHapus || "—"`.
   - Menambahkan `trx.kasirHapus` ke target pencarian (`searchText` di `flattenedRows`) agar laporan bisa dicari berdasarkan nama kasir penghapus.

---

## 3. Daftar File yang Dimodifikasi

| File | Peran Perubahan |
|---|---|
| `src/services/stock-service.js` | Tambah helper `fetchKasirHapusList`, `saveKasirHapusList`, serta parameter `kasirHapus` di `deleteSale` untuk disimpan ke `penjualanManualHapus`. |
| `src/stores/accessories.js` | Teruskan parameter `kasirHapus` pada `removeTransaction` ke `deleteSale`. |
| `src/views/aksesoris/DataPenjualanView.vue` | Tambah input pilih **Nama Kasir** (wajib untuk nota manual), validasi di `executeDelete`, dan panel/modal CRUD dinamis daftar nama kasir. |
| `src/views/aksesoris/LaporanNotaManualView.vue` | Tambah kolom **Kasir Hapus** pada tabel dan sertakan `trx.kasirHapus` pada filter pencarian. |

---

## 4. Tahapan Pengerjaan

1. Tambahkan fungsi `fetchKasirHapusList` & `saveKasirHapusList` serta update `deleteSale` di `src/services/stock-service.js`.
2. Update `removeTransaction` di `src/stores/accessories.js` untuk meneruskan `kasirHapus`.
3. Update `src/views/aksesoris/DataPenjualanView.vue`: state `deleteKasir`, loading daftar kasir saat modal hapus manual dibuka, validasi wajib pilih kasir di `executeDelete`, dan UI CRUD tambah/edit/hapus nama kasir.
4. Update `src/views/aksesoris/LaporanNotaManualView.vue`: tambah header & cell kolom kasir penghapus nota serta update logika filter pencarian.
5. Jalankan `npm run build` dan verifikasi alur tidak memengaruhi penghapusan transaksi non-manual maupun data historis lama.

---

## 5. Mitigasi Risiko & Batasan

- **Data Historis Lama**: Dokumen lama di `penjualanManualHapus` yang dihapus sebelum fitur ini belum memiliki field `kasirHapus`, sehingga akan tampil sebagai `"—"` (tidak merusak tampilan maupun pencarian).
- **Transaksi Non-Manual**: Transaksi jenis `aksesoris`, `kotak`, atau `silver` tidak menampilkan input alasan maupun nama kasir saat dihapus — perilaku eksisting tetap terjaga 100%.
- **Konflik Penulisan Multi-PC pada CRUD Kasir**: Perubahan daftar kasir jarang dilakukan dan disimpan sebagai array pada 1 dokumen per lantai (`floors/{floorId}/settings/kasirHapusNota`). Tidak ada auto-write saat read sehingga aman untuk 15 PC.
- **Kontrol Akses CRUD Kasir**: Tombol **Kelola** dan aksi CRUD daftar kasir (tambah/ubah/hapus nama) hanya ditampilkan dan diizinkan untuk akun dengan role `supervisor` (`authStore.userRole?.toLowerCase() === "supervisor"`). Aksi hapus nota sendiri tetap diproteksi oleh verifikasi password supervisor.
