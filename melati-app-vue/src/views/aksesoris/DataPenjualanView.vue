<template>
  <div class="container-fluid py-3">
    <!-- Page Header -->
    <div class="page-header mb-3">
      <h1>
        <i class="bi bi-list-ul me-2 text-dark"></i>
        Data Penjualan
      </h1>
      <nav aria-label="breadcrumb">
        <ol class="breadcrumb mb-0">
          <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
          <li class="breadcrumb-item"><router-link to="/aksesoris/penjualan">Aksesoris</router-link></li>
          <li class="breadcrumb-item active" aria-current="page">Data Penjualan</li>
        </ol>
      </nav>
    </div>

    <div class="card border-0 shadow-sm mb-3">
      <div class="card-header">
        <h2>
          <i class="fas fa-filter me-2"></i>
          Filter Laporan
        </h2>
      </div>
      <div class="card-body">
        <div class="d-flex justify-content-start">
          <div class="d-flex gap-2 align-items-center flex-wrap">
            <input v-model="filterDate" type="date" class="form-control form-control-sm" style="width: 160px" />
            <select v-model="filterJenis" class="form-select form-select-sm" style="width: 150px">
              <option value="">Semua Jenis</option>
              <option value="aksesoris">Aksesoris</option>
              <option value="kotak">Kotak</option>
              <option v-if="!isL2Floor" value="silver">Silver</option>
              <option value="manual">Manual</option>
            </select>
            <select v-model="filterSales" class="form-select form-select-sm" style="width: 150px">
              <option value="">Semua Sales</option>
              <option v-for="s in salesOptions" :key="s" :value="s">{{ s }}</option>
            </select>
            <button @click="loadData" class="btn btn-tampilkan btn-sm">
              <i class="bi bi-search me-1"></i>
              Tampilkan
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- Summary cards -->
    <div v-if="hasLoaded" class="row g-3 mb-3">
      <div :class="isL2Floor ? 'col-6 col-md-4' : 'col-6 col-md-3'">
        <div class="card border-0 shadow-sm text-center py-3">
          <div class="h4 fw-bold text-primary mb-0">{{ visibleTransactions.length }}</div>
          <div class="small text-muted mt-1">Total Transaksi</div>
        </div>
      </div>
      <div :class="isL2Floor ? 'col-6 col-md-4' : 'col-6 col-md-3'">
        <div class="card border-0 shadow-sm text-center py-3">
          <div class="h5 fw-bold text-success mb-0">{{ formatCurrency(totalPendapatan) }}</div>
          <div class="small text-muted mt-1">Total Pendapatan</div>
        </div>
      </div>
      <div :class="isL2Floor ? 'col-6 col-md-4' : 'col-6 col-md-3'">
        <div class="card border-0 shadow-sm text-center py-3">
          <div class="h4 fw-bold text-warning mb-0">{{ totalItem }}</div>
          <div class="small text-muted mt-1">Total Item</div>
        </div>
      </div>
      <div v-if="!isL2Floor" class="col-6 col-md-3">
        <div class="card border-0 shadow-sm text-center py-3">
          <div class="h5 fw-bold text-info mb-0">
            {{ formatCurrency(silverStats.totalHarga) }} / {{ silverStats.totalBerat }} gr
          </div>
          <div class="small text-muted mt-1">Penjualan Silver</div>
        </div>
      </div>
    </div>

    <!-- Filter row -->
    <div class="d-flex gap-2 mb-3 flex-wrap align-items-center"></div>

    <!-- Table -->
    <div class="card border-0 shadow-sm">
      <div
        class="card-header bg-white border-bottom d-flex justify-content-between align-items-center py-2 flex-wrap gap-2"
      >
        <span class="fw-semibold small">
          <i class="bi bi-table me-1"></i>
          Daftar Transaksi
        </span>
        <div class="d-flex gap-2 align-items-center">
          <div class="input-group input-group-sm" style="width: 200px">
            <span class="input-group-text bg-white"><i class="bi bi-search"></i></span>
            <input
              v-model="searchText"
              type="search"
              class="form-control"
              placeholder="Cari..."
              name="transaction-search"
              autocomplete="off"
              autocapitalize="off"
              autocorrect="off"
              spellcheck="false"
              data-lpignore="true"
              data-1p-ignore="true"
              :readonly="searchInputLocked"
              @focus="unlockSearchInput"
              @mousedown="unlockSearchInput"
              @touchstart="unlockSearchInput"
            />
          </div>
        </div>
      </div>
      <div class="card-body p-0">
        <div v-if="store.isLoading" class="text-center py-5">
          <div class="spinner-border text-primary"></div>
        </div>
        <div v-else-if="!hasLoaded" class="text-center py-5 text-muted">
          <i class="bi bi-search display-4 d-block mb-2 opacity-25"></i>
          Klik tombol Tampilkan untuk memuat data
        </div>
        <div v-else-if="!flattenedRows.length" class="text-center py-5 text-muted">
          <i class="bi bi-inbox display-4 d-block mb-2 opacity-25"></i>
          Belum ada data transaksi
        </div>
        <div v-else class="table-responsive">
          <table class="table table-sm table-hover table-bordered mb-0">
            <thead class="table-primary sticky-top">
              <tr>
                <th class="text-center" style="width: 40px">No</th>
                <th>Tanggal</th>
                <th>Jam</th>
                <th class="text-center">Sales</th>
                <th class="text-center">Jenis</th>
                <th>Kode</th>
                <th>Nama Barang</th>
                <th class="text-center">Pcs</th>
                <th class="text-center">Gr</th>
                <th class="text-center">Kadar</th>
                <th class="text-end">Harga</th>
                <th class="text-center" style="width: 100px">Status</th>
                <th>Keterangan</th>
                <th class="text-center" style="width: 90px">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in paginatedRows" :key="`${row.trx.id}-${idx}`">
                <td class="text-center text-muted small">{{ (currentPage - 1) * pageSize + idx + 1 }}</td>
                <td class="small">{{ displayTanggal(row.trx) }}</td>
                <td class="small text-muted">{{ displayJam(row.trx) }}</td>
                <td class="text-center small">{{ row.trx.salesName || "—" }}</td>
                <td class="text-center small">{{ formatJenisPenjualan(row.trx) }}</td>
                <td class="small">
                  {{ row.item ? row.item.kodeText || row.item.kode || "—" : "—" }}
                </td>
                <td class="small">{{ row.item ? row.item.namaBarang || row.item.nama || "—" : "—" }}</td>
                <td class="text-center small">{{ row.item ? (row.item.qty ?? row.item.jumlah ?? 1) : "—" }}</td>
                <td class="text-center small">{{ row.item ? (row.item.totalBerat ?? row.item.berat ?? "—") : "—" }}</td>
                <td class="text-center small">{{ row.item ? row.item.kadar || "—" : "—" }}</td>
                <td class="text-end small fw-semibold">
                  {{
                    formatCurrency(
                      row.item ? (row.item.subtotal ?? row.item.totalHarga ?? row.item.harga ?? 0) : row.trx.totalHarga,
                    )
                  }}
                </td>
                <td class="text-center small">
                  <span class="badge" :class="statusClass(getStatusText(row.trx))">
                    <template v-if="getStatusInfo(row.trx).line2">
                      <div>{{ getStatusInfo(row.trx).line1 }}</div>
                      <div>{{ getStatusInfo(row.trx).line2 }}</div>
                    </template>
                    <template v-else>
                      {{ getStatusInfo(row.trx).line1 }}
                    </template>
                  </span>
                </td>
                <td class="small text-muted" style="max-width: 120px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" :title="row.item ? row.item.keterangan : row.trx.keterangan">
                  <div class="d-flex align-items-center justify-content-between gap-2">
                    <span class="text-truncate" style="flex: 1;">{{ row.item ? row.item.keterangan || "—" : row.trx.keterangan || "—" }}</span>
                    <!-- Photo trigger button -->
                    <template v-if="(row.trx.jenisPenjualan === 'manual' || row.item?.foto) && row.item">
                      <button 
                        @click="openDirectPhotoModal(row.trx, row.item)"
                        type="button"
                        class="btn btn-outline-secondary btn-xs py-0 px-1 d-inline-flex align-items-center gap-1"
                        style="font-size: 0.70rem; white-space: nowrap; flex-shrink: 0;"
                      >
                        <i :class="row.item.foto ? 'bi bi-image text-success' : 'bi bi-camera text-primary'"></i>
                        <span>Foto</span>
                      </button>
                    </template>
                  </div>
                </td>
                <td class="text-center small">
                  <button
                    @click="openPrintChoice(row.trx)"
                    :disabled="isPrinting"
                    class="btn btn-sm btn-warning py-0 px-1 me-1"
                    title="Cetak Ulang"
                  >
                    <span v-if="isPrinting && printingTransactionId === row.trx.id" class="spinner-border spinner-border-sm"></span>
                    <i v-else class="bi bi-printer"></i>
                  </button>
                  <button @click="openEditVerify(row.trx)" class="btn btn-sm btn-primary py-0 px-1 me-1" title="Edit">
                    <i class="bi bi-pencil small"></i>
                  </button>
                  <button @click="confirmDelete(row.trx)" class="btn btn-sm btn-danger py-0 px-1" title="Hapus">
                    <i class="bi bi-trash3 small"></i>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
      <!-- Footer: pagination + load more -->
      <div class="card-footer bg-white d-flex align-items-center justify-content-between flex-wrap gap-2 py-2">
        <div class="d-flex align-items-center gap-1">
          <span class="small text-muted">Tampil</span>
          <select v-model="pageSize" class="form-select form-select-sm" style="width: 72px">
            <option :value="25">25</option>
            <option :value="50">50</option>
            <option :value="100">100</option>
          </select>
          <template v-if="flattenedRows.length">
            {{ (currentPage - 1) * pageSize + 1 }}–{{ Math.min(currentPage * pageSize, flattenedRows.length) }} dari
            {{ flattenedRows.length }}
          </template>
        </div>
        <nav v-if="totalPages > 1">
          <ul class="pagination pagination-sm mb-0">
            <li class="page-item" :class="{ disabled: currentPage === 1 }">
              <button class="page-link" @click="currentPage--">‹</button>
            </li>
            <li
              v-for="p in visiblePages"
              :key="p"
              class="page-item"
              :class="{ active: p === currentPage, disabled: p === '...' }"
            >
              <button class="page-link" @click="typeof p === 'number' && (currentPage = p)">{{ p }}</button>
            </li>
            <li class="page-item" :class="{ disabled: currentPage === totalPages }">
              <button class="page-link" @click="currentPage++">›</button>
            </li>
          </ul>
        </nav>
        <button
          v-if="hasLoaded && store.hasMoreTransactions"
          @click="loadMore"
          :disabled="store.isLoading"
          class="btn btn-outline-primary btn-sm"
        >
          <span v-if="store.isLoading" class="spinner-border spinner-border-sm me-1"></span>
          Muat Lebih Banyak
        </button>
      </div>
    </div>

    <!-- Delete confirmation modal -->
    <AppModal v-model="showDeleteModal" title="Hapus Transaksi" size="md">
      <template #default>
        <p class="mb-1">Hapus transaksi ini?</p>
        <p class="text-muted small">Stok barang akan dikembalikan secara otomatis.</p>
        <p v-if="deleteTarget" class="fw-semibold">
          {{ deleteTarget.tanggal }} / {{ deleteTarget.salesName }} / {{ formatCurrency(deleteTarget.totalHarga) }}
        </p>
        <div v-if="deleteTarget" class="alert alert-info small py-2 mb-3">
          <i class="bi bi-info-circle me-1"></i>
          <template v-if="getRestorableItems(deleteTarget).length > 0">
            <strong>{{ getRestorableItems(deleteTarget).length }} item</strong>
            akan dikembalikan ke stok.
          </template>
          <template v-else>Stok tidak dapat dikembalikan (penjualan manual tanpa kode lock).</template>
        </div>
        <div class="mb-3">
          <div class="d-flex justify-content-between align-items-center mb-1">
            <label class="form-label small fw-semibold mb-0">
              Nama Kasir
              <span class="text-danger">*</span>
            </label>
            <button
              v-if="isSupervisor"
              type="button"
              @click="showKasirCrud = !showKasirCrud"
              class="btn btn-outline-secondary py-0 px-2"
              style="font-size: 0.75rem"
            >
              <i class="bi bi-pencil-square me-1"></i>
              {{ showKasirCrud ? "Tutup Kelola" : "Kelola Kasir" }}
            </button>
          </div>
          <select v-model="deleteKasir" class="form-select form-select-sm" :disabled="isLoadingKasirList">
            <option value="">{{ isLoadingKasirList ? "Memuat daftar kasir..." : "-- Pilih Nama Kasir --" }}</option>
            <option v-for="k in kasirList" :key="k" :value="k">{{ k }}</option>
          </select>

          <div v-if="isSupervisor && showKasirCrud" class="border rounded bg-light p-2 mt-2">
            <div class="small fw-semibold mb-2">Kelola Daftar Kasir</div>
            <div class="input-group input-group-sm mb-2">
              <input
                v-model="newKasirName"
                type="text"
                class="form-control"
                placeholder="Tambah nama kasir baru..."
                :disabled="isSavingKasirList"
                @keyup.enter="addKasirItem"
              />
              <button
                type="button"
                @click="addKasirItem"
                :disabled="isSavingKasirList || !newKasirName.trim()"
                class="btn btn-primary"
              >
                <i class="bi bi-plus-lg"></i>
                Tambah
              </button>
            </div>
            <div class="d-flex flex-column gap-1" style="max-height: 170px; overflow-y: auto">
              <div
                v-for="(k, idx) in kasirList"
                :key="k"
                class="d-flex align-items-center justify-content-between gap-1 bg-white border rounded px-2 py-1"
              >
                <template v-if="editingKasirIndex === idx">
                  <input
                    v-model="editingKasirName"
                    type="text"
                    class="form-control form-control-sm"
                    :disabled="isSavingKasirList"
                    @keyup.enter="saveEditKasir(idx)"
                    @keyup.escape="cancelEditKasir"
                  />
                  <button
                    type="button"
                    @click="saveEditKasir(idx)"
                    :disabled="isSavingKasirList"
                    class="btn btn-sm btn-success py-0 px-2"
                    title="Simpan"
                  >
                    <i class="bi bi-check-lg"></i>
                  </button>
                  <button
                    type="button"
                    @click="cancelEditKasir"
                    :disabled="isSavingKasirList"
                    class="btn btn-sm btn-secondary py-0 px-2"
                    title="Batal"
                  >
                    <i class="bi bi-x-lg"></i>
                  </button>
                </template>
                <template v-else>
                  <span class="small fw-semibold text-truncate">{{ k }}</span>
                  <div class="d-flex gap-1 flex-shrink-0">
                    <button
                      type="button"
                      @click="startEditKasir(idx, k)"
                      :disabled="isSavingKasirList"
                      class="btn btn-sm btn-outline-primary py-0 px-1"
                      title="Edit"
                    >
                      <i class="bi bi-pencil small"></i>
                    </button>
                    <button
                      type="button"
                      @click="removeKasirItem(idx)"
                      :disabled="isSavingKasirList"
                      class="btn btn-sm btn-outline-danger py-0 px-1"
                      title="Hapus"
                    >
                      <i class="bi bi-trash3 small"></i>
                    </button>
                  </div>
                </template>
              </div>
            </div>
          </div>
        </div>
        <div class="mb-3">
          <label class="form-label small fw-semibold">
            Alasan Hapus Nota
            <span class="text-danger">*</span>
          </label>
          <textarea
            v-model="deleteReason"
            class="form-control form-control-sm"
            rows="2"
            placeholder="Wajib diisi: jelaskan alasan penghapusan nota..."
          ></textarea>
        </div>
        <div class="mt-3">
          <label class="form-label small fw-semibold">
            Password
            <span class="text-danger">*</span>
          </label>
          <input
            v-model="supervisorPass"
            type="password"
            class="form-control form-control-sm"
            placeholder="Masukkan password"
            @keyup.enter="executeDelete"
          />
        </div>
      </template>
      <template #footer>
        <button @click="showDeleteModal = false" class="btn btn-secondary btn-sm me-2">Batal</button>
        <button @click="executeDelete" :disabled="isDeleting" class="btn btn-danger btn-sm">
          <span v-if="isDeleting" class="spinner-border spinner-border-sm me-1"></span>
          Hapus
        </button>
      </template>
    </AppModal>

    <!-- Edit verify modal -->
    <AppModal v-model="showEditVerifyModal" title="Verifikasi Akses Edit" size="md">
      <template #default>
        <div class="mb-3">
          <label class="form-label small fw-semibold">
            Kode Akses Edit
            <span class="text-danger">*</span>
          </label>
          <input
            v-model="editVerifyPass"
            type="password"
            class="form-control form-control-sm"
            placeholder="Masukkan kode akses"
            @keyup.enter="verifyAndOpenEdit"
          />
          <div class="form-text small">Masukkan kode akses untuk mengedit data transaksi penjualan.</div>
        </div>
      </template>
      <template #footer>
        <button @click="showEditVerifyModal = false" class="btn btn-secondary btn-sm me-2">Batal</button>
        <button @click="verifyAndOpenEdit" :disabled="isVerifyingEdit" class="btn btn-primary btn-sm">
          <span v-if="isVerifyingEdit" class="spinner-border spinner-border-sm me-1"></span>
          Verifikasi
        </button>
      </template>
    </AppModal>

    <!-- Edit modal -->
    <AppModal v-model="showEditModal" title="Edit Transaksi" size="lg">
      <template #default>
        <div v-if="editTarget">
          <div class="alert alert-info small py-2 mb-3">
            <i class="bi bi-info-circle me-1"></i>
            Jenis penjualan selain manual hanya bisa edit nama customer, nomor tlp, dan harga.
          </div>
          <div class="row g-2 mb-3">
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Sales</label>
              <input v-model="editForm.salesName" type="text" class="form-control form-control-sm" readonly />
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Nama Customer</label>
              <input v-model="editForm.customerName" type="text" class="form-control form-control-sm" />
            </div>
            <div class="col-md-4">
              <label class="form-label small fw-semibold">Nomor Customer</label>
              <input v-model="editForm.customerPhone" type="text" class="form-control form-control-sm" />
            </div>
          </div>

          <!-- Items editing -->
          <div v-for="(item, i) in editItems" :key="i" class="border rounded p-3 mb-3">
            <div class="fw-semibold small mb-2 text-secondary">Item {{ i + 1 }}</div>
            <div class="row g-2">
              <!-- Kode -->
              <div class="col-md-1">
                <label class="form-label small">Kode</label>
                <input
                  v-model="item.kode"
                  type="text"
                  class="form-control form-control-sm"
                  :readonly="!isManualEdit"
                />
              </div>
              <div class="col-md-5">
                <label class="form-label small">Nama Barang</label>
                <input v-model="item.namaBarang" type="text" class="form-control form-control-sm" :readonly="!isManualEdit" />
              </div>
              <!-- Kode Lock (manual only) -->
              <div v-if="editTarget.jenisPenjualan === 'manual'" class="col-md-2">
                <label class="form-label small">Kode Lock</label>
                <input :value="item.kodeLock" type="text" class="form-control form-control-sm" readonly />
              </div>
              <!-- Qty -->
              <div class="col-md-1">
                <label class="form-label small">Jml</label>
                <input v-model.number="item.qty" type="number" min="1" class="form-control form-control-sm" :readonly="!isManualEdit" />
              </div>
              <div class="col-md-1">
                <label class="form-label small">Kadar</label>
                <input v-model="item.kadar" type="text" class="form-control form-control-sm" :readonly="!isManualEdit" />
              </div>
              <div class="col-md-2">
                <label class="form-label small">Berat</label>
                <input v-model="item.berat" type="text" class="form-control form-control-sm" :readonly="!isManualEdit" />
              </div>
              <div class="col-md-2">
                <label class="form-label small">Harga / Subtotal</label>
                <input
                  :value="formatCurrency(item.subtotal)"
                  @change="onItemHargaChange($event, i)"
                  type="text"
                  class="form-control form-control-sm text-end"
                />
              </div>
              <!-- Keterangan (manual only) -->
              <div v-if="editTarget.jenisPenjualan === 'manual'" class="col-md-10">
                <label class="form-label small">Keterangan</label>
                <input v-model="item.keterangan" class="form-control form-control-sm" rows="2"></input>
              </div>
            </div>
          </div>

          <!-- Total recalculated -->
          <div class="text-end fw-semibold">
            Total:
            <span class="text-primary">{{ formatCurrency(editTotalHarga) }}</span>
          </div>
        </div>
      </template>
      <template #footer>
        <button @click="showEditModal = false" class="btn btn-secondary btn-sm me-2">Batal</button>
        <button @click="saveEdit" :disabled="isSavingEdit" class="btn btn-primary btn-sm">
          <span v-if="isSavingEdit" class="spinner-border spinner-border-sm me-1"></span>
          Simpan
        </button>
      </template>
    </AppModal>

    <!-- -- Direct Photo Modal (View, Capture, Override) -- -->
    <AppModal v-model="showDirectPhotoModal" title="Foto Barang" size="sm" :closable="!isUploadingFotoDirect && !isSavingDirectPhoto">
      <template #default>
        <div class="p-3 text-center">
          
          <!-- State 1: Camera Active -->
          <div v-if="isDirectCameraActive" class="w-100">
            <div class="position-relative border rounded-3 bg-dark shadow-sm overflow-hidden mb-3 mx-auto" style="aspect-ratio: 1/1; max-width: 240px;">
              <video ref="directVideoElement" autoplay playsinline style="width: 100%; height: 100%; object-fit: cover;"></video>
              <div v-if="isUploadingFotoDirect" class="position-absolute top-0 start-0 w-100 h-100 d-flex flex-column align-items-center justify-content-center bg-black bg-opacity-60 text-white">
                <span class="spinner-border spinner-border-sm mb-2 text-light" role="status"></span>
                <span class="small fw-semibold">Mengunggah...</span>
              </div>
            </div>
            
            <div class="d-flex justify-content-center gap-2">
              <button type="button" @click="stopDirectCamera" class="btn btn-sm btn-outline-secondary px-3" :disabled="isUploadingFotoDirect">
                Batal
              </button>
              <button type="button" @click="captureDirectPhoto" class="btn btn-sm btn-primary px-3" :disabled="isUploadingFotoDirect">
                <i class="bi bi-camera me-1"></i> Ambil
              </button>
            </div>
          </div>
          
          <!-- State 2: Normal Image Display -->
          <div v-else class="w-100">
            <div class="mb-3 position-relative d-inline-block shadow-sm rounded-3 border bg-light overflow-hidden" style="width: 200px; height: 200px;">
              <img v-if="directPhotoUrl" :src="directPhotoUrl" style="width: 100%; height: 100%; object-fit: cover;" class="d-block" />
              <div v-else class="w-100 h-100 d-flex flex-column align-items-center justify-content-center text-muted">
                <i class="bi bi-image display-5 mb-2 opacity-55"></i>
                <span class="small opacity-75">Belum ada foto</span>
              </div>
              
              <!-- Trash button if photo exists -->
              <button v-if="directPhotoUrl" type="button" @click="deleteDirectPhoto" class="btn btn-danger btn-sm position-absolute top-0 end-0 m-2 p-0 d-flex align-items-center justify-content-center rounded-circle shadow-sm" style="width: 28px; height: 28px;" title="Hapus Foto">
                <i class="bi bi-trash-fill text-white" style="font-size: 0.85rem;"></i>
              </button>
            </div>
            
            <div class="d-flex justify-content-center gap-2 mt-2">
              <button type="button" @click="startDirectCamera" class="btn btn-sm btn-outline-primary px-3">
                <i class="bi bi-camera-fill me-1"></i> {{ directPhotoUrl ? 'Ubah Foto' : 'Ambil Foto' }}
              </button>
              <button type="button" @click="saveDirectPhoto" :disabled="isSavingDirectPhoto" class="btn btn-sm btn-success px-3">
                <span v-if="isSavingDirectPhoto" class="spinner-border spinner-border-sm me-1"></span>
                <i v-else class="bi bi-check-circle me-1"></i> Simpan
              </button>
            </div>
          </div>
          
        </div>
      </template>
    </AppModal>

    <!-- Print choice modal -->
    <AppModal v-model="showPrintChoiceModal" title="Cetak Ulang Transaksi" size="sm">
      <template #default>
        <p class="text-muted small mb-3">Pilih jenis cetakan:</p>
        <div class="d-grid gap-2">
          <button @click="doPrint('receipt')" :disabled="isPrinting" class="btn btn-primary">
            <span v-if="isPrinting && printingType === 'receipt'" class="spinner-border spinner-border-sm me-2"></span>
            <i v-else class="bi bi-receipt me-2"></i>
            Struk Kasir
          </button>
          <button @click="doPrint('invoice')" :disabled="isPrinting" class="btn btn-success">
            <span v-if="isPrinting && printingType === 'invoice'" class="spinner-border spinner-border-sm me-2"></span>
            <i v-else class="bi bi-file-earmark-text me-2"></i>
            Invoice Customer
          </button>
        </div>
      </template>
      <template #footer>
        <button @click="showPrintChoiceModal = false" :disabled="isPrinting" class="btn btn-secondary btn-sm">Tutup</button>
      </template>
    </AppModal>

    <!-- Print offline modal -->
    <PrintFailedModal
      v-model="showPrintOfflineModal"
      failed-title="Gagal Cetak Invoice / Struk"
      :message="printOfflineMessage"
      :retrying="isPrinting"
      @retry="retryPrint"
    />
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, nextTick } from "vue";
import { useAccessoriesStore } from "@/stores/accessories";
import { useAuthStore } from "@/stores/auth";
import { useAlert } from "@/composables/useAlert";
import AppModal from "@/components/common/AppModal.vue";
import PrintFailedModal from "@/components/common/PrintFailedModal.vue";
import { getSafeAmount, resolveReprintReceiptPayment } from "@/utils/print-payment";
import { printJob } from "@/utils/printHelper";
import { storage } from "@/config/firebase";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { scopeStoragePath } from "@/services/floor-scope";
import { DEFAULT_KASIR_HAPUS_LIST, fetchKasirHapusList, saveKasirHapusList } from "@/services/stock-service";
import Swal from "sweetalert2";

