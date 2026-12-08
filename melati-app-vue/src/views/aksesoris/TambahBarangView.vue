<template>
  <div class="container-fluid py-3">
    <!-- Page Header -->
    <div class="page-header mb-3">
      <h1>
        <i class="bi bi-plus-circle me-2 text-dark"></i>
        Tambah Barang Aksesoris
      </h1>
      <nav aria-label="breadcrumb">
        <ol class="breadcrumb mb-0">
          <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
          <li class="breadcrumb-item"><router-link to="/aksesoris/penjualan">Aksesoris</router-link></li>
          <li class="breadcrumb-item active" aria-current="page">Tambah Barang</li>
        </ol>
      </nav>
    </div>

    <!-- Card 1: Data Aksesoris -->
    <div class="card border-0 shadow-sm mb-3">
      <div class="card-header bg-white border-bottom d-flex justify-content-between align-items-center">
        <span class="fw-semibold">
          <i class="bi bi-boxes me-2 text-primary"></i>
          Data Aksesoris
        </span>
        <div class="d-flex gap-2 flex-wrap">
          <button @click="openKelolaKode" class="btn btn-outline-secondary btn-sm">
            <i class="bi bi-pencil-square me-1"></i>
            Edit Kode
          </button>
          <button
            v-if="!isL2Floor"
            @click="openPrintQrModal"
            :disabled="form.jenis !== 'silver' || isLoadingCodes"
            class="btn btn-outline-success btn-sm"
          >
            <i class="bi bi-upc-scan me-1"></i>
            Cetak QR Silver
          </button>
        </div>
      </div>
      <div class="card-body">
        <div class="row g-2">
          <div class="col-md-3">
            <label class="form-label small fw-semibold">
              Tanggal
              <span class="text-danger">*</span>
            </label>
            <div class="input-group input-group-sm">
              <span class="input-group-text"><i class="bi bi-calendar3"></i></span>
              <input v-model="form.tanggal" type="date" class="form-control form-control-sm" />
            </div>
          </div>
          <div class="col-md-3">
            <label class="form-label small fw-semibold">
              Jenis Aksesoris
              <span class="text-danger">*</span>
            </label>
            <select v-model="form.jenis" class="form-select form-select-sm" @change="onJenisChange">
              <option value="">-- Pilih Jenis --</option>
              <option value="kotak">Kotak Perhiasan</option>
              <option value="aksesoris">Aksesoris Perhiasan</option>
              <option v-if="!isL2Floor" value="silver">Silver</option>
            </select>
          </div>
        </div>
      </div>
    </div>

    <!-- Card 2: Detail Barang -->
    <div class="card border-0 shadow-sm mb-3">
      <div class="card-header bg-white border-bottom d-flex justify-content-between align-items-center py-2">
        <span class="fw-semibold small">
          <i class="bi bi-list-ul me-1 text-primary"></i>
          Detail Barang
        </span>
        <button @click="addRow" :disabled="!form.jenis" class="btn btn-outline-primary btn-sm">
          <i class="bi bi-plus-lg me-1"></i>
          Tambah
        </button>
      </div>
      <div class="card-body p-0">
        <div class="table-responsive">
          <table class="table table-sm table-bordered mb-0" id="tableTambahAksesoris">
            <thead class="table-light">
              <tr>
                <th style="width: 42px">No</th>
                <th style="width: 220px">Kode Barang</th>
                <th>Nama Barang</th>
                <th style="width: 120px">Jumlah</th>
                <th style="width: 60px" class="text-center">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in inputRows" :key="idx">
                <td class="text-center text-muted small align-middle">{{ idx + 1 }}</td>
                <td>
                  <select
                    v-model="row.kode"
                    class="form-select form-select-sm kode-barang"
                    @change="onKodeChange(row)"
                    :disabled="isLoadingCodes || !form.jenis"
                  >
                    <option value="">{{ isLoadingCodes ? "Memuat..." : "-- Pilih Kode --" }}</option>
                    <option
                      v-for="item in kodeCatalog"
                      :key="item.id"
                      :value="item.kode || item.text"
                      :data-nama="item.nama"
                    >
                      {{ item.kode || item.text }}
                    </option>
                  </select>
                </td>
                <td>
                  <input
                    v-model="row.nama"
                    type="text"
                    class="form-control form-control-sm nama-barang"
                    readonly
                    placeholder="Otomatis"
                  />
                </td>
                <td>
                  <input
                    v-model.number="row.jumlah"
                    type="number"
                    class="form-control form-control-sm jumlah-barang"
                    min="1"
                    placeholder="0"
                  />
                </td>
                <td class="text-center align-middle">
                  <button
                    v-if="inputRows.length > 1"
                    @click="removeRow(idx)"
                    class="btn btn-sm btn-outline-danger py-0 px-1"
                    title="Hapus baris"
                  >
                    <i class="bi bi-trash3 small"></i>
                  </button>
                </td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="table-light fw-semibold">
                <td colspan="3" class="text-end small">Total Item:</td>
                <td class="small">{{ totalJumlah }}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <div class="card-footer bg-white border-top d-flex gap-2 py-2">
        <button @click="simpanData" :disabled="isSaving" class="btn btn-primary btn-sm">
          <span v-if="isSaving" class="spinner-border spinner-border-sm me-1"></span>
          <i v-else class="bi bi-save me-1"></i>
          Simpan Data
        </button>
        <button @click="resetForm" class="btn btn-secondary btn-sm">
          <i class="bi bi-x-circle me-1"></i>
          Batal
        </button>
      </div>
    </div>

    <!-- Card 3: Riwayat Penambahan Stok -->
    <div class="card border-0 shadow-sm">
      <div class="card-header bg-white border-bottom py-2">
        <div class="d-flex flex-wrap gap-2 align-items-center justify-content-between">
          <span class="fw-semibold small">
            <i class="bi bi-clock-history me-1"></i>
            Riwayat Penambahan Stok
          </span>
          <div class="d-flex flex-wrap gap-2 align-items-center">
            <input v-model="histStart" type="date" class="form-control form-control-sm" style="width: 145px" />
            <span class="text-muted small">s/d</span>
            <input v-model="histEnd" type="date" class="form-control form-control-sm" style="width: 145px" />
            <button @click="loadHistory" class="btn btn-tampilkan btn-sm">
              <i class="bi bi-search me-1"></i>
              Tampilkan
            </button>
            <button @click="printLaporan" :disabled="!history.length" class="btn btn-outline-secondary btn-sm">
              <i class="bi bi-printer me-1"></i>
              Print
            </button>
            <button @click="exportExcel" :disabled="!history.length" class="btn btn-outline-success btn-sm">
              <i class="bi bi-file-earmark-excel me-1"></i>
              Excel
            </button>
          </div>
        </div>
      </div>
      <div class="card-body p-0">
        <div v-if="histLoading" class="text-center py-4">
          <div class="spinner-border text-primary"></div>
        </div>
        <div v-else-if="!history.length" class="text-center py-4 text-muted small">
          <i class="bi bi-inbox display-6 d-block mb-1 opacity-25"></i>
          Belum ada riwayat
        </div>
        <div v-else class="table-responsive">
          <table class="table table-sm table-hover mb-0" id="tableRiwayatTambahStok">
            <thead class="table-light sticky-top">
              <tr>
                <th>No</th>
                <th>Tanggal</th>
                <th>Kode Barang</th>
                <th>Nama Barang</th>
                <th class="text-center">Jumlah</th>
                <th class="text-center" style="width: 50px">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(h, idx) in history" :key="h.id">
                <td class="small text-muted">{{ idx + 1 }}</td>
                <td class="small">{{ h.tanggal }}</td>
                <td class="small fw-semibold text-primary">{{ h.kode }}</td>
                <td class="small">{{ h.nama }}</td>
                <td class="small text-center">{{ h.jumlah }}</td>
                <td class="text-center">
                  <button @click="openHapusTransaksi(h)" class="btn btn-sm btn-outline-danger py-0 px-1" title="Hapus">
                    <i class="bi bi-trash3 small"></i>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>

    <!-- ── Modal: Kelola Kode ── -->
    <!-- ── Modal: Cetak QR Silver ── -->
    <div class="modal fade" id="modalPrintQrSilver" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header py-2">
            <h6 class="modal-title fw-semibold">
              <i class="bi bi-upc-scan me-2"></i>
              Cetak QR Silver (SBPL Mode)
            </h6>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="alert alert-info small mb-3" role="alert">
              <i class="bi bi-lightning-charge me-2"></i>
              <strong>Mode SBPL Aktif:</strong>
              Lebih cepat (100-200ms) dan efisien - native SATO printer command
            </div>
            <div class="row g-2 mb-3">
              <div class="col-md-6">
                <label class="form-label small fw-semibold">Printer Label</label>
                <select v-model="selectedPrinter" class="form-select form-select-sm" :disabled="isLoadingPrinters">
                  <option value="">
                    {{ isLoadingPrinters ? "Memuat printer..." : "Gunakan default printer label" }}
                  </option>
                  <option v-for="p in printerOptions" :key="p.name" :value="p.name">
                    {{ p.name }}{{ p.isDefault ? " (Default)" : "" }}
                  </option>
                </select>
              </div>
              <div class="col-md-6 d-flex align-items-end">
                <div class="small text-muted">Ukuran label: 2.4 cm x 2.4 cm</div>
              </div>
            </div>
            <div v-if="isLoadingCodes" class="text-center py-3">
              <div class="spinner-border spinner-border-sm text-primary"></div>
            </div>
            <div v-else>
              <div class="table-responsive">
                <table class="table table-sm table-bordered mb-0">
                  <thead class="table-light">
                    <tr>
                      <th>Kode</th>
                      <th>Nama</th>
                      <th>Kadar</th>
                      <th>Berat</th>
                      <th style="width: 120px">Qty</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(r, i) in printRows" :key="r.kode + '-' + i">
                      <td class="small fw-semibold">{{ r.kode }}</td>
                      <td class="small">{{ r.nama }}</td>
                      <td class="small">{{ r.kadar || "-" }}</td>
                      <td class="small">{{ r.berat || "-" }}</td>
                      <td>
                        <input type="number" class="form-control form-control-sm" min="0" v-model.number="r.qty" />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Tutup</button>
            <button @click="printQr" :disabled="isPrinting" class="btn btn-success btn-sm">
              <span v-if="isPrinting" class="spinner-border spinner-border-sm me-1"></span>
              <i v-else class="bi bi-printer me-1"></i>
              Cetak QR (SBPL)
            </button>
          </div>
        </div>
      </div>
    </div>
    <div
      class="modal fade"
      id="modalKelolaKode"
      tabindex="-1"
      aria-labelledby="modalKelolaKodeLabel"
      aria-hidden="true"
    >
      <div class="modal-dialog modal-lg">
        <div class="modal-content">
          <div class="modal-header py-2">
            <h6 class="modal-title fw-semibold" id="modalKelolaKodeLabel">
              <i class="bi bi-tags me-2"></i>
              Kelola Kode Barang
            </h6>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <ul class="nav nav-tabs mb-3">
              <li class="nav-item">
                <button
                  class="nav-link"
                  :class="{ active: activeKodeTab === 'kotak' }"
                  @click="onKodeTabChange('kotak')"
                >
                  Kotak
                </button>
              </li>
              <li class="nav-item">
                <button
                  class="nav-link"
                  :class="{ active: activeKodeTab === 'aksesoris' }"
                  @click="onKodeTabChange('aksesoris')"
                >
                  Aksesoris
                </button>
              </li>
              <li class="nav-item">
                <button
                  class="nav-link"
                  :class="{ active: activeKodeTab === 'silver' }"
                  @click="onKodeTabChange('silver')"
                >
                  Silver
                </button>
              </li>
            </ul>
            <div class="d-flex gap-2 mb-2">
              <input
                v-model="kodeSearch"
                type="text"
                class="form-control form-control-sm"
                :placeholder="`Cari kode ${activeKodeTab}...`"
              />
              <button @click="openTambahKode" class="btn btn-primary btn-sm text-nowrap">
                <i class="bi bi-plus-lg me-1"></i>
                Tambah Kode
              </button>
            </div>
            <div v-if="isLoadingKode" class="text-center py-3">
              <div class="spinner-border spinner-border-sm text-primary"></div>
            </div>
            <div v-else-if="!filteredKodeList.length" class="text-center py-3 text-muted small">
              Belum ada kode untuk kategori ini.
            </div>
            <div v-else class="table-responsive" style="max-height: 350px; overflow-y: auto">
              <table class="table table-sm table-bordered mb-0">
                <thead class="table-light sticky-top">
                  <tr>
                    <th>No</th>
                    <th style="width: 45px" class="text-center">Foto</th>
                    <th>Kode</th>
                    <th>Nama</th>
                    <th v-if="activeKodeTab === 'kotak'">Harga</th>
                    <th v-if="activeKodeTab === 'silver'">Kadar</th>
                    <th v-if="activeKodeTab === 'silver'">Berat</th>
                    <th class="text-center" style="width: 80px">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(k, i) in filteredKodeList" :key="k.id">
                    <td class="small text-muted">{{ i + 1 }}</td>
                    <td class="text-center align-middle">
                      <img v-if="k.foto" :src="k.foto" class="img-thumbnail" style="width: 32px; height: 32px; object-fit: cover;" />
                      <span v-else class="text-muted small">-</span>
                    </td>
                    <td class="small fw-semibold">{{ k.kode || k.text }}</td>
                    <td class="small">{{ k.nama }}</td>
                    <td v-if="activeKodeTab === 'kotak'" class="small">{{ k.harga || "-" }}</td>
                    <td v-if="activeKodeTab === 'silver'" class="small">{{ k.kadar || "-" }}</td>
                    <td v-if="activeKodeTab === 'silver'" class="small">{{ k.berat || "-" }}</td>
                    <td class="text-center">
                      <button
                        @click="openEditKode(k)"
                        class="btn btn-sm btn-outline-primary py-0 px-1 me-1"
                        title="Edit"
                      >
                        <i class="bi bi-pencil small"></i>
                      </button>
                      <button @click="openHapusKode(k)" class="btn btn-sm btn-outline-danger py-0 px-1" title="Hapus">
                        <i class="bi bi-trash3 small"></i>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Tutup</button>
          </div>
        </div>
      </div>
    </div>

    <!-- ── Modal: Form Kode ── -->
    <div
      class="modal fade"
      id="modalFormKode"
      tabindex="-1"
      aria-labelledby="modalFormKodeLabel"
      aria-hidden="true"
      style="z-index: 1065;"
    >
      <div class="modal-dialog">
        <div class="modal-content">
          <div class="modal-header py-2">
            <h6 class="modal-title fw-semibold" id="modalFormKodeLabel">
              <i class="bi bi-tag me-2"></i>
              {{ kodeFormMode === "add" ? "Tambah" : "Edit" }} Kode {{ activeKodeTab }}
            </h6>
            <button type="button" class="btn-close" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body">
            <div class="mb-3">
              <label class="form-label small fw-semibold">
                Kode Barang
                <span class="text-danger">*</span>
              </label>
              <input
                v-model="kodeForm.kode"
                type="text"
                class="form-control form-control-sm text-uppercase"
                :readonly="kodeFormMode === 'edit'"
                placeholder="Masukkan kode"
                autocomplete="off"
              />
            </div>
            <div class="mb-3">
              <label class="form-label small fw-semibold">
                Nama Barang
                <span class="text-danger">*</span>
              </label>
              <input
                v-model="kodeForm.nama"
                type="text"
                class="form-control form-control-sm"
                placeholder="Masukkan nama barang"
                autocomplete="off"
              />
            </div>
            <div v-if="activeKodeTab === 'silver'" class="row g-2 mb-3">
              <div class="col-6">
                <label class="form-label small fw-semibold">Kadar</label>
                <input v-model="kodeForm.kadar" type="text" class="form-control form-control-sm" placeholder="Kadar" />
              </div>
              <div class="col-6">
                <label class="form-label small fw-semibold">Berat (gr)</label>
                <input v-model="kodeForm.berat" type="text" class="form-control form-control-sm" placeholder="Berat" />
              </div>
            </div>
            <div v-if="activeKodeTab === 'kotak'" class="mb-3">
              <label class="form-label small fw-semibold">Harga</label>
              <input v-model="kodeForm.harga" type="number" class="form-control form-control-sm" placeholder="Harga" />
            </div>
            <div class="mb-3">
              <label class="form-label small fw-semibold d-block">Foto Barang</label>
              
              <!-- Existing Image Thumbnail -->
              <div v-if="kodeForm.foto" class="mb-2 d-flex align-items-center gap-2">
                <div class="position-relative">
                  <img :src="kodeForm.foto" class="img-thumbnail" style="width: 70px; height: 70px; object-fit: cover;" />
                  <button
                    type="button"
                    @click="kodeForm.foto = ''"
                    class="btn btn-danger btn-xs position-absolute top-0 end-0 p-0"
                    style="font-size: 8px; width: 18px; height: 18px; line-height: 18px;"
                    title="Hapus foto"
                  >
                    <i class="bi bi-x"></i>
                  </button>
                </div>
                <span class="small text-success fw-semibold"><i class="bi bi-check-circle me-1"></i> Foto terpasang</span>
              </div>

              <!-- Camera Live Stream Area -->
              <div v-if="isCameraActive" class="mb-2 p-2 border rounded bg-dark text-center">
                <video ref="videoElement" autoplay playsinline style="width: 100%; max-height: 240px; object-fit: cover; border-radius: 4px;"></video>
                <div class="d-flex justify-content-center gap-2 mt-2">
                  <button type="button" @click="captureCameraPhoto" class="btn btn-success btn-sm" :disabled="isUploadingFoto">
                    <span v-if="isUploadingFoto" class="spinner-border spinner-border-sm me-1"></span>
                    <i v-else class="bi bi-camera-fill me-1"></i>
                    Ambil Foto
                  </button>
                  <button type="button" @click="stopCamera" class="btn btn-outline-light btn-sm" :disabled="isUploadingFoto">
                    Batal Kamera
                  </button>
                </div>
              </div>

              <!-- Options: Upload vs Camera -->
              <div class="d-flex gap-2 align-items-center flex-wrap">
                <button type="button" @click="triggerFileInput" class="btn btn-outline-primary btn-sm" :disabled="isUploadingFoto">
                  <i class="bi bi-upload me-1"></i>
                  Upload File
                </button>
                <button type="button" @click="toggleCamera" class="btn btn-outline-secondary btn-sm" :disabled="isUploadingFoto">
                  <i class="bi bi-camera me-1"></i>
                  {{ isCameraActive ? "Tutup Kamera" : "Gunakan Kamera" }}
                </button>
                <input type="file" ref="photoInput" class="d-none" accept="image/*" @change="handleFotoFileChange" :disabled="isUploadingFoto" />
              </div>
              
              <div v-if="isUploadingFoto" class="mt-2 small text-primary">
                <span class="spinner-border spinner-border-sm me-1"></span>Mengunggah foto...
              </div>
              <div v-else-if="!isCameraActive && !kodeForm.foto" class="form-text text-muted small mt-1">
                Pilih file gambar atau gunakan kamera langsung.
              </div>
            </div>
          </div>
          <div class="modal-footer py-2">
            <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Batal</button>
            <button @click="simpanKode" :disabled="isKodeSaving" class="btn btn-primary btn-sm">
              <span v-if="isKodeSaving" class="spinner-border spinner-border-sm me-1"></span>
              <i v-else class="bi bi-save me-1"></i>
              Simpan
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ── Modal: Hapus Kode ── -->
    <div class="modal fade" id="modalHapusKode" tabindex="-1" aria-hidden="true" style="z-index: 1065;">
      <div class="modal-dialog modal-sm">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">
              <i class="bi bi-exclamation-triangle me-2"></i>
              Hapus Kode
            </h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body small">
            Hapus kode
            <strong>{{ deleteKodeTarget?.kode || deleteKodeTarget?.text }}</strong>
            ({{ deleteKodeTarget?.nama }})? Tindakan ini tidak dapat dibatalkan.
          </div>
          <div class="modal-footer py-2">
            <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Batal</button>
            <button @click="hapusKode" :disabled="isKodeDeleting" class="btn btn-danger btn-sm">
              <span v-if="isKodeDeleting" class="spinner-border spinner-border-sm me-1"></span>
              <i v-else class="bi bi-trash3 me-1"></i>
              Ya, Hapus
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- ── Modal: Hapus Transaksi ── -->
    <div class="modal fade" id="modalHapusTransaksi" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-sm">
        <div class="modal-content">
          <div class="modal-header bg-danger text-white py-2">
            <h6 class="modal-title">
              <i class="bi bi-exclamation-triangle me-2"></i>
              Hapus Transaksi
            </h6>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
          </div>
          <div class="modal-body small">
            <p class="mb-2">
              Hapus transaksi kode
              <strong>{{ deleteTarget?.kode }}</strong>
              ({{ deleteTarget?.nama }}) sejumlah
              <strong>{{ deleteTarget?.jumlah }}</strong>
              ? Stok akan dikurangi kembali.
            </p>
            <div class="mb-1">
              <label class="form-label small fw-semibold">
                Kode Akses Hapus Riwayat Tambah Barang
                <span class="text-danger">*</span>
              </label>
              <input
                v-model="deleteTxAccessCode"
                type="password"
                class="form-control form-control-sm"
                placeholder="Masukkan kode akses"
              />
            </div>
          </div>
          <div class="modal-footer py-2">
            <button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">Batal</button>
            <button @click="hapusTransaksi" :disabled="isDeleteTxSaving" class="btn btn-danger btn-sm">
              <span v-if="isDeleteTxSaving" class="spinner-border spinner-border-sm me-1"></span>
              <i v-else class="bi bi-trash3 me-1"></i>
              Ya, Hapus
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, nextTick } from "vue";
import { getLocalPrinters, printJob } from "@/utils/printHelper";
import {
  doc,
  getDocs,
  runTransaction,
  serverTimestamp,
  increment,
  query,
  where,
  orderBy,
  limit,
} from "firebase/firestore";
import { floorCollection, floorDoc, floorSubCollection, floorSegmentsWithFloorId, scopeStoragePath } from "@/services/floor-scope";
import { Modal } from "bootstrap";
import { db, storage } from "@/config/firebase";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { useAccessoriesStore } from "@/stores/accessories";
import {
  addStock,
  fetchKodesByKategori,
  verifyDeleteTambahBarangPassword,
} from "@/services/stock-service";
import { useAlert } from "@/composables/useAlert";
import { useWITA } from "@/composables/useWITA";
import { useAuthStore } from "@/stores/auth";

