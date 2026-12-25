# Fix-Plan 008: Perbaikan Riwayat Headcount & Export Excel Bulanan

**Tanggal**: 16 Desember 2026  
**Status**: Selesai diimplementasikan (terverifikasi unit test & build produksi)  
**Cakupan**: Halaman Manajemen Absensi (tab Lembur Headcount), service absensi, helper murni riwayat headcount, dan unit test

---

## 1. Latar Belakang & Analisis Masalah

Saat membuka tab **Lembur Headcount** dan memilih rentang tanggal pada bagian **Riwayat Headcount**, tabel selalu tampil kosong meskipun data penambahan sudah tersimpan.

Akar penyebab yang ditemukan:
1. **Arah composite index Firestore tidak cocok**: Query rentang riwayat meminta urutan tanggal menurun dan waktu input menurun, sedangkan index gabungan yang ada hanya mendukung tanggal menaik dan waktu input menurun. Firestore tidak bisa membalik arah index tersebut sehingga query ditolak.
2. **Error query tersamarkan sebagai tabel kosong**: Listener realtime tidak memiliki penanganan error maupun status loading, sehingga kegagalan query hanya tampak sebagai pesan belum ada data.
3. **Dokumen lama tanpa waktu input tersaring**: Pengurutan waktu input di sisi server membuat dokumen lama atau hasil migrasi yang belum punya waktu input otomatis tidak ikut terbaca.
4. **Default rentang tanggal hanya hari ini**: Tanggal mulai dan akhir keduanya diisi hari ini, sehingga data penambahan dari hari-hari sebelumnya dalam bulan berjalan tidak langsung tampil.
5. **Listener tak terpakai**: Halaman Manajemen Absensi masih membuka langganan realtime lembur harian yang datanya tidak pernah ditampilkan di antarmuka, sehingga membuang kuota pembacaan Firestore.

Kebutuhan tambahan yang dikonfirmasi pengguna:
- Tombol **Tampilkan** dengan mode paling optimal sesuai pedoman efisiensi multi-PC.
- Default rentang tanggal dari awal bulan berjalan sampai hari ini.
- Fitur **Export Excel** riwayat headcount per bulan dengan tambahan kolom **Waktu Input** pada file Excel (tampilan kolom tabel di halaman tetap ringkas).
- Pembersihan listener tak terpakai di halaman Manajemen Absensi.

---

## 2. Arsitektur & Solusi Teknis

### Pilihan Mode Tombol "Tampilkan" (Sesuai Pedoman Efisiensi Multi-PC)
Menggunakan **pembacaan sekali jalan** saat tombol **Tampilkan** diklik, bukan listener realtime terus-menerus:
- **Tanpa listener persisten**: Tidak ada langganan terbuka di hingga 15 PC bersamaan yang terus menerima ulang data setiap kali ada perubahan.
- **Tidak query berulang saat mengetik tanggal atau pindah tab**: Pembacaan hanya dijalankan sekali saat halaman pertama dibuka dan saat tombol **Tampilkan** diklik. Pergantian tab tidak memicu baca ulang karena komponen tetap terpasang.
- **Validasi rentang tanggal**: Jika salah satu tanggal kosong, tampilkan peringatan tanpa mengirim query. Jika tanggal mulai lebih besar dari tanggal akhir, tukar otomatis sebelum membaca data (mempertahankan perilaku sebelumnya).
- **Pembaruan lokal setelah simpan atau hapus**: Simpan data yang baru berhasil ditambahkan ke tabel lokal hanya jika tanggalnya masuk ke **rentang yang sedang ditampilkan (hasil klik Tampilkan terakhir)**, bukan nilai input yang belum disubmit. Saat menghapus, cukup buang baris terkait dari tabel lokal tanpa membaca ulang Firestore.
- **Batas aman pembacaan**: Query rentang tanggal dibatasi maksimum 1.000 dokumen terbaru agar pilihan rentang yang terlalu lebar tidak menguras kuota baca.

### Perbaikan Query, Helper Murni, & Pengujian
- Menghapus pengurutan waktu input dari query Firestore sehingga hanya memakai filter rentang tanggal dan urutan tanggal menurun. Pendekatan ini memakai index tunggal bawaan Firestore, tidak memerlukan deploy index baru, dan tetap menampilkan dokumen lama tanpa waktu input.
- Memisahkan helper murni (perhitungan batas tanggal awal–akhir bulan dan pengurutan tanggal menurun lalu waktu input menurun, dengan dokumen tanpa waktu input di akhir tanggal yang sama) ke utilitas tanpa ketergantungan Firebase agar bisa dipakai bersama oleh service, halaman, dan dijalankan langsung oleh runner unit test proyek.
- Menambahkan error callback opsional pada fungsi subscribe rentang yang tetap diekspor agar tidak ada lagi kegagalan diam-diam.
- Menambahkan indikator loading dan pesan error pada antarmuka jika pengambilan data gagal.

