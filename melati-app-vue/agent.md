# Agent Guidelines & Workflow Rules - Melati App

Dokumen ini berisi pedoman dan aturan kerja wajib bagi Agent AI dalam mengelola, mengembangkan, dan memodifikasi codebase Melati App.

---

## 1. Aturan Wajib Dokumen Rencana Perbaikan (Fix-Plan)

Setiap kali Agent akan melakukan perbaikan kode, penambahan fitur baru, perbaikan bug, atau refaktorisasi arsitektur:
> **Agent WAJIB membuat dokumen markdown rencana perbaikan terlebih dahulu di folder `docs/fix-plan/` sebelum memodifikasi kode program apa pun.**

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
2. **Arsitektur & Solusi Teknis**: Pendekatan teknis, pertimbangan skalabilitas (multi-PC), dan strategi efisiensi biaya/sumber daya (Firestore reads/writes & Cloud Functions).
3. **Daftar File yang Dimodifikasi**: Tabel spesifik memuat file yang akan diubah dan perannya.
4. **Tahapan Pengerjaan**: Langkah berurutan (step-by-step).
5. **Mitigasi Risiko & Batasan**: Bagian kode yang dipertahankan dan risiko yang perlu diwaspadai pengguna.

---

## 2. Prinsip Kerja & Guardrails

1. **Konfirmasi Pengguna Sebelum Eksekusi (`/ponytail`)**:
   - Jangan pernah menyunting, mengedit, atau menghapus kode bisnis sebelum rencana perbaikan dianalisis dan dikonfirmasi oleh pengguna.
2. **Tidak Mengubah Logika Bisnis Berjalan**:
   - Alur kasir desktop, sinkronisasi MySQL-Firestore, dan mutasi barang yang sudah operasional tidak boleh diubah sembarangan tanpa persetujuan eksplisit.
3. **Efisiensi Sumber Daya & Multi-PC**:
   - Toko fisik berjalan di beberapa PC (hingga 15 PC) secara bersamaan.
   - Hindari query liar tanpa limit, hindari pengunduhan dokumen massal di frontend jika dapat dihitung dengan `count()` agregasi native, dan cegah auto-write konkuren antar browser kasir.