const store = useAccessoriesStore();
const authStore = useAuthStore();
const activeFloor = computed(() => authStore.activeFloor || "L1");
const isL2Floor = computed(() => String(activeFloor.value || "").toUpperCase() === "L2");
const { swal, error: showError } = useAlert();
const { todayStringWITA } = useWITA();

// ── Form ─────────────────────────────────────────────────────────────────────
const form = ref({ tanggal: todayStringWITA(), jenis: "" });

// ── Kode Catalog (dari kodeAksesoris/kategori/{jenis}) ───────────────────────
const kodeCatalog = ref([]);
const isLoadingCodes = ref(false);
const printerOptions = ref([]);
const isLoadingPrinters = ref(false);
const selectedPrinter = ref("");
const PRINT_BASE = import.meta.env.VITE_PRINT_SERVICE_URL || "http://localhost:3001";

// ── Print QR Silver ─────────────────────────────────────────────────────────
const printRows = ref([]);
const isPrinting = ref(false);
let printModal = null;

async function loadPrinters() {
  isLoadingPrinters.value = true;
  try {
    const printers = await getLocalPrinters();
    printerOptions.value = Array.isArray(printers) ? printers : [];
    selectedPrinter.value =
      localStorage.getItem("printer_label") ||
      localStorage.getItem("user_default_printer") ||
      printerOptions.value.find((p) => p.isDefault)?.name || "";
  } catch (e) {
    printerOptions.value = [];
  } finally {
    isLoadingPrinters.value = false;
  }
}