### Export Excel Bulanan
- Menyediakan pemilih bulan bawaan browser (default bulan berjalan) dan tombol **Export Excel** pada bagian Riwayat Headcount.
- Mengubah pilihan bulan tidak memicu pembacaan data; query hanya dijalankan saat tombol **Export Excel** diklik (tombol dinonaktifkan selama proses export untuk mencegah klik ganda).
- Pembacaan untuk export bersifat independen dari rentang tabel yang sedang tampil dan tidak menimpa isi tabel.
- Menghitung rentang dari tanggal 1 sampai hari terakhir bulan aktual (aman untuk bulan 28, 29, 30, dan 31 hari).
- Jika bulan kosong/tidak valid atau tidak ada data pada bulan tersebut, tampilkan peringatan dan batalkan pembuatan file. Jika jumlah data menyentuh batas 1.000 baris, tampilkan peringatan agar pengguna mengetahui kemungkinan data terpotong.
- Menggunakan library Excel yang sudah terpasang melalui lazy import (tanpa dependency baru dan tanpa menambah ukuran bundle awal).
- Nama file: `riwayat-headcount-YYYY-MM.xlsx`. Format tanggal dan waktu mengikuti format Indonesia yang dipakai pada tabel. Kolom isi: `No`, `Tanggal`, `Nama Staf`, `Alasan`, `Dibuat Oleh`, dan `Waktu Input` (didahului baris judul laporan, nama toko, dan periode).

### Estimasi Dampak Biaya & Sumber Daya (Skala hingga ~15 PC)

| Layanan                    | Sebelum                                            | Sesudah                                              |
| -------------------------- | -------------------------------------------------- | ---------------------------------------------------- |
| Firestore Reads            | 2 listener aktif + re-subscribe tiap ganti tanggal | 0 listener; 1 baca saat buka, Tampilkan, atau Export |
| Firestore Writes / Deletes | 1 write simpan, 1 delete hapus                     | Tetap (0 tambahan; update tabel secara lokal)        |
| Firestore Indexes          | Query gagal (arah index tidak cocok)               | Cukup index tunggal bawaan (tanpa deploy index)      |
| Cloud Functions            | Tidak ada                                          | Tidak ada perubahan / deploy                         |
| Firebase Storage           | Tidak ada                                          | Tidak ada                                            |
| Hosting / Bandwidth        | Normal                                             | Library Excel di-load lazy hanya saat Export         |

---

## 3. Daftar File yang Dimodifikasi

| File                                         | Peran Perubahan                                                              |
| -------------------------------------------- | ---------------------------------------------------------------------------- |
| `src/utils/headcount-history.js`             | Helper murni rentang bulan & sorting riwayat (tanpa Firebase)                |
| `src/services/absensi-service.js`            | Perbaiki query rentang, tambah ambil sekali jalan berbatas, & error callback |
| `src/views/absensi/ManajemenAbsensiView.vue` | Hapus listener usang, default awal bulan, tombol Tampilkan, & Export Excel   |
| `tests/manual-overtime.test.js`              | Unit test sorting (termasuk tanpa waktu input) & rentang bulan (kabisat)     |

---

## 4. Tahapan Pengerjaan

1. Membuat helper murni di `src/utils/headcount-history.js` untuk perhitungan rentang tanggal bulan dan pengurutan riwayat headcount.
2. Memperbarui `src/services/absensi-service.js`: memperbaiki query rentang tanpa pengurutan waktu input di server, memakai helper sorting bersama, menambahkan fungsi ambil sekali jalan dengan batas 1.000 dokumen, dan menambahkan error callback opsional pada fungsi subscribe.
3. Memperbarui `src/views/absensi/ManajemenAbsensiView.vue`: menghapus listener harian tak terpakai, mengatur default rentang ke awal bulan berjalan sampai hari ini, menyimpan penanda rentang yang sedang ditampilkan, mengganti auto-subscribe dengan tombol **Tampilkan** beserta loading/error/validasi tanggal, memperbarui tabel lokal saat simpan/hapus, dan menambahkan kontrol bulan serta tombol **Export Excel** dengan kolom **Waktu Input**.
4. Menambahkan dan menjalankan pengujian di `tests/manual-overtime.test.js` memakai runner test proyek untuk memastikan sorting (termasuk dokumen tanpa waktu input) dan batas tanggal bulan (termasuk tahun kabisat) benar.
5. Menjalankan build produksi untuk memastikan tidak ada error kompilasi atau import yang rusak.

---

## 5. Mitigasi Risiko & Batasan

- **Bagian yang dipertahankan**: Fungsi subscribe lembur harian di service tetap dipertahankan karena masih dipakai halaman Kehadiran. Fungsi simpan tetap mengembalikan ID dokumen baru seperti semula. Index komposit yang sudah ada di konfigurasi Firestore tidak diubah. Tab **Kode Verifikasi** di luar cakupan.
- **Data dari PC lain**: Karena memakai pembacaan sekali jalan, penambahan atau penghapusan dari PC lain tidak muncul otomatis sampai pengguna menekan tombol **Tampilkan** kembali.
- **Batas 1.000 dokumen**: Cukup untuk pemakaian bulanan normal; jika jumlah data menyentuh batas, aplikasi menampilkan peringatan agar pengguna mempersempit rentang tanggal.
- **Sumber data & pergantian lantai**: Pembacaan mengikuti lantai aktif sesi login dan tidak memantau pergantian lantai secara langsung di halaman terbuka (konsisten dengan halaman absensi lain). Jika masih ada data lama yang hanya berada di koleksi root sebelum migrasi lantai, data tersebut tidak ikut terbaca.
- **Kolom Dibuat Oleh & Waktu Input**: Kolom Dibuat Oleh saat ini menampilkan nilai ID pengguna (UID) tersimpan apa adanya kecuali nantinya diminta pemetaan nama. Untuk baris baru yang langsung disisipkan secara lokal setelah simpan, Waktu Input memakai jam perangkat sampai pengguna menekan **Tampilkan** ulang. Dokumen lama tanpa Waktu Input tetap tampil dengan tanda `-`.