const store = useAccessoriesStore();
const authStore = useAuthStore();
const activeFloor = computed(() => authStore.activeFloor || "L1");
const isL2Floor = computed(() => String(activeFloor.value || "").toUpperCase() === "L2");
const isSupervisor = computed(() => authStore.userRole?.toLowerCase() === "supervisor");
const { swal, error: showError } = useAlert();

// --- State -------------------------------------------------------------------
const today = new Date();
const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

const filterDate = ref(todayISO);
const filterJenis = ref("");
const filterSales = ref("");
const searchText = ref("");
const searchInputLocked = ref(true);
const hasLoaded = ref(false);

// Pagination
const pageSize = ref(25);
const currentPage = ref(1);

// Delete state
const showDeleteModal = ref(false);
const deleteTarget = ref(null);
const deleteKasir = ref("");
const deleteReason = ref("");
const supervisorPass = ref("");
const isDeleting = ref(false);
const kasirList = ref([...DEFAULT_KASIR_HAPUS_LIST]);
const kasirListLoadedFloor = ref("");
const isLoadingKasirList = ref(false);
const showKasirCrud = ref(false);
const newKasirName = ref("");
const editingKasirIndex = ref(-1);
const editingKasirName = ref("");
const isSavingKasirList = ref(false);

// Edit verify state
const showEditVerifyModal = ref(false);
const editVerifyPass = ref("");
const isVerifyingEdit = ref(false);
const pendingEditTarget = ref(null);

