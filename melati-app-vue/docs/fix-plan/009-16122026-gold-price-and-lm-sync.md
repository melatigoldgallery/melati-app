# Fix Plan 009: Sinkronisasi Harga Emas Perhiasan & Upload Tabel LM ke Website Publik

**Tanggal**: 16 Desember 2026  
**Status**: Disetujui Pengguna (Implementasi)  
**Cakupan**: Sinkronisasi otomatis harga perhiasan ke website publik (`member-laravel`) lewat trigger Firestore, serta fitur upload foto Tabel Harga LM dan Buyback LM lewat Cloud Function proxy tanpa Firebase Storage dan tanpa menyimpan token di frontend.

---

## 1. Latar Belakang & Analisis Masalah

- **Harga perhiasan belum sinkron otomatis**: saat admin menyimpan pengaturan harga emas di halaman setting display internal, data langsung ditulis ke dokumen global pengaturan harga di Firestore tanpa diteruskan ke website publik.
- **Belum ada jalur upload tabel LM**: admin belum bisa mengunggah foto Tabel Harga LM dan Buyback LM dari aplikasi internal langsung ke server website publik dengan aman.
- **Temuan kompatibilitas di codebase existing**:
  - Penyimpanan pengaturan harga perhiasan saat ini menimpa seluruh dokumen (belum menggabung field). Jika tidak disesuaikan, menyimpan harga perhiasan akan menghapus URL preview foto LM yang sudah tersimpan di dokumen yang sama.
  - Fungsi pembaca dan normalisasi pengaturan harga juga perlu meneruskan field preview foto LM agar tetap tampil setelah halaman dimuat ulang.
  - Backend sudah memiliki helper pengecekan peran pengguna bersama (mendukung peran supervisor dan admin sesuai aturan akses Firestore) serta menggunakan region Jakarta (`asia-southeast2`), Node 22, dan SDK terbaru yang mendukung `fetch`, `FormData`, `Blob`, dan pembatasan timeout bawaan tanpa tambahan library baru.
  - File `.env` backend sudah dikecualikan dari git.

---

## 2. Arsitektur & Solusi Teknis

### A. Konfigurasi Environment (Tanpa Token di Frontend)
- Tambahkan variabel alamat endpoint sync dan token rahasia untuk website publik di konfigurasi `.env` backend dan contoh templatenya.
- Alamat endpoint upload tabel LM diturunkan otomatis dari alamat sync harga perhiasan (ditambah akhiran jalur gambar LM), dengan opsi override variabel tersendiri jika sewaktu-waktu path berbeda.
- Pastikan kunci API sinkronisasi desktop yang sudah ada di `.env` backend tetap utuh.

### B. Sinkronisasi Otomatis Harga Perhiasan (Firestore Trigger)
- Tambahkan satu trigger dokumen Cloud Functions pada dokumen global pengaturan harga perhiasan (region `asia-southeast2`, memori 256 MiB, timeout 30 detik).
- **Guard sebelum kirim HTTP**:
  - Lewati jika dokumen dihapus atau daftar kadar kosong/tidak valid.
  - Lewati jika alamat sync atau token belum dikonfigurasi (catat peringatan, jangan crash).
  - Bandingkan hanya komponen harga tiap kadar (nama kadar, status branded, harga normal, harga branded yang dinormalisasi ke 0 bila branded nonaktif, dan harga buyback). Perubahan tampilan umum seperti tema, judul, subjudul, tagline, teks berjalan, catatan, atau perubahan URL preview foto LM diabaikan dan tidak memicu pengiriman HTTP.
- **Pengiriman HTTP**: kirim `POST` JSON dengan header token sinkronisasi dan timeout 10 detik. Respons sukses (2xx) dicatat ringkas (jumlah dibuat, diperbarui, dinonaktifkan, dilewati). Respons 4xx dicatat lengkap lalu dihentikan tanpa retry agar tidak mengulang terus. Respons 5xx atau gangguan jaringan dicatat jelas dan di-throw untuk mengaktifkan `retry: true` dengan guard batas umur event 5 menit (event lebih tua dari 5 menit langsung dilewati agar tidak mengulang sampai 24 jam atau menimpa harga baru).
- **Perbandingan urutan**: sebelum dibandingkan, daftar kadar diurutkan berdasarkan nama kadar sehingga perubahan posisi baris atas/bawah tanpa perubahan nominal harga otomatis dilewati.

### C. Proxy Upload Foto Tabel LM & Buyback LM (Callable Function)
- Tambahkan satu callable function (region `asia-southeast2`, memori 256 MiB, timeout 30 detik) untuk menerima satu atau kedua foto LM dalam format base64.
- **Validasi keamanan & ukuran wajib**:
  - Pastikan pemanggil sudah login dan memiliki peran `supervisor` atau `admin` memakai helper pengecekan peran yang sudah ada (tolak jika bukan).
  - Wajib ada minimal satu foto (tabel harga LM atau buyback LM).
  - Tipe file hanya menerima `image/jpeg`, `image/png`, dan `image/webp`.
  - Ukuran hasil decode per file maksimal 5 MB.
- **Penerusan ke website publik**: kirim `multipart/form-data` memakai `fetch`, `FormData`, dan `Blob` bawaan Node 22 (tanpa mengatur header tipe konten manual agar boundary dibuat otomatis), header token sinkronisasi, timeout 15 detik, serta info waktu pembaruan dan pengirim.
- **Simpan preview ringan**: jika website publik membalas sukses, simpan URL preview foto LM dan waktu update WITA ke dokumen global pengaturan harga dengan mode gabung (merge), lalu kembalikan data tersebut ke antarmuka. Operasi ini tidak memicu sync harga perhiasan karena daftar harga tidak berubah.
- **Error handling**: jika server tujuan membalas 4xx/5xx atau timeout, catat log error dan kembalikan pesan gagal yang jelas ke antarmuka admin.