async function openPrintQrModal() {
  if (form.value.jenis !== "silver") {
    swal("Pilih jenis 'silver' terlebih dahulu.", "warning");
    return;
  }
  if (!printerOptions.value.length && !isLoadingPrinters.value) {
    loadPrinters();
  }

  // Load all silver codes from master catalog (kodeAksesoris)
  isLoadingCodes.value = true;
  try {
    const silvercodes = await fetchKodesByKategori("silver", activeFloor.value);
    printRows.value = silvercodes.map((k) => ({
      kode: k.kode || k.text || "",
      nama: k.nama || "",
      kadar: k.kadar || "",
      berat: k.berat || "",
      qty: 0,
    }));
    if (!printRows.value.length) {
      swal("Tidak ada kode silver", "info");
      return;
    }
  } catch (e) {
    showError("Gagal memuat kode silver", e.message);
    return;
  } finally {
    isLoadingCodes.value = false;
  }

  if (!printModal) printModal = new Modal(document.getElementById("modalPrintQrSilver"));
  printModal.show();
}

async function printQr() {
  const toPrint = printRows.value
    .filter((r) => r.qty && r.qty > 0)
    .map((r) => ({
      kode: String(r.kode || ""),
      nama: String(r.nama || ""),
      kadar: String(r.kadar || ""),
      berat: String(r.berat || ""),
      qty: Number(r.qty) || 1,
    }));
  if (!toPrint.length) {
    swal("Masukkan qty > 0 pada minimal satu kode.", "warning");
    return;
  }

  isPrinting.value = true;
  try {
    const payload = {
      labels: toPrint,
    };
    if (selectedPrinter.value) {
      localStorage.setItem("printer_label", selectedPrinter.value);
    }
    const resp = await printJob("qr-sbpl", payload);
    if (resp && resp.success) {
      swal("Job QR label terkirim", "success");
      printModal.hide();
    } else {
      showError("Gagal print", resp?.error || "Gagal mencetak QR label");
    }
  } catch (e) {
    showError("Gagal print", e.message || e.toString());
  } finally {
    isPrinting.value = false;
  }
}