// Edit state
const showEditModal = ref(false);
const editTarget = ref(null);
const editForm = ref({ salesName: "", customerName: "", customerPhone: "", metodePembayaran: "", keterangan: "" });
const editItems = ref([]);
const isSavingEdit = ref(false);

const showDirectPhotoModal = ref(false);
const directPhotoTrx = ref(null);
const directPhotoItem = ref(null);
const directPhotoUrl = ref("");
const isDirectCameraActive = ref(false);
const isUploadingFotoDirect = ref(false);
const isSavingDirectPhoto = ref(false);
const directVideoElement = ref(null);
let directMediaStream = null;

watch(showDirectPhotoModal, (newVal) => {
  if (!newVal) {
    stopDirectCamera();
  }
});

// Print state
const showPrintChoiceModal = ref(false);
const printChoiceTarget = ref(null);
const showPrintOfflineModal = ref(false);
const printOfflineMessage = ref("Pastikan printing service sudah dijalankan di komputer ini.");
const failedPrintContext = ref(null);
const isPrinting = ref(false);
const printingType = ref("receipt");
const printingTransactionId = ref(null);
const PRINT_BASE = import.meta.env.VITE_PRINT_SERVICE_URL || "http://localhost:3001";

// --- Computed -----------------------------------------------------------------
// Normalize: gantiLock → manual, and unify salesName (old docs store `sales`, new docs store both)
const transactions = computed(() =>
  store.transactions.map((t) => {
    const base = { ...t, salesName: t.salesName || t.sales || "" };
    if (base.jenisPenjualan === "gantiLock") {
      return { ...base, jenisPenjualan: "manual", isGantiLock: true };
    }
    return base;
  }),
);

