# Fix Plan 004: Perbaikan Kembalian & Status Lunas Pembayaran DP pada Struk Kasir

**Tanggal**: 5 Desember 2026  
**Status**: Dikonfirmasi (Opsi B — `Kembalian` menggantikan `Lunas` saat DP > Total)

---

## 1. Latar Belakang & Analisis Masalah

Pada penjualan manual dengan metode pembayaran **DP**, ketika kasir menginput `Nominal DP` lebih besar dari `Total Harga` (misal Harga Barang `100.000`, Nominal DP `200.000`), UI [PenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/PenjualanView.vue#L1020-L1029) dan dokumen Firestore ([L1943-L1950](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/PenjualanView.vue#L1943-L1950)) sudah menghitung dan menyimpan `kembalian = 100.000`. Namun saat struk kasir dicetak (baik langsung setelah transaksi maupun cetak ulang dari [DataPenjualanView.vue](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/views/aksesoris/DataPenjualanView.vue#L1361)), struk hanya menampilkan `* * *  Lunas  * * *` tanpa nominal `Kembalian` karena 4 hal:

1. [print-payment.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/src/utils/print-payment.js#L16-L51) (`resolveReceiptPayment` & `resolveReprintReceiptPayment`) memaksa `kembalian: 0` whenever `metode === "dp"`.
2. [main.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/electron/main.js#L840-L843) (`type === "receipt"`) memaksa `effectiveKembalian = 0` saat `metode === "dp"`.
3. [receipt-aksesoris.html](file:///d:/Coding/Melati/melati-app/melati-app-vue/electron/templates/receipt-aksesoris.html#L83-L100) di dalam blok `{{#if isDP}}` tidak memiliki blok `{{#if hasKembalian}}`.
4. [escposService.js](file:///d:/Coding/Melati/melati-app/melati-app-vue/printing-service/services/escposService.js#L35-L40) ([L112-L125](file:///d:/Coding/Melati/melati-app/melati-app-vue/printing-service/services/escposService.js#L112-L125)) mengulang logika yang sama untuk jalur cetak fallback local printing service.

---

## 2. Arsitektur & Solusi Teknis

Mengikuti konfirmasi **Opsi B** dan prinsip perubahan minimal (`/ponytail`):

1. **Resolusi Nilai Pembayaran Struk (`src/utils/print-payment.js` & `PenjualanView.vue`)**:
   - Tambahkan parameter opsional `nominalDP` pada `resolveReceiptPayment` (dan teruskan dari `PenjualanView.vue` saat `printReceipt`).
   - Untuk `metode === "dp"`, pertahankan `jumlahBayar` dan hitung `kembalian` menggunakan nilai `kembalian` yang diberikan dengan batas minimal fallback `Math.max(0, nominalDP - totalHarga)` (sehingga data historis atau transaksi yang nominal itemnya diedit tetap konsisten). Metode `free` tetap `0`.
   - `resolveReprintReceiptPayment(trx)` mendelegasikan langsung ke `resolveReceiptPayment(...)` agar tidak terjadi duplikasi logika.

2. **Renderer Electron & ESC/POS (`electron/main.js`, `receipt-aksesoris.html`, `escposService.js`)**:
   - Hitung `effectiveKembalian` untuk `metode === "dp"` dari `payload.kembalian` dengan batas minimal `Math.max(0, nominalDP - totalHarga)`.
   - Perilaku tampilan pada blok DP (Opsi B):
     - `DP < Total`: tampilkan `Sisa: Rp ...` (serta `Kembalian: Rp ...` jika ada `kembalian > 0` dari `jumlahBayar`).
     - `DP == Total` (`hasKembalian === false`): tampilkan `* * *  Lunas  * * *`.
     - `DP > Total` (`hasKembalian === true`): tampilkan `Kembalian: Rp ...` menggantikan `* * *  Lunas  * * *`.

3. **Efisiensi & Multi-PC**:
   - Perubahan murni di client/renderer cetak lokal — nol tambahan read/write Firestore.

---

## 3. Daftar File yang Dimodifikasi

| File | Peran Perubahan |
|---|---|
| `src/utils/print-payment.js` | Hitung/pertahankan `kembalian`, `nominalDP`, `sisaPembayaran` untuk `dp` dan satukan logika reprint via `resolveReceiptPayment`. |
| `src/views/aksesoris/PenjualanView.vue` | Teruskan `nominalDP` & `sisaPembayaran` ke `resolveReceiptPayment` di `printReceipt()`. |
| `src/views/aksesoris/DataPenjualanView.vue` | Gunakan payload lengkap `resolveReprintReceiptPayment(trx)` saat reprint (termasuk fallback `metodeBayar`, `nominalDP`, `sisaPembayaran`, `sales`) dan sinkronkan field DP saat `saveEdit`. |
| `electron/main.js` | Hitung `effectiveKembalian` untuk `metode === "dp"` pada handler `type === "receipt"`. |
| `electron/templates/receipt-aksesoris.html` | Render `Kembalian` di blok `{{#if isDP}}` saat `hasKembalian` aktif (menggantikan `* * *  Lunas  * * *` sesuai Opsi B). |
| `printing-service/services/escposService.js` | Samakan perhitungan `effectiveKembalian` dan output `Kembalian` pada blok `metode === "dp"`. |
| `tests/print-payment.test.js` | Tambah unit test untuk alur pembayaran DP (kurang/pas/lebih) serta rendering template struk & ESC/POS. |

---

## 4. Tahapan Pengerjaan

1. Buat dokumen fix-plan ini sebelum mengubah kode.
2. Perbarui `src/utils/print-payment.js` dan `src/views/aksesoris/PenjualanView.vue`.
3. Perbarui `electron/main.js`, `electron/templates/receipt-aksesoris.html`, dan `printing-service/services/escposService.js`.
4. Tambahkan unit test di `tests/print-payment.test.js`, lalu jalankan `npm test` dan `npm run build`.

---

## 5. Mitigasi Risiko & Batasan

- **Perilaku Tunai, Free, dan Sisa DP**: Metode `TUNAI`, `FREE`, serta `DP < Total` (tanpa kembalian) tetap menghasilkan output struk yang sama persis seperti sebelumnya.
- **Paket Electron Terpasang**: `electron/` dikemas terpisah oleh `electron-builder` (ASAR); perubahan pada `electron/main.js` dan `electron/templates/receipt-aksesoris.html` perlu di-build ulang di sisi Electron jika aplikasi desktop dijalankan dari hasil build `electron/dist`.
- **Invoice A4**: Template `invoice.html` tidak diubah karena di luar cakupan permintaan struk kasir.