async function loadKodeCatalog(jenis, floorId = activeFloor.value) {
  if (!jenis) {
    kodeCatalog.value = [];
    return;
  }
  isLoadingCodes.value = true;
  try {
    kodeCatalog.value = await fetchKodesByKategori(jenis, floorId);
  } catch (e) {
    showError("Gagal memuat kode", e.message);
  } finally {
    isLoadingCodes.value = false;
  }
}

// ── Input Rows ───────────────────────────────────────────────────────────────
function defaultRow() {
  return { kode: "", nama: "", jumlah: null };
}
const inputRows = ref([defaultRow()]);
const totalJumlah = computed(() => inputRows.value.reduce((s, r) => s + (r.jumlah || 0), 0));

function onJenisChange() {
  inputRows.value = [defaultRow()];
  loadKodeCatalog(form.value.jenis, activeFloor.value);
}

function onKodeChange(row) {
  const item = kodeCatalog.value.find((c) => (c.kode || c.text) === row.kode);
  row.nama = item ? item.nama : "";
}

function addRow() {
  inputRows.value.push(defaultRow());
}
function removeRow(idx) {
  inputRows.value.splice(idx, 1);
}

// ── Simpan Data ──────────────────────────────────────────────────────────────
const isSaving = ref(false);

async function simpanData() {
  if (!form.value.tanggal || !form.value.jenis) {
    showError("Data Belum Lengkap", "Tanggal dan jenis aksesoris harus diisi.");
    return;
  }
  const validRows = inputRows.value.filter((r) => r.kode && r.jumlah > 0);
  if (!validRows.length) {
    showError("Data Kosong", "Tambahkan minimal satu baris dengan kode dan jumlah.");
    return;
  }

  const kasir = authStore.currentUser?.displayName || authStore.currentUser?.email || "-";
  const items = validRows.map((r) => ({
    kode: r.kode,
    nama: r.nama,
    jumlah: r.jumlah,
    kategori: form.value.jenis,
  }));

  isSaving.value = true;
  try {
    await addStock(items, { tanggal: form.value.tanggal, kasir });
    const affectedKodes = [...new Set(items.map((i) => i.kode).filter(Boolean))];
    await store.refreshComputedStocks(affectedKodes);
    store.notifyStockChanged(affectedKodes);
    swal(`${items.reduce((s, i) => s + i.jumlah, 0)} item berhasil ditambahkan`);
    resetForm();
    await loadHistory();
  } catch (e) {
    showError("Gagal Menyimpan", e.message);
  } finally {
    isSaving.value = false;
  }
}