### D. Antarmuka Admin & Layanan Pengaturan Harga
- Tambahkan satu kartu khusus **Upload Tabel Harga LM & Buyback LM (Website Publik)** di halaman Setting Display Harga Emas dengan tombol kirim terpisah (**Upload Tabel LM**), terlepas dari tombol simpan harga perhiasan.
- Tampilkan preview foto aktif dari data Firestore serta preview lokal saat admin memilih file baru.
- Validasi di sisi klien sebelum encode base64: format hanya JPG/PNG/WebP dan ukuran maksimal 3,5 MB per file (dua foto penuh dalam base64 berukuran sekitar 9,3 MB agar tetap aman di bawah batas request callable 10 MB), serta sediakan indikator loading, notifikasi sukses/gagal, dan pengosongan input file setelah berhasil.
- Perbarui layanan pengaturan harga di frontend agar saat menyimpan harga perhiasan memakai mode gabung (tidak menghapus preview foto LM) dan saat memuat/menormalisasi data tetap meneruskan field preview foto LM.

### Estimasi Efisiensi Sumber Daya & Biaya (Skala hingga ~15 PC Bersamaan)
- **Firestore**: 0 tambahan reads/writes dari trigger harga (snapshot sebelum/sesudah langsung diterima dari event). Upload LM hanya menambah 1 penulisan merge pada dokumen pengaturan tunggal saat admin mengunggah gambar. Halaman ini bersifat global dan hanya dipakai admin (perkiraan 1–5×/hari), bukan oleh seluruh 15 PC.
- **Cloud Functions**: sangat ringan (sekitar 30–180 pemanggilan/bulan), jauh di dalam free tier, memakai profil memori kecil (256 MiB) dan tanpa dependency tambahan.
- **Firebase Storage**: **0 biaya tambahan** karena file foto langsung diteruskan ke website publik tanpa disimpan di Firebase Storage.
- **Hosting / Bandwidth**: tanpa tambahan library npm di frontend maupun backend; ukuran build bertambah minimal hanya untuk satu bagian kartu upload di halaman pengaturan.

---

## 3. Daftar File yang Dimodifikasi

| File | Ringkasan Perubahan |
| --- | --- |
| `functions/.env` | Tambah alamat endpoint sync website publik dan token rahasia (file sudah di-ignore git). |
| `functions/.env.example` | Tambah contoh konfigurasi dua variabel sync website publik. |
| `functions/services/gold-price-sync.js` *(baru)* | Implementasi trigger sync harga perhiasan dan proxy upload foto LM ke website publik. |
| `functions/index.js` | Export kedua fungsi baru mengikuti pola aggregator existing. |
| `src/services/harga-display-service.js` | Pertahankan field preview LM saat normalisasi/baca, gunakan mode merge saat simpan harga perhiasan, dan tambah helper pemanggil upload tabel LM. |
| `src/views/pengaturan/SettingHargaDisplayView.vue` | Tambah kartu upload Tabel Harga LM & Buyback LM beserta validasi klien, preview aktif/lokal, loading, dan notifikasi. |
| `tests/gold-price-sync.test.js` *(baru)* | Pengujian ringan untuk guard perbandingan harga, validasi tipe/ukuran upload LM, dan penanganan respons 2xx/4xx/5xx. |

---

## 4. Tahapan Pengerjaan

1. **Konfigurasi environment**: perbarui contoh template dan tambahkan dua variabel sync pada file `.env` backend (tanpa menghapus kunci sync desktop yang sudah ada).
2. **Backend Cloud Functions**: buat modul layanan sync harga emas & proxy upload LM lalu export di entry point functions.
3. **Frontend & helper**: perbarui layanan pengaturan harga (merge + field LM + pemanggil callable) dan tambahkan kartu upload LM pada halaman Setting Display Harga Emas.
4. **Verifikasi lokal**: tambahkan unit test ringan, cek sintaks backend, jalankan test terkait, dan jalankan build produksi frontend.
5. **Deploy selektif** (setelah disetujui dan dijalankan pengguna):
   - Deploy hanya 2 fungsi baru agar tidak mengganggu fungsi lain:
     `firebase deploy --only functions:syncGoldPricesToMember,functions:uploadLmImagesToMember`
   - Deploy Web Hosting untuk menampilkan kartu upload LM di halaman pengaturan.

---

## 5. Mitigasi Risiko & Batasan

- **Kecocokan region Firestore & Eventarc**: trigger Firestore memakai region Jakarta (`asia-southeast2`). Jika lokasi database Firestore produksi berbeda, region trigger wajib disesuaikan agar deploy tidak gagal.
- **Batas retry Eventarc**: trigger v2 tidak mendukung batas angka retry tetap; opsi retry otomatis terus-menerus sampai ~24 jam harus dihindari tanpa guard umur event.
- **Batas ukuran payload callable**: 2 gambar 3,5 MB setelah diubah ke base64 berukuran sekitar 9,3 MB (di bawah batas 10 MB callable). Jika admin mengunggah gambar di atas 3,5 MB, klien wajib menolak sebelum mengirim.
- **Perlindungan field preview LM**: tanpa mode merge saat menyimpan harga perhiasan, URL preview LM berisiko hilang setiap kali harga perhiasan diperbarui.
- **Perubahan urutan kadar**: dikonfirmasi **dilewati** — memindah posisi baris kadar saja tanpa mengubah nominal harga tidak memicu sync ke website publik.
- **Di luar cakupan**: endpoint penerima di repo `member-laravel`, struktur database publik, serta tampilan display TV (`DisplayHargaView.vue`) tidak diubah.