const visibleTransactions = computed(() => (hasLoaded.value ? transactions.value : []));

const salesOptions = computed(() => {
  const set = new Set(visibleTransactions.value.map((t) => t.salesName).filter(Boolean));
  return [...set].sort();
});

const filteredTransactions = computed(() => {
  let data = visibleTransactions.value;
  if (filterJenis.value) {
    data = data.filter((t) => (t.jenisPenjualan ?? "").toLowerCase() === filterJenis.value);
  }
  if (filterSales.value) {
    data = data.filter((t) => t.salesName === filterSales.value);
  }
  const q = searchText.value.trim().toLowerCase();
  if (!q) return data;
  return data.filter(
    (t) =>
      (t.salesName ?? "").toLowerCase().includes(q) ||
      (t.customerName ?? "").toLowerCase().includes(q) ||
      (t.items ?? []).some((i) => (i.kodeText ?? i.kode ?? "").toLowerCase().includes(q)),
  );
});

const totalPendapatan = computed(() => visibleTransactions.value.reduce((s, t) => s + getTransactionRevenue(t), 0));
const totalItem = computed(() =>
  visibleTransactions.value.reduce(
    (s, t) => s + (t.items ?? []).reduce((si, i) => si + (i.qty ?? i.jumlah ?? 1), 0),
    0,
  ),
);
const uniqueSales = computed(() => new Set(visibleTransactions.value.map((t) => t.salesName).filter(Boolean)).size);