function resetForm() {
  form.value = { tanggal: todayStringWITA(), jenis: "" };
  inputRows.value = [defaultRow()];
  kodeCatalog.value = [];
}

// ── Riwayat ──────────────────────────────────────────────────────────────────
const histStart = ref(todayStringWITA());
const histEnd = ref(todayStringWITA());
const history = ref([]);
const histLoading = ref(false);

async function loadHistory() {
  if (!histStart.value || !histEnd.value) {
    history.value = [];
    return;
  }
  histLoading.value = true;
  try {
    // ✅ Sama seperti tambahAksesoris.js: query by jenis equality + orderBy timestamp
    // Menggunakan composite index (jenis, timestamp) yang sudah ada — tidak perlu index baru
    // Filter tanggal dilakukan client-side (format YYYY-MM-DD → string comparison valid)
    const snap = await getDocs(
      query(
        floorCollection(db, "stokAksesorisTransaksi", activeFloor.value),
        where("jenis", "==", "tambah"),
        orderBy("timestamp", "desc"),
        limit(1000),
      ),
    );
    const start = histStart.value; // YYYY-MM-DD
    const end = histEnd.value; // YYYY-MM-DD
    history.value = snap.docs
      .map((d) => ({ id: d.id, ...d.data() }))
      .filter((d) => d.tanggal && d.tanggal >= start && d.tanggal <= end);
  } catch (e) {
    showError("Gagal memuat riwayat", e.message);
  } finally {
    histLoading.value = false;
  }
}

