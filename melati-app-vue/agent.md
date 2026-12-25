# Agent Guidelines & Workflow Rules - Melati App

Dokumen ini berisi pedoman dan aturan kerja wajib bagi Agent AI dalam mengelola, mengembangkan, dan memodifikasi codebase Melati App.

---

## 1. Aturan Wajib Dokumen Rencana Perbaikan (Fix-Plan)

Setiap kali Agent akan melakukan perbaikan kode, penambahan fitur baru, perbaikan bug, atau refaktorisasi arsitektur:
> **Agent WAJIB membuat dokumen markdown rencana perbaikan terlebih dahulu di folder `docs/fix-plan/` setelah konteks jelas dan dikonfirmasi pengguna, sebelum memodifikasi kode program apa pun.**

### Ketentuan Penyusunan Dokumen:
- Jika permintaan pengguna masih kurang jelas atau ambigu, **tanyakan terlebih dahulu** poin yang diperlukan agar konteks jelas sebelum membuat dokumen fix-plan.
- Buat dokumen secara **singkat, jelas, dan komprehensif** (langsung ke inti, tanpa penjelasan bertele-tele).
- Tulis rencana inti agar mudah dibaca pengguna: **jangan** menyertakan tautan `file:///...`, nomor baris (mis. `:L48`), atau rincian baris kode/variabel mentah di dalam narasi fix-plan. Cukup cantumkan nama file secara ringkas pada tabel **Daftar File yang Dimodifikasi**.
- Jika menyertakan tabel Markdown di dokumen fix-plan, rapikan spasi setiap kolom agar lebar kolom seragam dan garis pemisah (`|`) sejajar lurus pada header, baris pemisah, maupun isi tabel sehingga mudah dibaca.
- Buat dokumen fix-plan **setelah** pendekatan/cakupan dikonfirmasi pengguna.

### Ketentuan Format Penamaan File:
- **Folder Lokasi**: `docs/fix-plan/`
- **Format Penamaan**: `(nomor pembuatan)-(today date)-(nama-task).md`
- **Contoh Penamaan**: `001-20112026-multi-pc-inventory-optimization.md`

### Rincian Elemen Nama File:
1. `(nomor pembuatan)`: 3 digit angka urut (`001`, `002`, `003`, dst.) melanjutkan nomor urut file terakhir yang ada di folder `docs/fix-plan/`.
2. `(today date)`: Tanggal pengerjaan dokumen dalam format `DDMMYYYY` (contoh: `20112026` untuk 20 November 2026).
3. `(nama-task)`: Deskripsi singkat pekerjaan dalam format huruf kecil dipisahkan tanda strip (`kebab-case`).

### Struktur Wajib di Dalam Dokumen Fix-Plan:
1. **Latar Belakang & Analisis Masalah**: Akar penyebab masalah atau kebutuhan fitur yang diminta.
2. **Arsitektur & Solusi Teknis**: Pendekatan teknis, pertimbangan skalabilitas (multi-PC hingga ~15 PC bersamaan), serta estimasi efisiensi biaya dan sumber daya (Firestore reads/writes/deletes, Cloud Functions, Storage, Hosting, dll.).
3. **Daftar File yang Dimodifikasi**: Tabel spesifik memuat file yang akan diubah dan perannya.
4. **Tahapan Pengerjaan**: Langkah berurutan (step-by-step).
5. **Mitigasi Risiko & Batasan**: Bagian kode yang dipertahankan dan risiko yang perlu diwaspadai pengguna.

---

## 2. Prinsip Kerja & Guardrails

1. **Klarifikasi & Konfirmasi Pengguna Sebelum Eksekusi (`/ponytail`)**:
   - Jika permintaan kurang jelas, tanyakan hal yang diperlukan terlebih dahulu sebelum menyusun dokumen rencana perbaikan.
   - Jangan pernah membuat/mengubah kode bisnis sebelum rencana perbaikan dianalisis, didokumentasikan di `docs/fix-plan/`, dan dikonfirmasi oleh pengguna.
2. **Tidak Mengubah Logika Bisnis Berjalan**:
   - Alur kasir desktop, sinkronisasi MySQL-Firestore, dan mutasi barang yang sudah operasional tidak boleh diubah sembarangan tanpa persetujuan eksplisit.
3. **Efisiensi Sumber Daya, Biaya Firebase & Multi-PC**:
   - Toko fisik berjalan hingga **15 PC** secara bersamaan. Setiap rencana perbaikan wajib **efektif, efisien, dan optimal** agar biaya bulanan tidak naik signifikan, serta mencantumkan dampaknya pada skala multi-PC di dokumen fix-plan:
   - **Firestore (Reads, Writes, Deletes)**: gunakan `limit`/rentang tanggal, hindari `onSnapshot` tanpa batas atau re-subscribe berulang saat pindah tab, pakai agregasi native (`count()`/`getCountFromServer`) daripada mengunduh seluruh dokumen, cegah write/delete palsu atau tidak berubah (cek perubahan sebelum menulis, hindari blind `delete`), dan cegah auto-write konkuren antar browser kasir.
   - **Cloud Functions**: hindari invocation/trigger per-dokumen yang tidak perlu (gunakan batch/chunking atau cron terjadwal), sesuaikan memory/timeout secukupnya (jangan over-provision), hindari retry/polling berlebihan, dan hapus function zombie/usang serta container image lama di Artifact Registry setelah seluruh PC memakai build terbaru.
   - **Deploy Cloud Functions Selektif**: setiap fix-plan yang menyentuh backend wajib menyebutkan daftar fungsi yang benar-benar terdampak (termasuk fungsi yang memanggil helper bersama) memakai perintah `firebase deploy --only functions:<nama1>,functions:<nama2>` — hindari `firebase deploy --only functions` massal agar tidak gagal deploy, terkena batas kuota, atau mengganggu fungsi lain yang sedang operasional.
   - **Firebase Storage**: tekan egress/download berulang dengan cache lokal (IndexedDB/browser), kompresi (gzip), `Cache-Control`, serta unduh delta/patch dibanding rebuild atau download file base penuh berulang kali. Jangan mengunduh payload detail besar jika hanya membutuhkan indeks ringan (mis. `syncDetails: false`).
   - **Firebase Hosting & Bandwidth Klien**: manfaatkan caching aset build & lazy-loading agar tidak memicu refetch/reload aset statis berulang di banyak PC, dan hentikan polling/refetch background saat tab tidak aktif (`document.hidden`).
   - **Layanan Cloud Lainnya (RTDB, API berbayar seperti TTS, dll.)**: batasi listener/request hanya saat fitur aktif, terapkan debounce/cache agar tidak terjadi panggilan ganda atau boros kuota.