const silverStats = computed(() => {
  const silverTrx = visibleTransactions.value.filter((t) => t.jenisPenjualan === "silver");
  const totalHarga = silverTrx.reduce((s, t) => s + getTransactionRevenue(t), 0);
  const totalBerat = silverTrx.reduce(
    (s, t) => s + (t.items ?? []).reduce((si, i) => si + parseFloat(i.totalBerat ?? i.berat ?? 0), 0),
    0,
  );
  return { totalHarga, totalBerat: totalBerat % 1 === 0 ? totalBerat : parseFloat(totalBerat.toFixed(2)) };
});

const editTotalHarga = computed(() => editItems.value.reduce((s, i) => s + (i.subtotal ?? 0), 0));
const isManualEdit = computed(() => (editTarget.value?.jenisPenjualan ?? "") === "manual");

// Flatten all items from all transactions into individual rows (same as old dataPenjualan table)
const flattenedRows = computed(() => {
  const rows = [];
  filteredTransactions.value.forEach((trx) => {
    const items = trx.items ?? [];
    if (items.length === 0) {
      rows.push({ trx, item: null });
    } else {
      items.forEach((item) => rows.push({ trx, item }));
    }
  });
  return rows;
});

const totalPages = computed(() => Math.max(1, Math.ceil(flattenedRows.value.length / pageSize.value)));

const paginatedRows = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return flattenedRows.value.slice(start, start + pageSize.value);
});

const visiblePages = computed(() => {
  const total = totalPages.value;
  const cur = currentPage.value;
  if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
  const pages = [];
  pages.push(1);
  if (cur > 3) pages.push("...");
  for (let i = Math.max(2, cur - 1); i <= Math.min(total - 1, cur + 1); i++) pages.push(i);
  if (cur < total - 2) pages.push("...");
  pages.push(total);
  return pages;
});

// Reset to page 1 when any filter changes
watch([filterDate, filterJenis, filterSales, searchText, pageSize], () => {
  currentPage.value = 1;
});

watch(filterDate, () => {
  hasLoaded.value = false;
  store.stopTodayListener();
  store.transactions = [];
});

// --- Helpers ------------------------------------------------------------------
function formatCurrency(val) {
  return new Intl.NumberFormat("id-ID").format(val ?? 0);
}

function parseCurrency(str) {
  return parseInt(
    String(str ?? "")
      .replace(/\./g, "")
      .replace(/[^0-9]/g, "") || "0",
  );
}

function getMetode(trx) {
  return String(trx?.metodePembayaran || trx?.metodeBayar || "").toLowerCase();
}

function getTransactionRevenue(trx) {
  const total = Number(trx?.totalHarga ?? 0);
  const metode = getMetode(trx);

  if (metode === "free") return 0;

  if (metode === "dp") {
    const nominalDP = Number(trx?.nominalDP ?? 0);
    if (nominalDP >= total) return 0;

    const sisaField = Number(trx?.sisaPembayaran);
    const sisa = Number.isFinite(sisaField) ? sisaField : total - nominalDP;
    return Math.max(0, sisa);
  }

  return Math.max(0, total);
}

function getStatusText(trx) {
  return getStatusInfo(trx).text;
}

function getStatusInfo(trx) {
  const metode = getMetode(trx);
  const base = trx?.statusPembayaran || trx?.metodePembayaran || trx?.metodeBayar || "—";

  if (metode === "free") return { line1: "Gratis", line2: "", text: "Gratis" };

  if (metode === "dp") {
    const total = Number(trx?.totalHarga ?? 0);
    const nominalDP = Number(trx?.nominalDP ?? 0);
    const line1 = `DP ${formatCurrency(Math.max(0, nominalDP))}`;

    if (nominalDP > total) {
      const kembalian = nominalDP - total;
      const line2 = `kembalian ${formatCurrency(kembalian)}`;
      return { line1, line2, text: `${line1} ${line2}` };
    }

    const sisaField = Number(trx?.sisaPembayaran);
    const sisa = Number.isFinite(sisaField) ? Math.max(0, sisaField) : Math.max(0, total - nominalDP);
    const line2 = `sisa ${formatCurrency(sisa)}`;
    return { line1, line2, text: `${line1} ${line2}` };
  }

  return { line1: base, line2: "", text: base };
}

function statusClass(status) {
  if (!status) return "bg-secondary";
  const s = status.toLowerCase();
  if (s.includes("lunas")) return "bg-success";
  if (s.includes("dp")) return "bg-warning text-muted";
  if (s.includes("free") || s.includes("gratis")) return "bg-info text-muted";
  return "bg-secondary";
}

function getTimestampDate(trx) {
  const ts = trx.timestamp;
  if (!ts) return null;
  if (typeof ts.toDate === "function") return ts.toDate();
  if (ts.seconds) return new Date(ts.seconds * 1000);
  if (ts instanceof Date) return ts;
  return null;
}