// ── Print Laporan ─────────────────────────────────────────────────────────────
function printLaporan() {
  if (!history.value.length) return;
  const rows = history.value
    .map(
      (h, i) => `<tr>
        <td>${i + 1}</td>
        <td>${h.tanggal}</td>
        <td>${h.kode}</td>
        <td>${h.nama || "-"}</td>
        <td style="text-align:center">${h.jumlah}</td>
      </tr>`,
    )
    .join("");
  const html = `<!DOCTYPE html><html><head><title>Laporan Penambahan Stok</title>
    <style>body{font-family:Arial,sans-serif;font-size:12px}
    table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:4px 8px}
    th{background:#f0f0f0}h3{margin-bottom:8px}</style></head>
    <body><h3>Riwayat Penambahan Stok Aksesoris</h3>
    <p>Periode: ${histStart.value} s/d ${histEnd.value}</p>
    <table><thead><tr><th>No</th><th>Tanggal</th><th>Kode Barang</th><th>Nama Barang</th><th>Jumlah</th></tr></thead>
    <tbody>${rows}</tbody></table></body></html>`;
  const win = window.open("", "_blank");
  if (!win) {
    showError("Pop-up Diblokir", "Izinkan pop-up untuk mencetak laporan.");
    return;
  }
  win.document.write(html);
  win.document.close();
  win.onload = () => {
    win.print();
  };
}

// ── Export Excel (CSV) ───────────────────────────────────────────────────────
function exportExcel() {
  if (!history.value.length) return;
  const headers = ["No", "Tanggal", "Kode Barang", "Nama Barang", "Jumlah"];
  const rows = history.value.map((h, i) => [
    i + 1,
    h.tanggal,
    h.kode,
    `"${(h.nama || "").replace(/"/g, '""')}"`,
    h.jumlah,
  ]);
  const csv = [headers, ...rows].map((r) => r.join(",")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `tambah-stok-${histStart.value}-sd-${histEnd.value}.csv`;
  link.click();
  URL.revokeObjectURL(link.href);
}

// ── Hapus Transaksi ──────────────────────────────────────────────────────────
const deleteTarget = ref(null);
const isDeleteTxSaving = ref(false);
const deleteTxAccessCode = ref("");
let deleteModal = null;

function openHapusTransaksi(h) {
  deleteTarget.value = h;
  deleteTxAccessCode.value = "";
  if (!deleteModal) deleteModal = new Modal(document.getElementById("modalHapusTransaksi"));
  deleteModal.show();
}

async function hapusTransaksi() {
  if (!deleteTxAccessCode.value) {
    swal("Kode akses wajib diisi", "warning");
    return;
  }

  isDeleteTxSaving.value = true;
  try {
    const valid = await verifyDeleteTambahBarangPassword(deleteTxAccessCode.value);
    if (!valid) {
      swal("Kode akses salah", "error");
      return;
    }

    await runTransaction(db, async (txn) => {
      const txRef = floorDoc(db, "stokAksesorisTransaksi", deleteTarget.value.id, activeFloor.value);
      const stockRef = floorDoc(db, "stokAksesoris", deleteTarget.value.kode, activeFloor.value);
      const [txSnap, stockSnap] = await Promise.all([txn.get(txRef), txn.get(stockRef)]);
      if (!txSnap.exists()) throw new Error("Transaksi tidak ditemukan");
      if (stockSnap.exists()) {
        txn.update(stockRef, { stok: increment(-deleteTarget.value.jumlah), updatedAt: serverTimestamp() });
      }
      txn.delete(txRef);
    });
    deleteModal.hide();
    swal("Transaksi berhasil dihapus");
    await loadHistory();
  } catch (e) {
    showError("Gagal menghapus transaksi", e.message);
  } finally {
    isDeleteTxSaving.value = false;
  }
}

// ── Kelola Kode ──────────────────────────────────────────────────────────────
const activeKodeTab = ref("kotak");
const kodeList = ref([]);
const isLoadingKode = ref(false);
const kodeSearch = ref("");

const filteredKodeList = computed(() => {
  const q = kodeSearch.value.toLowerCase();
  if (!q) return kodeList.value;
  return kodeList.value.filter(
    (k) => (k.kode || k.text || "").toLowerCase().includes(q) || (k.nama || "").toLowerCase().includes(q),
  );
});

let kelolaKodeModal = null;

function openKelolaKode() {
  if (!kelolaKodeModal) kelolaKodeModal = new Modal(document.getElementById("modalKelolaKode"));
  kelolaKodeModal.show();
  loadKodeBarang(activeKodeTab.value);
}

async function onKodeTabChange(tab) {
  activeKodeTab.value = tab;
  kodeSearch.value = "";
  await loadKodeBarang(tab);
}

async function loadKodeBarang(kategori) {
  isLoadingKode.value = true;
  try {
    kodeList.value = await fetchKodesByKategori(kategori, activeFloor.value);
  } catch (e) {
    showError("Gagal memuat kode", e.message);
  } finally {
    isLoadingKode.value = false;
  }
}

// ── Form Kode (Tambah / Edit) & Camera ───────────────────────────────────────
const kodeFormMode = ref("add");
const kodeForm = ref({ id: null, kode: "", nama: "", kadar: "", berat: "", harga: "", foto: "" });
const isKodeSaving = ref(false);
const isUploadingFoto = ref(false);
const photoInput = ref(null);
const isCameraActive = ref(false);
const videoElement = ref(null);
let mediaStream = null;
let formKodeModal = null;

function setupStackedModal(modalEl, parentModalId = "modalKelolaKode") {
  if (!modalEl || modalEl.dataset.stackedSetup) return;
  modalEl.dataset.stackedSetup = "true";

  modalEl.addEventListener("show.bs.modal", () => {
    setTimeout(() => {
      const backdrops = document.querySelectorAll(".modal-backdrop");
      if (backdrops.length > 1) {
        backdrops[backdrops.length - 1].style.zIndex = "1060";
      }
    }, 10);
  });

  modalEl.addEventListener("hidden.bs.modal", () => {
    stopCamera();
    const parentEl = document.getElementById(parentModalId);
    if (parentEl && parentEl.classList.contains("show")) {
      document.body.classList.add("modal-open");
    }
  });
}

async function startCamera() {
  try {
    isCameraActive.value = true;
    await nextTick();
    mediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment", width: { ideal: 1280 }, height: { ideal: 720 } },
    });
    if (videoElement.value) {
      videoElement.value.srcObject = mediaStream;
    }
  } catch (err) {
    isCameraActive.value = false;
    showError("Gagal Mengakses Kamera", err.message || "Pastikan izin akses kamera diberikan pada browser.");
  }
}

function stopCamera() {
  if (mediaStream) {
    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
  }
  isCameraActive.value = false;
}

function toggleCamera() {
  if (isCameraActive.value) {
    stopCamera();
  } else {
    startCamera();
  }
}

function triggerFileInput() {
  stopCamera();
  if (photoInput.value) {
    photoInput.value.click();
  }
}

async function captureCameraPhoto() {
  if (!videoElement.value || !mediaStream) return;
  isUploadingFoto.value = true;
  try {
    const video = videoElement.value;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Gagal menginisialisasi canvas");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
      if (!blob) {
        showError("Gagal Mengambil Foto", "Gambar tidak valid");
        isUploadingFoto.value = false;
        return;
      }
      try {
        const file = new File([blob], `camera_${Date.now()}.jpg`, { type: "image/jpeg" });
        const compressedBlob = await compressImage(file);
        const kodeClean = (kodeForm.value.kode || "item_" + Date.now()).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
        const filename = `${kodeClean}_${Date.now()}.jpg`;
        const path = scopeStoragePath(`kode-aksesoris/${activeKodeTab.value}/${filename}`, activeFloor.value);
        const fileRef = storageRef(storage, path);
        await uploadBytes(fileRef, compressedBlob, { contentType: "image/jpeg" });
        const downloadUrl = await getDownloadURL(fileRef);
        kodeForm.value.foto = downloadUrl;
        stopCamera();
      } catch (uploadErr) {
        showError("Gagal Mengunggah Foto Kamera", uploadErr.message || uploadErr.toString());
      } finally {
        isUploadingFoto.value = false;
      }
    }, "image/jpeg", 0.85);
  } catch (err) {
    showError("Gagal Mengambil Foto", err.message || err.toString());
    isUploadingFoto.value = false;
  }
}

function compressImage(file, maxWidth = 600, maxHeight = 600, quality = 0.8) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reject;
    reader.onload = (e) => {
      const img = new Image();
      img.onerror = reject;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          if (width / height > maxWidth / maxHeight) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => resolve(blob), "image/jpeg", quality);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleFotoFileChange(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  if (!file.type.startsWith("image/")) {
    swal("File harus berupa gambar (JPG, PNG, WEBP)", "warning");
    return;
  }
  isUploadingFoto.value = true;
  try {
    const compressedBlob = await compressImage(file);
    const kodeClean = (kodeForm.value.kode || "item_" + Date.now()).trim().toUpperCase().replace(/[^A-Z0-9_-]/g, "_");
    const filename = `${kodeClean}_${Date.now()}.jpg`;
    const path = scopeStoragePath(`kode-aksesoris/${activeKodeTab.value}/${filename}`, activeFloor.value);
    const fileRef = storageRef(storage, path);
    await uploadBytes(fileRef, compressedBlob, { contentType: "image/jpeg" });
    const downloadUrl = await getDownloadURL(fileRef);
    kodeForm.value.foto = downloadUrl;
  } catch (err) {
    showError("Gagal mengunggah foto", err.message || err.toString());
  } finally {
    isUploadingFoto.value = false;
    if (e.target) e.target.value = "";
  }
}