function displayTanggal(trx) {
  // Prefer tanggal string, derive from timestamp if missing
  if (trx.tanggal) {
    // Normalize YYYY-MM-DD → DD/MM/YYYY
    if (/^\d{4}-\d{2}-\d{2}$/.test(trx.tanggal)) {
      const [y, m, d] = trx.tanggal.split("-");
      return `${d}/${m}/${y}`;
    }
    return trx.tanggal; // already dd/mm/yyyy or other
  }
  const d = getTimestampDate(trx);
  if (!d) return "—";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

function displayJam(trx) {
  if (trx.jam) return trx.jam;
  const d = getTimestampDate(trx);
  if (!d) return "—";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}`;
}

function getRestorableItems(trx) {
  if (!trx) return [];
  if (["aksesoris", "kotak", "silver"].includes(trx.jenisPenjualan)) {
    return trx.items ?? [];
  }
  if (trx.jenisPenjualan === "manual") {
    return (trx.items ?? []).filter((i) => i.kodeLock && i.kodeLock !== "-");
  }
  return [];
}

function formatJenisPenjualan(trx) {
  if (!trx) return "—";

  const jenis = String(trx.jenisPenjualan || trx.jenis || "—").trim();
  if (!jenis || jenis === "—") return "—";

  if (jenis.toLowerCase() !== "manual") return jenis;

  const lockCodes = [...new Set((trx.items ?? [])
    .map((item) => String(item?.kodeLock || "").trim())
    .filter((kode) => kode && kode !== "-"))];

  if (!lockCodes.length) return "manual";

  return `manual (${lockCodes.join(", ")})`;
}

function unlockSearchInput() {
  if (!searchInputLocked.value) return;
  searchInputLocked.value = false;
}

// --- Data loading -------------------------------------------------------------
async function loadData() {
  store.stopTodayListener();
  hasLoaded.value = false;
  store.transactions = [];

  if (filterDate.value === todayISO) {
    store.startTodayListener(); // todayISO passed implicitly — store defaults to today
    hasLoaded.value = true;
  } else {
    // Stop any live listener and do a one-shot load for non-today dates
    await store.loadTransactions(filterDate.value, filterDate.value);
    hasLoaded.value = true;
  }
}

async function loadMore() {
  await store.loadTransactions(filterDate.value, filterDate.value, true);
}

// --- Delete -------------------------------------------------------------------
async function loadKasirList(force = false) {
  const floor = activeFloor.value;
  if (!force && kasirListLoadedFloor.value === floor) return;
  isLoadingKasirList.value = true;
  try {
    kasirList.value = await fetchKasirHapusList(floor);
    kasirListLoadedFloor.value = floor;
  } catch (_) {
    // Keep current list on transient read error
  } finally {
    isLoadingKasirList.value = false;
  }
}

async function persistKasirList(nextList) {
  if (!isSupervisor.value) return null;
  isSavingKasirList.value = true;
  try {
    const saved = await saveKasirHapusList(nextList, activeFloor.value);
    kasirList.value = saved;
    kasirListLoadedFloor.value = activeFloor.value;
    return saved;
  } catch (err) {
    showError("Gagal menyimpan daftar kasir", err.message);
    return null;
  } finally {
    isSavingKasirList.value = false;
  }
}

async function addKasirItem() {
  if (!isSupervisor.value) return;
  const name = newKasirName.value.trim().toUpperCase();
  if (!name) return;
  if (kasirList.value.includes(name)) {
    swal(`Nama kasir "${name}" sudah ada`, "warning");
    return;
  }
  const saved = await persistKasirList([...kasirList.value, name]);
  if (saved) {
    newKasirName.value = "";
    if (!deleteKasir.value) deleteKasir.value = name;
  }
}

function startEditKasir(idx, name) {
  if (!isSupervisor.value) return;
  editingKasirIndex.value = idx;
  editingKasirName.value = name;
}

function cancelEditKasir() {
  editingKasirIndex.value = -1;
  editingKasirName.value = "";
}

async function saveEditKasir(idx) {
  if (!isSupervisor.value) return;
  const name = editingKasirName.value.trim().toUpperCase();
  if (!name) {
    swal("Nama kasir tidak boleh kosong", "warning");
    return;
  }
  if (kasirList.value.some((k, i) => i !== idx && k === name)) {
    swal(`Nama kasir "${name}" sudah ada`, "warning");
    return;
  }
  const oldName = kasirList.value[idx];
  const nextList = kasirList.value.map((k, i) => (i === idx ? name : k));
  const saved = await persistKasirList(nextList);
  if (saved) {
    if (deleteKasir.value === oldName) deleteKasir.value = name;
    cancelEditKasir();
  }
}

async function removeKasirItem(idx) {
  if (!isSupervisor.value) return;
  if (kasirList.value.length <= 1) {
    swal("Minimal harus ada 1 nama kasir", "warning");
    return;
  }
  const targetName = kasirList.value[idx];
  const nextList = kasirList.value.filter((_, i) => i !== idx);
  const saved = await persistKasirList(nextList);
  if (saved) {
    if (deleteKasir.value === targetName) deleteKasir.value = "";
    if (editingKasirIndex.value === idx) cancelEditKasir();
  }
}

function confirmDelete(trx) {
  deleteTarget.value = trx;
  deleteKasir.value = "";
  supervisorPass.value = "";
  deleteReason.value = "";
  showKasirCrud.value = false;
  newKasirName.value = "";
  cancelEditKasir();
  showDeleteModal.value = true;
  loadKasirList();
}

async function executeDelete() {
  if (!deleteKasir.value) {
    swal("Nama kasir wajib dipilih", "warning");
    return;
  }
  if (!deleteReason.value.trim()) {
    swal("Alasan hapus nota wajib diisi", "warning");
    return;
  }
  if (!supervisorPass.value) {
    swal("Password supervisor wajib diisi", "warning");
    return;
  }
  isDeleting.value = true;
  try {
    const valid = await store.verifySupervisor(supervisorPass.value);
    if (!valid) {
      swal("Password supervisor salah", "error");
      return;
    }
    await store.removeTransaction(
      deleteTarget.value.id,
      deleteTarget.value,
      deleteReason.value.trim(),
      deleteKasir.value,
    );
    showDeleteModal.value = false;
    swal("Transaksi berhasil dihapus dan stok dipulihkan", "success");
  } catch (err) {
    showError("Gagal menghapus transaksi", err.message);
  } finally {
    isDeleting.value = false;
  }
}

// --- Edit verify --------------------------------------------------------------
function openEditVerify(trx) {
  pendingEditTarget.value = trx;
  editVerifyPass.value = "";
  showEditVerifyModal.value = true;
}

async function verifyAndOpenEdit() {
  if (!editVerifyPass.value) {
    swal("Kode akses wajib diisi", "warning");
    return;
  }
  isVerifyingEdit.value = true;
  try {
    const valid = await store.verifyEditAccess(editVerifyPass.value);
    if (!valid) {
      swal("Kode akses salah", "error");
      editVerifyPass.value = "";
      return;
    }
    showEditVerifyModal.value = false;
    openEditModal(pendingEditTarget.value);
    pendingEditTarget.value = null;
  } catch (err) {
    showError("Gagal verifikasi", err.message);
  } finally {
    isVerifyingEdit.value = false;
  }
}

// --- Edit ---------------------------------------------------------------------
function openEditModal(trx) {
  editTarget.value = trx;
  editForm.value = {
    salesName: trx.salesName ?? trx.sales ?? "",
    customerName: trx.customerName ?? "",
    customerPhone: trx.customerPhone ?? trx.customerNumber ?? "",
    metodePembayaran: trx.metodePembayaran ?? "TUNAI",
    keterangan: trx.keterangan ?? "",
  };
  // Build editable items
  editItems.value = (trx.items ?? []).map((item) => ({
    kode: item.kodeText || item.kode || "",
    kodeLock: item.kodeLock || "-",
    qty: item.qty ?? item.jumlah ?? 1,
    namaBarang: item.namaBarang || item.nama || "",
    kadar: item.kadar || "",
    berat: item.totalBerat || item.berat || "",
    subtotal: item.subtotal ?? item.totalHarga ?? item.harga ?? 0,
    keterangan: item.keterangan || "",
    tipe: item.tipe || "",
    foto: item.foto || "",
    _raw: item,
  }));
  showEditModal.value = true;
}

function onItemHargaChange(event, i) {
  editItems.value[i].subtotal = parseCurrency(event.target.value);
  // Reformat the input display
  event.target.value = formatCurrency(editItems.value[i].subtotal);
}

async function saveEdit() {
  isSavingEdit.value = true;
  try {
    const updatedItems = editItems.value.map((ei) => {
      const parsedSubtotal = Number(ei.subtotal ?? 0);
      const safeSubtotal = Number.isFinite(parsedSubtotal) ? Math.max(0, parsedSubtotal) : 0;

      if (isManualEdit.value) {
        const parsedQty = Number(ei.qty ?? 1);
        const safeQty = Number.isFinite(parsedQty) ? Math.max(1, parsedQty) : 1;
        return {
          ...ei._raw,
          // New format fields
          kodeText: ei.kode,
          kode: ei.kode,
          namaBarang: ei.namaBarang,
          qty: safeQty,
          kadar: ei.kadar,
          totalBerat: ei.berat,
          subtotal: safeSubtotal,
          harga: safeSubtotal,
          keterangan: ei.keterangan,
          foto: ei.foto || "",
          // Keep backwards-compat fields too
          kodeLock: ei.kodeLock,
          nama: ei.namaBarang,
          jumlah: safeQty,
          berat: ei.berat,
          totalHarga: safeSubtotal,
        };
      }

      const rawKode = ei._raw?.kodeText ?? ei._raw?.kode ?? ei.kode;
      const rawNama = ei._raw?.namaBarang ?? ei._raw?.nama ?? ei.namaBarang;
      const parsedRawQty = Number(ei._raw?.qty ?? ei._raw?.jumlah ?? 1);
      const rawQty = Number.isFinite(parsedRawQty) ? Math.max(1, parsedRawQty) : 1;
      const rawKadar = ei._raw?.kadar ?? "";
      const rawBerat = ei._raw?.totalBerat ?? ei._raw?.berat ?? "";
      const rawKeterangan = ei._raw?.keterangan ?? ei.keterangan ?? "";
      const rawKodeLock = ei._raw?.kodeLock ?? ei.kodeLock ?? "-";

      return {
        ...ei._raw,
        // Keep identity and quantity immutable for non-manual edits
        kodeText: rawKode,
        kode: rawKode,
        namaBarang: rawNama,
        qty: rawQty,
        kadar: rawKadar,
        totalBerat: rawBerat,
        subtotal: safeSubtotal,
        harga: safeSubtotal,
        keterangan: rawKeterangan,
        foto: ei._raw?.foto || "",
        // Keep backwards-compat fields too
        kodeLock: rawKodeLock,
        nama: rawNama,
        jumlah: rawQty,
        berat: rawBerat,
        totalHarga: safeSubtotal,
      };
    });

    const totalHarga = updatedItems.reduce((sum, item) => sum + Number(item.subtotal ?? 0), 0);
    const updates = {
      customerName: editForm.value.customerName,
      customerPhone: editForm.value.customerPhone,
      customerNumber: editForm.value.customerPhone,
      items: updatedItems,
      totalHarga,
    };
    if (getMetode(editTarget.value) === "dp") {
      const dp = getSafeAmount(editTarget.value?.nominalDP);
      const bayar = getSafeAmount(editTarget.value?.jumlahBayar);
      const sisa = Math.max(0, totalHarga - dp);
      updates.sisaPembayaran = sisa;
      updates.kembalian = dp >= totalHarga ? dp - totalHarga + bayar : Math.max(0, bayar - sisa);
      updates.isDPComplete = dp >= totalHarga;
    }

    await store.updateTransactionFull(editTarget.value.id, updates);
    showEditModal.value = false;
    swal("Transaksi berhasil diperbarui", "success");
  } catch (err) {
    showError("Gagal memperbarui transaksi", err.message);
  } finally {
    isSavingEdit.value = false;
  }
}

// --- Print --------------------------------------------------------------------

function mapPrintItem(item) {
  const rawQty = Number(item?.qty ?? item?.jumlah ?? 1);
  const qty = Number.isFinite(rawQty) && rawQty > 0 ? rawQty : 1;
  const totalHarga = getSafeAmount(item?.subtotal ?? item?.totalHarga ?? item?.harga);

  return {
    nama: item?.namaBarang || item?.nama || "",
    kode: item?.kodeText || item?.kode || "",
    kadar: item?.kadar || "-",
    berat: item?.totalBerat ?? item?.berat ?? "-",
    qty,
    jumlah: qty,
    harga: totalHarga,
    subtotal: totalHarga,
    totalHarga,
    keterangan: item?.keterangan || "",
    foto: item?.foto || "",
  };
}

async function postPrintRequest(endpoint, data) {
  const type = endpoint.replace("/api/print/", "");
  const result = await printJob(type, data);
  if (!result || !result.success) {
    throw new Error(result?.error || "Print gagal");
  }
  return result;
}

function shouldSplitInvoiceByItem(items) {
  return items.length > 1;
}

async function reprintInvoicePerItem(endpoint, baseData, items) {
  let successCount = 0;
  let failedCount = 0;
  let lastErrorMessage = "";

  for (let i = 0; i < items.length; i += 1) {
    const item = items[i];

    try {
      await postPrintRequest(endpoint, {
        ...baseData,
        items: [item],
        totalHarga: getSafeAmount(item.totalHarga),
        notes: item.keterangan || "",
      });
      successCount += 1;
    } catch (error) {
      failedCount += 1;
      lastErrorMessage = error?.message || "Print gagal";
    }

    if (i < items.length - 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  return { successCount, failedCount, lastErrorMessage };
}

function openPrintChoice(trx) {
  if (isPrinting.value) return;
  printChoiceTarget.value = trx;
  showPrintChoiceModal.value = true;
}

async function doPrint(type) {
  printingType.value = type;
  showPrintChoiceModal.value = false;
  await reprintTransaction(printChoiceTarget.value, type);
}

async function reprintTransaction(trx, type = "receipt") {
  if (isPrinting.value) return;
  isPrinting.value = true;
  printingType.value = type;
  printingTransactionId.value = trx?.id || null;
  try {
    const isElectronActive = typeof window !== "undefined" && window.electronAPI;
    if (!isElectronActive) {
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 3000);
      const health = await fetch(`${PRINT_BASE}/api/health`, { signal: ctrl.signal });
      clearTimeout(t);
      if (!health.ok) throw new Error("unhealthy");
    }

    const transactionType = (trx.jenisPenjualan ?? "").toUpperCase();
    const items = (trx.items ?? []).map(mapPrintItem);
    if (!items.length) throw new Error("Tidak ada item untuk dicetak");

    const endpoint = type === "invoice" ? "/api/print/invoice" : "/api/print/receipt";
    const payment = resolveReprintReceiptPayment(trx);
    const baseData = {
      transactionId: trx.id,
      transactionType,
      tanggal: trx.tanggal,
      jam: trx.jam ?? "",
      sales: trx.salesName ?? trx.sales ?? "",
      customerName: trx.customerName ?? "",
      customerPhone: trx.customerPhone ?? "",
      metodeBayar: payment.metodeBayar,
      nominalDP: payment.nominalDP,
      sisaPembayaran: payment.sisaPembayaran,
      jumlahBayar: payment.jumlahBayar,
      kembalian: payment.kembalian,
      notes: trx.keterangan || "",
    };

    if (type !== "invoice" || !shouldSplitInvoiceByItem(items)) {
      const mergedNotes =
        trx.keterangan ||
        items
          .map((item) => item.keterangan || "")
          .filter(Boolean)
          .join("; ");

      await postPrintRequest(endpoint, {
        ...baseData,
        items,
        totalHarga: payment.totalHarga,
        notes: mergedNotes,
      });
      swal(type === "invoice" ? "Invoice dikirim ke printer" : "Struk dikirim ke printer", "success");
      return;
    }

    const { successCount, failedCount, lastErrorMessage } = await reprintInvoicePerItem(endpoint, baseData, items);

    if (failedCount > 0) {
      if (successCount > 0) {
        swal(`${successCount} invoice berhasil, ${failedCount} gagal`, "warning");
        return;
      }
      throw new Error(lastErrorMessage || "Semua invoice gagal dicetak");
    }

    swal(`${successCount} invoice dikirim ke printer`, "success");
  } catch (err) {
    failedPrintContext.value = { trx, type };
    printOfflineMessage.value = err?.message || "Pastikan printing service sudah dijalankan di komputer ini.";
    showPrintOfflineModal.value = true;
  } finally {
    isPrinting.value = false;
    printingTransactionId.value = null;
  }
}

async function retryPrint() {
  const payload = failedPrintContext.value;
  if (!payload?.trx) return;
  showPrintOfflineModal.value = false;
  await reprintTransaction(payload.trx, payload.type || "receipt");
}

// --- Cross-tab sync -----------------------------------------------------------
async function handleStockSync(e) {
  if (e.key !== "stokAksesorisChanged") return;
  try {
    const { kodes } = JSON.parse(e.newValue);
    if (Array.isArray(kodes) && kodes.length > 0) {
      await store.refreshComputedStocks([...new Set(kodes)]);
    }
  } catch (_) {
    /* silent */
  }
}



function openDirectPhotoModal(trx, item) {
  directPhotoTrx.value = trx;
  directPhotoItem.value = item;
  directPhotoUrl.value = item.foto || "";
  isDirectCameraActive.value = false;
  showDirectPhotoModal.value = true;
}

function closeDirectPhotoModal() {
  stopDirectCamera();
  showDirectPhotoModal.value = false;
  directPhotoTrx.value = null;
  directPhotoItem.value = null;
  directPhotoUrl.value = "";
}

async function startDirectCamera() {
  try {
    isDirectCameraActive.value = true;
    await nextTick();
    directMediaStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: "environment" },
    });
    if (directVideoElement.value) {
      directVideoElement.value.srcObject = directMediaStream;
    }
  } catch (err) {
    isDirectCameraActive.value = false;
    Swal.fire({
      icon: "error",
      title: "Gagal Mengakses Kamera",
      text: err.message || "Pastikan izin kamera diizinkan.",
    });
  }
}

function stopDirectCamera() {
  if (directMediaStream) {
    directMediaStream.getTracks().forEach((track) => track.stop());
    directMediaStream = null;
  }
  isDirectCameraActive.value = false;
}

async function captureDirectPhoto() {
  if (!directVideoElement.value || !directMediaStream) return;
  
  isUploadingFotoDirect.value = true;
  try {
    const video = directVideoElement.value;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Gagal menginisialisasi canvas");
    
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    
    const blob = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85);
    });
    
    if (!blob) throw new Error("Gagal mengambil data gambar");
    
    const filename = `manual_sale_${Date.now()}.jpg`;
    const storagePath = scopeStoragePath(`manual-sales/${filename}`, activeFloor.value);
    const fileRef = storageRef(storage, storagePath);
    
    await uploadBytes(fileRef, blob, { contentType: "image/jpeg" });
    const downloadUrl = await getDownloadURL(fileRef);
    
    directPhotoUrl.value = downloadUrl;
    stopDirectCamera();
  } catch (err) {
    Swal.fire({
      icon: "error",
      title: "Gagal Mengambil/Mengunggah Foto",
      text: err.message || "Terjadi kesalahan saat memproses gambar.",
    });
  } finally {
    isUploadingFotoDirect.value = false;
  }
}

function deleteDirectPhoto() {
  directPhotoUrl.value = "";
}

async function saveDirectPhoto() {
  if (!directPhotoTrx.value || !directPhotoItem.value) return;
  
  isSavingDirectPhoto.value = true;
  try {
    const updatedItems = (directPhotoTrx.value.items || []).map((item) => {
      const itemCode = item.kodeText || item.kode || "";
      const targetCode = directPhotoItem.value.kodeText || directPhotoItem.value.kode || "";
      const itemName = item.namaBarang || item.nama || "";
      const targetName = directPhotoItem.value.namaBarang || directPhotoItem.value.nama || "";
      
      if (itemCode === targetCode && itemName === targetName) {
        return { ...item, foto: directPhotoUrl.value };
      }
      return item;
    });
    
    const updates = {
      items: updatedItems,
    };
    
    await store.updateTransactionFull(directPhotoTrx.value.id, updates);
    
    // Update local UI states of the direct items since they are mapped dynamically
    directPhotoItem.value.foto = directPhotoUrl.value;
    
    Swal.fire({
      icon: "success",
      title: "Foto Berhasil Diperbarui",
      showConfirmButton: false,
      timer: 1500
    });
    
    closeDirectPhotoModal();
  } catch (err) {
    Swal.fire({
      icon: "error",
      title: "Gagal Menyimpan Foto",
      text: err.message || "Terjadi kesalahan saat memperbarui database.",
    });
  } finally {
    isSavingDirectPhoto.value = false;
  }
}

// --- Lifecycle ----------------------------------------------------------------
onMounted(() => {
  window.addEventListener("storage", handleStockSync);
});

onUnmounted(() => {
  stopDirectCamera();
  store.stopTodayListener();
  window.removeEventListener("storage", handleStockSync);
});
</script>

<style scoped>
/* Optimize table display for compact data visualization */
.table-responsive .table {
  font-size: 0.85rem;
  margin-bottom: 0;
}

.table-responsive .table th,
.table-responsive .table td {
  padding: 0.45rem 0.25rem;
  vertical-align: middle;
}

.table-responsive .table tbody tr {
  line-height: 1.2;
}

.table-responsive .btn-sm {
  padding: 0.2rem 0.4rem;
  font-size: 0.70rem;
}
</style>