function buildStokKodeData(data) {
  const isSilver = activeKodeTab.value === "silver";
  const isKotak = activeKodeTab.value === "kotak";
  return {
    kode: data.text,
    nama: data.nama,
    kategori: activeKodeTab.value,
    kadar: isSilver ? data.kadar || null : null,
    berat: isSilver ? data.berat || null : null,
    harga: isKotak ? data.harga || null : null,
    foto: data.foto || null,
    isActive: true,
    updatedAt: serverTimestamp(),
  };
}

function openTambahKode() {
  stopCamera();
  kodeFormMode.value = "add";
  kodeForm.value = { id: null, kode: "", nama: "", kadar: "", berat: "", harga: "", foto: "" };
  const modalEl = document.getElementById("modalFormKode");
  if (modalEl) setupStackedModal(modalEl, "modalKelolaKode");
  if (!formKodeModal) formKodeModal = Modal.getOrCreateInstance(modalEl);
  formKodeModal.show();
}

function openEditKode(k) {
  stopCamera();
  kodeFormMode.value = "edit";
  kodeForm.value = {
    id: k.id,
    kode: k.kode || k.text || "",
    nama: k.nama || "",
    kadar: k.kadar || "",
    berat: k.berat || "",
    harga: k.harga || "",
    foto: k.foto || "",
  };
  const modalEl = document.getElementById("modalFormKode");
  if (modalEl) setupStackedModal(modalEl, "modalKelolaKode");
  if (!formKodeModal) formKodeModal = Modal.getOrCreateInstance(modalEl);
  formKodeModal.show();
}

async function simpanKode() {
  if (!kodeForm.value.kode.trim() || !kodeForm.value.nama.trim()) {
    showError("Data Tidak Lengkap", "Kode dan nama barang harus diisi.");
    return;
  }
  isKodeSaving.value = true;
  try {
    const data = {
      text: kodeForm.value.kode.trim().toUpperCase(),
      nama: kodeForm.value.nama.trim(),
      foto: kodeForm.value.foto || null,
      ...(activeKodeTab.value === "silver" ? { kadar: kodeForm.value.kadar, berat: kodeForm.value.berat } : {}),
      ...(activeKodeTab.value === "kotak" ? { harga: kodeForm.value.harga } : {}),
    };
    const stokRef = floorDoc(db, "stokAksesoris", data.text, activeFloor.value);
    const stokData = buildStokKodeData(data);
    if (kodeFormMode.value === "add") {
      const kodeRef = doc(floorSubCollection(db, "kodeAksesoris", "kategori", activeKodeTab.value, activeFloor.value));
      await runTransaction(db, async (txn) => {
        const stokSnap = await txn.get(stokRef);
        txn.set(kodeRef, data);
        if (stokSnap.exists()) {
          txn.update(stokRef, stokData);
        } else {
          txn.set(stokRef, {
            ...stokData,
            stok: 0,
            createdAt: serverTimestamp(),
          });
        }
      });
    } else {
      const { text: _text, ...updateData } = data;
      const kodeRef = doc(
        db,
        ...floorSegmentsWithFloorId(
          activeFloor.value,
          "kodeAksesoris",
          "kategori",
          activeKodeTab.value,
          kodeForm.value.id,
        ),
      );
      await runTransaction(db, async (txn) => {
        const stokSnap = await txn.get(stokRef);
        txn.update(kodeRef, updateData);
        if (stokSnap.exists()) {
          txn.update(stokRef, stokData);
        } else {
          txn.set(stokRef, {
            ...stokData,
            stok: 0,
            createdAt: serverTimestamp(),
          });
        }
      });
    }
    stopCamera();
    formKodeModal.hide();
    swal("Kode berhasil disimpan");
    await loadKodeBarang(activeKodeTab.value);
    if (form.value.jenis === activeKodeTab.value) {
      await loadKodeCatalog(activeKodeTab.value);
    }
  } catch (e) {
    showError("Gagal menyimpan kode", e.message);
  } finally {
    isKodeSaving.value = false;
  }
}

// ── Hapus Kode ────────────────────────────────────────────────────────────────
const deleteKodeTarget = ref(null);
const isKodeDeleting = ref(false);
let deleteKodeModal = null;

function openHapusKode(k) {
  deleteKodeTarget.value = k;
  const modalEl = document.getElementById("modalHapusKode");
  if (modalEl) setupStackedModal(modalEl, "modalKelolaKode");
  if (!deleteKodeModal) deleteKodeModal = Modal.getOrCreateInstance(modalEl);
  deleteKodeModal.show();
}

async function hapusKode() {
  isKodeDeleting.value = true;
  try {
    const kodeText = String(deleteKodeTarget.value?.kode || deleteKodeTarget.value?.text || "")
      .trim()
      .toUpperCase();
    const kodeRef = doc(
      db,
      ...floorSegmentsWithFloorId(
        activeFloor.value,
        "kodeAksesoris",
        "kategori",
        activeKodeTab.value,
        deleteKodeTarget.value.id,
      ),
    );
    const stokRef = kodeText ? floorDoc(db, "stokAksesoris", kodeText, activeFloor.value) : null;
    await runTransaction(db, async (txn) => {
      txn.delete(kodeRef);
      if (stokRef) txn.delete(stokRef);
    });
    deleteKodeModal.hide();
    swal("Kode berhasil dihapus");
    await loadKodeBarang(activeKodeTab.value);
    if (form.value.jenis === activeKodeTab.value) {
      await loadKodeCatalog(activeKodeTab.value);
    }
  } catch (e) {
    showError("Gagal menghapus kode", e.message);
  } finally {
    isKodeDeleting.value = false;
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────
onMounted(async () => {
  await loadPrinters();
  await loadHistory();
});
</script>
