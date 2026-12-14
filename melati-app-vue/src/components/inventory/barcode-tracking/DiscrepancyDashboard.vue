<template>
  <div class="discrepancy-dashboard">

    <!-- Main Container -->
    <div class="card border-0 shadow-sm rounded-3 overflow-hidden">
      <!-- Card Header -->
      <div class="card-header bg-white border-0 py-3 d-flex flex-wrap justify-content-between align-items-center gap-3">
        <div class="d-flex align-items-center">
          <div class="icon-box bg-light-danger rounded-3 me-2 p-2 text-danger">
            <i class="bi bi-shield-exclamation fs-5"></i>
          </div>
          <div>
            <h6 class="mb-0 fw-bold text-dark">Laporan Selisih Stok</h6>
            <small class="text-muted">Sinkronisasi Aplikasi Desktop dan Web</small>
          </div>
        </div>

        <div class="d-flex align-items-center gap-2">
          <!-- Search input -->
          <div class="input-group input-group-sm" style="max-width: 250px;">
            <span class="input-group-text bg-light border-0"><i class="bi bi-search text-muted"></i></span>
            <input 
              v-model="searchQuery" 
              type="text" 
              class="form-control bg-light border-0 search-input" 
              placeholder="Barcode / No Faktur..."
            />
          </div>

          <!-- Quick Bulk Resolve Button in Header -->
          <button 
            v-if="unresolvedList.length > 0"
            class="btn btn-sm btn-success rounded-pill px-3 py-1 shadow-sm d-flex align-items-center gap-1 hover-lift"
            @click="handleResolveAllDiscrepancies"
            :disabled="actioning"
            title="Pindahkan seluruh barcode selisih ke status Laku dan potong stok asal"
          >
            <span v-if="actioning" class="spinner-border spinner-border-sm" role="status"></span>
            <i v-else class="bi bi-check-all"></i>
            <span>Selesaikan Semua Selisih</span>
          </button>

          <button 
            class="btn-refresh-custom" 
            @click="loadData()" 
            :disabled="loading"
          >
            <i class="bi bi-arrow-clockwise" :class="{ 'spinner-spin': loading }"></i>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <!-- Tab Navigation -->
      <div class="bg-white px-3 pb-3 border-bottom">
        <ul class="custom-tabs-nav">
          <li class="custom-tab-item">
            <button 
              class="custom-tab-btn resolved" 
              :class="{ active: currentTab === 'discrepancies' }"
              @click="currentTab = 'discrepancies'"
            >
              <i class="bi bi-clock-history"></i>
              <span>Riwayat Selisih</span>
              <span class="badge-count">{{ allDiscrepanciesList.length }}</span>
            </button>
          </li>
          <li class="custom-tab-item">
            <button 
              class="custom-tab-btn salesEvaluation" 
              :class="{ active: currentTab === 'salesEvaluation' }"
              @click="currentTab = 'salesEvaluation'"
            >
              <i class="bi bi-person-badge-fill"></i>
              <span>Evaluasi</span>
            </button>
          </li>
          <li class="custom-tab-item">
            <button 
              class="custom-tab-btn syncStats" 
              :class="{ active: currentTab === 'syncStats' }"
              @click="currentTab = 'syncStats'"
            >
              <i class="bi bi-arrow-repeat"></i>
              <span>Riwayat Sinkronisasi</span>
            </button>
          </li>
        </ul>
      </div>

      <!-- Table Body -->
      <div class="card-body p-0">
        <div v-if="loading" class="text-center py-5">
          <div class="spinner-border text-primary" role="status"></div>
          <p class="mt-2 text-muted small">Memuat data selisih...</p>
        </div>

        <template v-else>
          <!-- Sales Evaluation Tab -->
          <div v-if="currentTab === 'salesEvaluation'" class="p-3">
            <div class="row g-3">
              <!-- Left Col: Data Evaluasi Sales (col-lg-7 col-md-12) -->
              <div class="col-lg-7 col-md-12">
                <div class="card border rounded-3 h-100 shadow-sm overflow-hidden bg-white">
                  <div class="card-header bg-light py-2 px-3 fw-semibold text-dark d-flex align-items-center justify-content-between border-bottom">
                    <div class="d-flex align-items-center gap-2">
                      <i class="bi bi-person-lines-fill text-primary"></i>
                      <span>Data Evaluasi Sales</span>
                    </div>
                    <span class="badge bg-primary-subtle text-primary">{{ salesEvaluation.length }} Sales</span>
                  </div>

                  <div v-if="salesEvaluation.length === 0" class="text-center py-5 px-3">
                    <div class="empty-state-icon bg-light-success text-success rounded-circle mx-auto mb-3 d-flex align-items-center justify-content-center" style="width: 50px; height: 50px;">
                      <i class="bi bi-check-lg fs-4"></i>
                    </div>
                    <h6 class="fw-semibold text-dark mb-1">Tidak Ada Data Sales!</h6>
                    <p class="text-muted small mb-0">Belum ada riwayat selisih yang tercatat.</p>
                  </div>

                  <div v-else class="table-responsive">
                    <table class="table table-hover align-middle mb-0">
                      <thead class="table-light">
                        <tr>
                          <th class="ps-3" style="width: 32%">Nama Sales</th>
                          <th class="text-center" style="width: 20%">Selisih Aktif</th>
                          <th class="text-center" style="width: 20%">Terselesaikan</th>
                          <th class="text-center" style="width: 18%">Total Selisih</th>
                          <th class="text-center pe-3" style="width: 10%">Aksi</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="sales in salesEvaluation" :key="sales.name" class="data-row">
                          <td class="ps-3 fw-semibold text-dark">
                            {{ sales.name }}
                          </td>
                          <td class="text-center">
                            <span class="badge bg-danger rounded-pill px-2 py-1" style="min-width: 36px;">
                              {{ sales.unresolvedCount }}
                            </span>
                          </td>
                          <td class="text-center">
                            <span class="badge bg-success rounded-pill px-2 py-1" style="min-width: 36px;">
                              {{ sales.resolvedCount }}
                            </span>
                          </td>
                          <td class="text-center">
                            <span class="badge bg-secondary rounded-pill px-2 py-1" style="min-width: 36px;">
                              {{ sales.totalCount }}
                            </span>
                          </td>
                          <td class="text-end pe-3">
                            <button 
                              class="btn btn-sm btn-outline-primary rounded-pill px-2 py-1 hover-lift d-inline-flex align-items-center gap-1"
                              @click="showSalesDetails(sales)"
                              title="Lihat Rincian Selisih"
                            >
                              <i class="bi bi-clock-history"></i>
                              <span class="d-none d-sm-inline">Riwayat</span>
                            </button>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              <!-- Right Col: Export Data Evaluasi (col-lg-5 col-md-12) -->
              <div class="col-lg-5 col-md-12">
                <div class="card border rounded-3 h-100 shadow-sm bg-white">
                  <div class="card-header bg-success-subtle text-success py-2 px-3 fw-semibold border-bottom d-flex align-items-center gap-2">
                    <i class="bi bi-file-earmark-excel-fill fs-5"></i>
                    <span>Export Data Evaluasi</span>
                  </div>
                  <div class="card-body p-3">
                    <p class="text-muted small mb-3">
                      Export laporan evaluasi performa sales dan detail riwayat selisih stok ke format spreadsheet Excel per bulan.
                    </p>

                    <div class="mb-3">
                      <label class="form-label small fw-bold text-secondary mb-1">
                        <i class="bi bi-calendar-month me-1"></i>Pilih Bulan Data
                      </label>
                      <div class="d-flex align-items-center gap-2">
                        <input 
                          type="month" 
                          v-model="exportMonth" 
                          class="form-control form-control-sm border shadow-sm px-3" 
                        />
                        <button 
                          class="btn btn-success btn-sm px-3 py-1 text-nowrap rounded-2 shadow-sm d-inline-flex align-items-center gap-2 hover-lift"
                          @click="handleExportEvaluationExcel"
                          :disabled="exporting || monthlyExportDiscrepancies.length === 0"
                          style="height: 31px;"
                        >
                          <span v-if="exporting" class="spinner-border spinner-border-sm" role="status"></span>
                          <i v-else class="bi bi-download"></i>
                          <span>{{ exporting ? "Mengeksport..." : "Export Excel" }}</span>
                        </button>
                      </div>
                    </div>

                    <!-- Monthly Discrepancy Preview Stats -->
                    <div class="p-3 bg-light rounded-3 small border">
                      <div class="fw-semibold text-dark mb-2 d-flex align-items-center justify-content-between">
                        <span>Ringkasan {{ formatMonthLabel(exportMonth) }}</span>
                        <span class="badge bg-secondary rounded-pill">{{ monthlyExportDiscrepancies.length }} Item</span>
                      </div>
                      <div class="row g-2 text-center">
                        <div class="col-6">
                          <div class="bg-white p-2 rounded border">
                            <span class="text-muted d-block text-muted-xs text-uppercase">Aktif</span>
                            <span class="fw-bold text-danger fs-6">{{ monthlyExportStats.unresolved }}</span>
                          </div>
                        </div>
                        <div class="col-6">
                          <div class="bg-white p-2 rounded border">
                            <span class="text-muted d-block text-muted-xs text-uppercase">Selesai</span>
                            <span class="fw-bold text-success fs-6">{{ monthlyExportStats.resolved }}</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Sync Stats Tab -->
          <div v-else-if="currentTab === 'syncStats'" class="p-3">
            <!-- Filter & Action Controls -->
            <div class="d-flex flex-wrap align-items-center justify-content-between gap-3 mb-4 bg-light p-3 rounded-3">
              <form class="d-flex flex-wrap align-items-center gap-2" @submit.prevent="handleSyncDateSubmit">
                <label for="sync-stats-date-input" class="form-label mb-0 fw-semibold text-muted small">
                  Tanggal Transaksi:
                </label>
                <div class="input-group input-group-sm shadow-sm sync-date-group" style="width: 165px;">
                  <input
                    id="sync-stats-date-input"
                    ref="dateDisplayInputRef"
                    v-model="selectedDateDisplay"
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    placeholder="dd/mm/yyyy"
                    maxlength="10"
                    class="form-control border bg-white px-2"
                    :class="{ 'is-invalid': syncDateInvalid }"
                    :aria-invalid="syncDateInvalid ? 'true' : undefined"
                    :aria-describedby="syncDateInvalid ? 'sync-date-error' : undefined"
                    @input="syncDateInvalid = false"
                    @blur="commitDateDisplay"
                  />
                  <button
                    type="button"
                    class="btn btn-outline-secondary bg-white border border-start-0 px-2 sync-date-picker-btn"
                    aria-label="Pilih tanggal dari kalender"
                    title="Pilih tanggal dari kalender"
                    @click="openNativeDatePicker"
                  >
                    <i class="bi bi-calendar3"></i>
                  </button>
                  <input
                    ref="nativeDateInputRef"
                    type="date"
                    :value="selectedDate"
                    tabindex="-1"
                    aria-hidden="true"
                    class="sync-native-date-input"
                    @change="handleNativeDateChange"
                  />
                </div>
                <button
                  type="submit"
                  class="btn btn-sm btn-primary rounded-2 px-3 hover-lift shadow-sm"
                  :disabled="syncStatsLoading"
                >
                  <i class="bi bi-search me-1"></i>
                  Tampilkan
                </button>
                <span
                  v-if="syncDateInvalid"
                  id="sync-date-error"
                  class="text-danger small"
                  aria-live="polite"
                >
                  Gunakan format dd/mm/yyyy
                </span>
              </form>
              <div class="text-muted small d-flex align-items-center gap-2 flex-wrap" v-if="syncStatsData">
                <span v-if="syncDetailsLoading" class="text-primary">
                  <span class="spinner-border spinner-border-sm me-1" role="status" aria-hidden="true"></span>
                  Memuat detail barang...
                </span>
                <span>
                  <i class="bi bi-clock-history me-1"></i>
                  Update Terakhir: {{ formatDate(syncStatsData.lastSyncedAt) }}
                </span>
              </div>
            </div>

            <!-- Loading Stats State -->
            <div v-if="syncStatsLoading" class="text-center py-5">
              <div class="spinner-border text-primary" role="status"></div>
              <p class="mt-2 text-muted small">Memuat riwayat sinkronisasi...</p>
            </div>

            <!-- Stats Content -->
            <template v-else>
              <div v-if="!syncStatsData" class="text-center py-5 text-muted">
                <div class="mb-3 text-secondary">
                  <i class="bi bi-calendar-event fs-1"></i>
                </div>
                <h6 class="fw-semibold mb-1">Silakan Pilih Tanggal</h6>
                <p class="small mb-0 text-muted">Pilih tanggal transaksi desktop app lalu klik tombol "Tampilkan" untuk melihat data.</p>
              </div>

              <div v-else>
                <!-- Mini Summary Cards -->
                <div class="row g-2 mb-4">
                  <div class="col-md-3">
                    <div class="card border border-light-subtle rounded-3 bg-white shadow-sm p-3">
                      <div class="d-flex align-items-center justify-content-between">
                        <div>
                          <span class="text-muted small fw-semibold uppercase-label">Pcs Penjualan</span>
                          <h4 class="mb-0 fw-bold mt-1 text-primary">{{ syncStatsData.salesCount || 0 }}</h4>
                        </div>
                        <div class="bg-primary-subtle text-primary rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 38px; height: 38px;">
                          <i class="bi bi-cart"></i>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div class="col-md-3">
                    <div class="card border border-light-subtle rounded-3 bg-white shadow-sm p-3">
                      <div class="d-flex align-items-center justify-content-between">
                        <div>
                          <span class="text-muted small fw-semibold uppercase-label">Sukses Cocok</span>
                          <h4 class="mb-0 fw-bold mt-1 text-success">{{ syncStatsData.salesMatched || 0 }}</h4>
                        </div>
                        <div class="bg-success-subtle text-success rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 38px; height: 38px;">
                          <i class="bi bi-check-circle"></i>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div class="col-md-3">
                    <div class="card border border-light-subtle rounded-3 bg-white shadow-sm p-3">
                      <div class="d-flex align-items-center justify-content-between">
                        <div>
                          <span class="text-muted small fw-semibold uppercase-label">Selisih Lokasi</span>
                          <h4 class="mb-0 fw-bold mt-1 text-warning">{{ syncStatsData.salesDiscrepancy || 0 }}</h4>
                        </div>
                        <div class="bg-warning-subtle text-warning rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 38px; height: 38px;">
                          <i class="bi bi-exclamation-triangle"></i>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div class="col-md-3">
                    <div class="card border border-light-subtle rounded-3 bg-white shadow-sm p-3">
                      <div class="d-flex align-items-center justify-content-between">
                        <div>
                          <span class="text-muted small fw-semibold uppercase-label">Pcs Void</span>
                          <h4 class="mb-0 fw-bold mt-1 text-danger">{{ syncStatsData.voidCount || 0 }}</h4>
                        </div>
                        <div class="bg-danger-subtle text-danger rounded-circle p-2 d-flex align-items-center justify-content-center" style="width: 38px; height: 38px;">
                          <i class="bi bi-x-circle"></i>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Detailed Table -->
                <div v-if="filteredSyncItems.length === 0" class="text-center py-5">
                  <i class="bi bi-search fs-3 text-muted mb-2 d-block"></i>
                  <h6 class="fw-semibold text-dark">Data tidak ditemukan</h6>
                  <p class="text-muted small mb-0">Coba gunakan kata kunci pencarian yang lain.</p>
                </div>

                <div v-else>
                  <div class="table-responsive border rounded-3 overflow-hidden">
                    <table class="table table-hover align-middle mb-0">
                      <thead class="table-light">
                        <tr>
                          <th class="ps-3 text-nowrap" style="width: 4%">No</th>
                          <th class="text-nowrap" style="width: 12%">Tgl &amp; Jam</th>
                          <th class="text-nowrap" style="width: 11%">Faktur</th>
                          <th class="text-nowrap" style="width: 11%">Barcode</th>
                          <th style="width: 20%">Nama Barang</th>
                          <th class="text-center text-nowrap" style="width: 7%">Kadar</th>
                          <th class="text-end text-nowrap" style="width: 8%">Berat</th>
                          <th style="width: 11%">Sales</th>
                          <th class="pe-3" style="width: 16%">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(item, idx) in syncPager.state.items" :key="item.id || `${item.barcode}-${idx}`" class="data-row">
                          <td class="ps-3 fw-semibold text-muted small text-nowrap">
                            {{ (syncPager.state.page - 1) * syncPager.perPage + idx + 1 }}
                          </td>
                          <td class="small text-muted text-nowrap">
                            {{ formatDate(item.timestamp) }}
                          </td>
                          <td class="text-nowrap">
                            <span class="text-dark small font-monospace">{{ item.invoice_no || "-" }}</span>
                          </td>
                          <td class="text-nowrap">
                            <span class="barcode-badge">{{ item.barcode }}</span>
                          </td>
                          <td>
                            <span class="text-dark small fw-semibold">{{ item.namaBarang }}</span>
                          </td>
                          <td class="text-center small fw-semibold text-nowrap">
                            {{ item.kadarLabel }}
                          </td>
                          <td class="text-end small fw-semibold text-nowrap">
                            {{ item.beratLabel }}
                          </td>
                          <td>
                            <span class="text-dark small fw-semibold">
                              {{ item.status === 'voided' ? (item.dihapus_oleh || "-") : (item.salesName || "-") }}
                            </span>
                          </td>
                          <td class="pe-3">
                            <span v-if="item.status === 'matched'" class="badge bg-success-subtle text-success border px-2 py-1 small">
                              Cocok
                            </span>
                            <div v-else-if="item.status === 'discrepancy'" class="d-flex align-items-center gap-1.5">
                              <span class="badge bg-warning-subtle text-warning border px-2 py-1 small" :title="`Lokasi di Web: ${getSubDocLabel(item.webLocation)}`">
                                Selisih ({{ getSubDocLabel(item.webLocation) }})
                              </span>
                              <button
                                type="button"
                                class="btn btn-xs btn-outline-warning rounded-pill px-2 py-0.5 border-0 d-inline-flex align-items-center gap-1 shadow-xs"
                                @click="handleResolveSingleIgnored(item)"
                                :disabled="resolvingIgnored"
                                title="Tandai barcode ini sebagai Terjual dan potong stok dari lokasi web asal"
                              >
                                <i class="bi bi-cart-check"></i>
                                <span>Pindah ke Laku</span>
                              </button>
                            </div>
                            <span v-else-if="item.status === 'voided'" class="badge bg-danger-subtle text-danger border px-2 py-1 small">
                              Voided
                            </span>
                            <div v-else class="d-flex align-items-center gap-1.5">
                              <span class="badge bg-secondary-subtle text-secondary border px-2 py-1 small" :title="`Alasan: ${item.reason}`">
                                Dilewati
                              </span>
                              <button
                                v-if="item.status === 'ignored'"
                                type="button"
                                class="btn btn-xs btn-outline-danger rounded-pill px-2 py-0.5 border-0 d-inline-flex align-items-center gap-1 shadow-xs"
                                @click="handleResolveSingleIgnored(item)"
                                :disabled="resolvingIgnored"
                                title="Tandai barcode ini sebagai Terjual dan potong stok Display"
                              >
                                <i class="bi bi-cart-check"></i>
                                <span>Pindah ke Laku</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </template>
          </div>

          <!-- Discrepancy History Tab -->
          <div v-else>
            <!-- Bulk Resolve Bar for Unresolved Discrepancies (if any exception) -->
            <div v-if="unresolvedList.length > 0" class="p-3 bg-warning-subtle border-bottom d-flex flex-wrap align-items-center justify-content-between gap-3">
              <div class="small text-dark">
                <i class="bi bi-exclamation-triangle-fill text-warning me-1"></i>
                Terdapat <b>{{ unresolvedList.length }} barcode selisih</b> yang belum diselesaikan (terjual di POS Desktop namun masih tercatat di lokasi web).
              </div>
              <button 
                class="btn btn-sm btn-success rounded-pill px-3 py-1.5 shadow-sm d-flex align-items-center gap-1.5 hover-lift"
                @click="handleResolveAllDiscrepancies"
                :disabled="actioning"
                title="Pindahkan seluruh barcode selisih ke status Laku dan potong stok asal"
              >
                <span v-if="actioning" class="spinner-border spinner-border-sm" role="status"></span>
                <i v-else class="bi bi-check-all fs-6"></i>
                <span>Selesaikan Semua Selisih (Pindah ke Laku)</span>
              </button>
            </div>
            <div v-if="filteredList.length === 0" class="text-center py-5 px-3">
              <template v-if="searchQuery.trim()">
                <i class="bi bi-search fs-3 text-muted mb-2 d-block"></i>
                <h6 class="fw-semibold text-dark">Data tidak ditemukan</h6>
                <p class="text-muted small mb-0">Coba gunakan kata kunci pencarian yang lain.</p>
              </template>
              <template v-else>
                <div class="empty-state-icon bg-light-success text-success rounded-circle mx-auto mb-3 d-flex align-items-center justify-content-center" style="width: 60px; height: 60px;">
                  <i class="bi bi-check-lg fs-3"></i>
                </div>
                <h6 class="fw-semibold text-dark mb-1">Tidak Ada Selisih!</h6>
                <p class="text-muted small mb-0">Semua penjualan desktop app tercatat cocok dengan data web app.</p>
              </template>
            </div>

            <div v-else class="table-responsive">
              <table class="table table-hover align-middle mb-0">
                <thead class="table-light">
                  <tr>
                    <th class="ps-3" style="width: 12%">Detected At</th>
                    <th style="width: 10%">Barcode</th>
                    <th style="width: 10%">Jenis</th>
                    <th style="width: 12%">No. Faktur</th>
                    <th style="width: 10%">Tanggal Jual</th>
                    <th style="width: 10%">Lokasi di Web</th>
                    <th style="width: 10%">Sales</th>
                    <th style="width: 20%">Status & Keterangan</th>
                    <th v-if="unresolvedList.length > 0 && isSupervisor" class="text-center pe-3" style="width: 8%">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in discrepancyPager.state.items" :key="item.id || item.barcode" class="data-row">
                    <!-- Detected At -->
                    <td class="ps-3 text-muted small">
                      {{ formatDate(item.detectedAt) }}
                    </td>
                    <!-- Barcode -->
                    <td>
                      <span class="barcode-badge">{{ item.barcode }}</span>
                    </td>
                    <!-- Jenis -->
                    <td>
                      <span class="badge bg-light-subtle text-danger border px-2 py-1 small text-uppercase">
                        {{ item.category || '-' }}
                      </span>
                    </td>
                    <!-- Invoice No -->
                    <td>
                      <span class="text-dark small fw-semibold">{{ item.invoice_no }}</span>
                    </td>
                    <!-- Tanggal Penjualan -->
                    <td class="small text-muted">
                      {{ formatDate(item.tanggalPenjualan) }}
                    </td>
                    <!-- Web Location -->
                    <td>
                      <span class="badge bg-secondary-subtle text-secondary border px-2 py-1 small">
                        {{ getSubDocLabel(item.webLocation) }}
                      </span>
                    </td>
                    <!-- Sales Name -->
                    <td>
                      <span class="text-dark small">{{ item.namaSales }}</span>
                    </td>
                    <!-- Status & Catatan Resolusi -->
                    <td>
                      <div v-if="item.resolved" class="small">
                        <span class="badge bg-success-subtle text-success border me-1">Selesai</span>
                        <span class="fw-bold text-dark">{{ item.resolvedBy || 'Sistem' }}</span>: 
                        <span class="text-muted italic">{{ item.resolutionNote || '-' }}</span>
                        <span class="d-block text-muted-xs font-monospace mt-1">Selesai: {{ formatDate(item.resolvedAt) }}</span>
                      </div>
                      <div v-else class="small">
                        <span class="badge bg-warning text-dark">Belum Selesai</span>
                      </div>
                    </td>
                    <!-- Actions (Hanya jika belum selesai & Supervisor) -->
                    <td v-if="unresolvedList.length > 0 && isSupervisor" class="text-center pe-3">
                      <button 
                        v-if="!item.resolved"
                        class="btn btn-sm btn-success rounded-pill px-3 py-1 text-white shadow-sm hover-lift d-flex align-items-center gap-1 mx-auto"
                        @click="handleResolve(item)"
                        :disabled="actioning"
                      >
                        <i class="bi bi-check-circle"></i>
                        Selesaikan
                      </button>
                      <span v-else class="text-muted small">-</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Shared Pagination Controls -->
          <div
            v-if="activePagination"
            class="d-flex flex-wrap align-items-center justify-content-between gap-3 px-3 py-3 border-top bg-light-subtle"
          >
            <div class="d-flex align-items-center gap-3 flex-wrap">
              <span class="text-muted small">
                Menampilkan {{ activePagination.state.rangeStart }} - {{ activePagination.state.rangeEnd }} dari {{ activePagination.state.totalItems }} data
              </span>
              <div class="d-flex align-items-center gap-2">
                <span class="text-muted small text-nowrap">Baris per halaman:</span>
                <select
                  :value="activePagination.perPage"
                  @change="activePagination.setPerPage($event.target.value)"
                  class="form-select form-select-sm border shadow-sm"
                  style="width: 75px; height: 31px; padding-top: 2px; padding-bottom: 2px;"
                >
                  <option v-for="opt in [10, 25, 50, 100]" :key="opt" :value="opt">{{ opt }}</option>
                </select>
              </div>
            </div>
            <nav aria-label="Page navigation" v-if="activePagination.state.totalPages > 1">
              <ul class="pagination pagination-sm mb-0">
                <li class="page-item" :class="{ disabled: activePagination.state.page === 1 }">
                  <button
                    type="button"
                    class="page-link"
                    :disabled="activePagination.state.page === 1"
                    @click="activePagination.goToPage(activePagination.state.page - 1)"
                    aria-label="Previous"
                  >
                    <span aria-hidden="true">&laquo;</span>
                  </button>
                </li>
                <li
                  v-for="(page, pIdx) in activePagination.visiblePages"
                  :key="`${page}-${pIdx}`"
                  class="page-item"
                  :class="{ active: activePagination.state.page === page, disabled: page === '...' }"
                >
                  <span v-if="page === '...'" class="page-link">...</span>
                  <button
                    v-else
                    type="button"
                    class="page-link"
                    @click="activePagination.goToPage(page)"
                  >
                    {{ page }}
                  </button>
                </li>
                <li class="page-item" :class="{ disabled: activePagination.state.page === activePagination.state.totalPages }">
                  <button
                    type="button"
                    class="page-link"
                    :disabled="activePagination.state.page === activePagination.state.totalPages"
                    @click="activePagination.goToPage(activePagination.state.page + 1)"
                    aria-label="Next"
                  >
                    <span aria-hidden="true">&raquo;</span>
                  </button>
                </li>
              </ul>
            </nav>
          </div>
        </template>
      </div>
    </div>

    <!-- Modal Detail Riwayat Sales -->
    <div class="modal fade" id="salesDetailModal" tabindex="-1" aria-hidden="true">
      <div class="modal-dialog modal-xl modal-dialog-centered">
        <div class="modal-content border-0 shadow-lg rounded-3">
          <div class="modal-header bg-light border-0 py-3">
            <h5 class="modal-title fw-bold text-dark d-flex align-items-center gap-2">
              <i class="bi bi-person-badge text-primary"></i>
              <span>Riwayat Selisih Stok: {{ selectedSales?.name }}</span>
            </h5>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
          </div>
          <div class="modal-body p-0" style="max-height: 70vh; overflow-y: auto;">
            <div class="table-responsive">
              <table class="table table-hover align-middle mb-0">
                <thead class="table-light sticky-top">
                  <tr>
                    <th class="ps-3" style="width: 12%">Detected At</th>
                    <th style="width: 10%">Barcode</th>
                    <th style="width: 10%">Jenis</th>
                    <th style="width: 15%">No. Faktur</th>
                    <th style="width: 12%">Tanggal Jual</th>
                    <th style="width: 10%">Lokasi Web</th>
                    <th style="width: 10%">Status</th>
                    <th style="width: 25%">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in selectedSales?.items" :key="item.id">
                    <td class="ps-3 text-muted small">
                      {{ formatDate(item.detectedAt) }}
                    </td>
                    <td>
                      <span class="barcode-badge">{{ item.barcode }}</span>
                    </td>
                    <td>
                      <span class="badge bg-danger-subtle text-danger border px-2 py-1 small text-uppercase">
                        {{ item.category || '-' }}
                      </span>
                    </td>
                    <td>
                      <span class="text-dark small fw-semibold">{{ item.invoice_no }}</span>
                    </td>
                    <td class="small text-muted">
                      {{ formatDate(item.tanggalPenjualan) }}
                    </td>
                    <td>
                      <span class="badge bg-secondary-subtle text-secondary border px-2 py-1 small">
                        {{ getSubDocLabel(item.webLocation) }}
                      </span>
                    </td>
                    <td>
                      <span v-if="item.resolved" class="badge bg-success-subtle text-success border px-2 py-1 small">
                        Selesai
                      </span>
                      <span v-else class="badge bg-danger-subtle text-danger border px-2 py-1 small">
                        Belum Selesai
                      </span>
                    </td>
                    <td>
                      <div v-if="item.resolved" class="small">
                        <span class="fw-bold text-dark">{{ item.resolvedBy }}</span>: 
                        <span class="text-muted italic">{{ item.resolutionNote || '-' }}</span>
                        <span class="d-block text-muted-xs font-monospace mt-1">Selesai: {{ formatDate(item.resolvedAt) }}</span>
                      </div>
                      <span v-else class="text-muted small">-</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div class="modal-footer bg-light border-0 py-2">
            <button type="button" class="btn btn-sm btn-secondary rounded-pill px-3" data-bs-dismiss="modal">
              Tutup
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, reactive, onMounted, onUnmounted, computed, watch } from "vue";
import { useAuthStore } from "@/stores/auth";
import { useAlert } from "@/composables/useAlert";
import { fetchBarcodeDiscrepancies, resolveBarcodeDiscrepancy, fetchBarcodeCategory, fetchDailySyncStatsByDate, fetchStaffOptions, resolveSingleIgnoredSyncBarcode, resolveAllBarcodeDiscrepancies } from "@/services/inventory-service";
import { checkBarcodesStatus } from "@/services/barcode-service";
import {
  catalogRevision,
  getCatalogDetailAny,
  getCatalogLocationEntry,
  resolveCatalogDetailsForBarcodes,
  syncCatalogIndex,
} from "@/services/catalog-index-service";
import { formatKadar, formatWeight, normalizeDetailRecord } from "@/utils/catalog-search";
import { formatIsoDateToDmy, parseDmyToIsoDate } from "@/utils/date-input";
import {
  formatLocationLabel,
  readSettingsCache,
  subscribeInventorySettings,
} from "@/services/inventory-setting-service";
import { clampPage, getVisiblePages, paginateItems } from "@/utils/pagination";
import Swal from "sweetalert2";
import { Modal } from "bootstrap";

const props = defineProps({
  tableRows: {
    type: Array,
    default: () => [],
  },
});

const auth = useAuthStore();
const { toast, error: showError } = useAlert();

const internalTableRows = ref([]);

const effectiveTableRows = computed(() => {
  if (Array.isArray(props.tableRows) && props.tableRows.length > 0) {
    return props.tableRows;
  }
  return internalTableRows.value;
});

const currentTab = ref("discrepancies");
const loading = ref(false);
const actioning = ref(false);
const searchQuery = ref("");

const unresolvedList = ref([]);
const resolvedList = ref([]);

const isSupervisor = computed(() => {
  return ["supervisor", "admin"].includes(auth.userRole?.toLowerCase());
});

function getTimestampMs(val) {
  if (!val) return 0;
  const ms = val.toMillis ? val.toMillis() : new Date(val).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

const allDiscrepanciesList = computed(() => {
  return [...unresolvedList.value, ...resolvedList.value].sort(
    (a, b) => getTimestampMs(b.detectedAt) - getTimestampMs(a.detectedAt)
  );
});

function matchesSearch(fields, q) {
  return fields.some((val) => val != null && String(val).toLowerCase().includes(q));
}

const selectedSales = ref(null);

const salesEvaluation = computed(() => {
  const map = {};
  const allDiscrepancies = [...unresolvedList.value, ...resolvedList.value];
  
  allDiscrepancies.forEach(item => {
    const salesName = item.namaSales || "Tanpa Nama";
    if (!map[salesName]) {
      map[salesName] = {
        name: salesName,
        unresolvedCount: 0,
        resolvedCount: 0,
        totalCount: 0,
        items: []
      };
    }
    map[salesName].totalCount++;
    if (item.resolved) {
      map[salesName].resolvedCount++;
    } else {
      map[salesName].unresolvedCount++;
    }
    map[salesName].items.push(item);
  });
  
  return Object.values(map).sort((a, b) => b.unresolvedCount - a.unresolvedCount || b.totalCount - a.totalCount);
});

function showSalesDetails(sales) {
  selectedSales.value = sales;
  const el = document.getElementById("salesDetailModal");
  if (el) {
    const modal = Modal.getOrCreateInstance(el);
    modal.show();
  }
}

// ── Export Evaluasi Sales Section ──
const exportMonth = ref(
  new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Makassar" }).substring(0, 7)
);
const exporting = ref(false);

function getItemYearMonth(dateVal) {
  if (!dateVal) return "";
  let d;
  if (dateVal.toDate) {
    d = dateVal.toDate();
  } else if (typeof dateVal === "string") {
    if (!dateVal.endsWith("Z") && !dateVal.includes("+") && !dateVal.includes("-", 10)) {
      d = new Date(dateVal.replace(" ", "T") + "Z");
    } else {
      d = new Date(dateVal);
    }
  } else {
    d = new Date(dateVal);
  }
  if (Number.isNaN(d.getTime())) return "";
  const utcMs = d.getTime() + d.getTimezoneOffset() * 60_000;
  const witaDate = new Date(utcMs + (8 * 60 * 60 * 1000));
  const yyyy = witaDate.getFullYear();
  const mm = `${witaDate.getMonth() + 1}`.padStart(2, "0");
  return `${yyyy}-${mm}`;
}

function formatMonthLabel(monthStr) {
  if (!monthStr) return "-";
  const [yyyy, mm] = monthStr.split("-");
  const monthNames = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];
  const mIndex = parseInt(mm, 10) - 1;
  return `${monthNames[mIndex] || mm} ${yyyy}`;
}

const monthlyExportDiscrepancies = computed(() => {
  if (!exportMonth.value) return [];
  const target = exportMonth.value;
  const allDiscrepancies = [...unresolvedList.value, ...resolvedList.value];
  return allDiscrepancies.filter(item => {
    const ym = getItemYearMonth(item.detectedAt || item.tanggalPenjualan);
    return ym === target;
  });
});

const monthlyExportStats = computed(() => {
  let unresolved = 0;
  let resolved = 0;
  monthlyExportDiscrepancies.value.forEach(item => {
    if (item.resolved) resolved++;
    else unresolved++;
  });
  return { unresolved, resolved, total: unresolved + resolved };
});

async function handleExportEvaluationExcel() {
  if (monthlyExportDiscrepancies.value.length === 0) {
    toast("Tidak ada data selisih pada bulan yang dipilih.");
    return;
  }
  exporting.value = true;
  try {
    const XLSX = (await import("xlsx")).default || (await import("xlsx"));
    const wb = XLSX.utils.book_new();

    const monthLabel = formatMonthLabel(exportMonth.value);
    const floorLabel = auth.activeFloor || "Semua Lantai";
    const nowWita = formatDate(new Date());

    // ── SHEET 1: REKAPITULASI EVALUASI SALES ──
    const salesMap = {};
    monthlyExportDiscrepancies.value.forEach(item => {
      const salesName = item.namaSales || "Tanpa Nama";
      if (!salesMap[salesName]) {
        salesMap[salesName] = {
          name: salesName,
          unresolvedCount: 0,
          resolvedCount: 0,
          totalCount: 0
        };
      }
      salesMap[salesName].totalCount++;
      if (item.resolved) {
        salesMap[salesName].resolvedCount++;
      } else {
        salesMap[salesName].unresolvedCount++;
      }
    });

    const sortedSales = Object.values(salesMap).sort(
      (a, b) => b.unresolvedCount - a.unresolvedCount || b.totalCount - a.totalCount
    );

    let totalUnresolved = 0;
    let totalResolved = 0;
    let grandTotal = 0;

    const sheet1Rows = [
      ["DATA SELISIH SCAN BARCODE"],
      [`Periode: ${monthLabel}`],
      [`Lantai: ${floorLabel}`],
      [`Waktu Export: ${nowWita} WITA`],
      [],
      ["No", "Nama Sales", "Selisih Aktif", "Terselesaikan", "Total Selisih"]
    ];

    sortedSales.forEach((s, idx) => {
      totalUnresolved += s.unresolvedCount;
      totalResolved += s.resolvedCount;
      grandTotal += s.totalCount;
      sheet1Rows.push([
        idx + 1,
        s.name,
        s.unresolvedCount,
        s.resolvedCount,
        s.totalCount
      ]);
    });

    // Baris Total
    sheet1Rows.push([
      "TOTAL",
      "",
      totalUnresolved,
      totalResolved,
      grandTotal
    ]);

    const ws1 = XLSX.utils.aoa_to_sheet(sheet1Rows);
    ws1["!cols"] = [
      { wch: 8 },   // No
      { wch: 28 },  // Nama Sales
      { wch: 18 },  // Selisih Aktif
      { wch: 18 },  // Terselesaikan
      { wch: 18 }   // Total Selisih
    ];
    XLSX.utils.book_append_sheet(wb, ws1, "Rekap Evaluasi Sales");

    // ── SHEET 2: RINCIAN DETAIL SELISIH ──
    const sheet2Rows = [
      ["RINCIAN DETAIL SELISIH STOK"],
      [`Periode: ${monthLabel}`],
      [`Lantai: ${floorLabel}`],
      [`Waktu Export: ${nowWita} WITA`],
      [],
      [
        "No",
        "Waktu Terdeteksi",
        "Barcode",
        "Jenis Barang",
        "No. Faktur",
        "Tanggal Jual",
        "Lokasi di Web",
        "Nama Sales",
        "Status",
        "Diselesaikan Oleh",
        "Waktu Selesai",
        "Keterangan / Alasan"
      ]
    ];

    const sortedDiscrepancies = [...monthlyExportDiscrepancies.value].sort((a, b) => {
      const timeA = a.detectedAt?.toDate ? a.detectedAt.toDate().getTime() : new Date(a.detectedAt || 0).getTime();
      const timeB = b.detectedAt?.toDate ? b.detectedAt.toDate().getTime() : new Date(b.detectedAt || 0).getTime();
      return timeB - timeA;
    });

    sortedDiscrepancies.forEach((item, idx) => {
      sheet2Rows.push([
        idx + 1,
        formatDate(item.detectedAt),
        item.barcode || "-",
        item.category || "-",
        item.invoice_no || "-",
        formatDate(item.tanggalPenjualan),
        getSubDocLabel(item.webLocation),
        item.namaSales || "Tanpa Nama",
        item.resolved ? "Selesai" : "Belum Selesai",
        item.resolved ? (item.resolvedBy || "-") : "-",
        item.resolved ? formatDate(item.resolvedAt) : "-",
        item.resolved ? (item.resolutionNote || "-") : "-"
      ]);
    });

    const ws2 = XLSX.utils.aoa_to_sheet(sheet2Rows);
    ws2["!cols"] = [
      { wch: 6 },   // No
      { wch: 20 },  // Waktu Terdeteksi
      { wch: 14 },  // Barcode
      { wch: 18 },  // Jenis Barang
      { wch: 18 },  // No. Faktur
      { wch: 18 },  // Tanggal Jual
      { wch: 16 },  // Lokasi di Web
      { wch: 20 },  // Nama Sales
      { wch: 16 },  // Status
      { wch: 20 },  // Diselesaikan Oleh
      { wch: 20 },  // Waktu Selesai
      { wch: 35 }   // Keterangan / Alasan
    ];
    XLSX.utils.book_append_sheet(wb, ws2, "Rincian Detail Selisih");

    // Write file
    const safeFloor = (auth.activeFloor || "stok").replace(/[^a-zA-Z0-9_-]/g, "_");
    const fileName = `Evaluasi_Selisih_Stok_${safeFloor}_${exportMonth.value}.xlsx`;
    XLSX.writeFile(wb, fileName);
    toast("Laporan evaluasi berhasil diexport.");
  } catch (err) {
    console.error("Gagal export Excel:", err);
    showError("Gagal mengexport file Excel", err.message);
  } finally {
    exporting.value = false;
  }
}

const filteredList = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return allDiscrepanciesList.value;
  return allDiscrepanciesList.value.filter(item =>
    matchesSearch([item.barcode, item.invoice_no, item.namaSales], q)
  );
});

function getSubDocLabel(key) {
  return formatLocationLabel(key, effectiveTableRows.value);
}

function formatDate(value) {
  if (!value) return "-";
  let d;
  if (value.toDate) {
    d = value.toDate();
  } else if (typeof value === "string") {
    // Paksa parsing sebagai UTC jika string tanggal tidak memiliki offset zona waktu
    if (!value.endsWith("Z") && !value.includes("+") && !value.includes("-", 10)) {
      d = new Date(value.replace(" ", "T") + "Z");
    } else {
      d = new Date(value);
    }
  } else {
    d = new Date(value);
  }
  
  if (Number.isNaN(d.getTime())) return "-";
  
  // Selalu geser waktu ke zona waktu WITA (UTC+8)
  const utcMs = d.getTime() + d.getTimezoneOffset() * 60_000;
  const witaDate = new Date(utcMs + (8 * 60 * 60 * 1000));
  const dd = `${witaDate.getDate()}`.padStart(2, "0");
  const mm = `${witaDate.getMonth() + 1}`.padStart(2, "0");
  const yyyy = witaDate.getFullYear();
  const hh = `${witaDate.getHours()}`.padStart(2, "0");
  const mi = `${witaDate.getMinutes()}`.padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

async function loadData({ silent = false } = {}) {
  if (!auth.activeFloor) return;
  if (!silent) loading.value = true;
  try {
    const floorId = auth.activeFloor;
    const allDocs = await fetchBarcodeDiscrepancies({ floorId, resolved: null, maxResults: 100 });

    // Resolve missing categories from local catalog index first before hitting Firestore
    const missingCatBarcodes = [
      ...new Set(
        allDocs
          .filter((item) => item.barcode && (!item.category || item.category === "-"))
          .map((item) => String(item.barcode).trim().toUpperCase())
      ),
    ];

    const categoryMap = {};
    if (missingCatBarcodes.length > 0) {
      await syncCatalogIndex(floorId, { syncDetails: false }).catch(() => {});
      const unindexedBarcodes = [];
      missingCatBarcodes.forEach((bc) => {
        const entry = getCatalogLocationEntry(floorId, bc);
        if (Array.isArray(entry) && entry[1]) {
          categoryMap[bc] = String(entry[1]).trim().toUpperCase();
        } else {
          unindexedBarcodes.push(bc);
        }
      });

      if (unindexedBarcodes.length > 0) {
        const missingFallback = [];
        for (let i = 0; i < unindexedBarcodes.length; i += 200) {
          const chunk = unindexedBarcodes.slice(i, i + 200);
          try {
            const res = await checkBarcodesStatus(chunk, floorId);
            const resolvedSet = new Set();
            if (res && Array.isArray(res.results)) {
              res.results.forEach((item) => {
                if (item.category) {
                  categoryMap[item.barcode] = String(item.category).trim().toUpperCase();
                  resolvedSet.add(item.barcode);
                }
              });
            }
            chunk.forEach((bc) => {
              if (!resolvedSet.has(bc) && !categoryMap[bc]) missingFallback.push(bc);
            });
          } catch {
            missingFallback.push(...chunk);
          }
        }
        if (missingFallback.length > 0) {
          await Promise.all(
            missingFallback.map(async (bc) => {
              categoryMap[bc] = await fetchBarcodeCategory(floorId, bc);
            })
          );
        }
      }
    }

    allDocs.forEach((item) => {
      if (!item.category || item.category === "-") {
        const bc = String(item.barcode || "").trim().toUpperCase();
        const resolvedCat = categoryMap[bc];
        item.category = resolvedCat && resolvedCat !== "-" ? resolvedCat : "-";
      }
    });

    unresolvedList.value = allDocs.filter(item => !item.resolved);
    resolvedList.value = allDocs.filter(item => Boolean(item.resolved));
  } catch (e) {
    showError("Gagal memuat data selisih", e.message);
  } finally {
    if (!silent) loading.value = false;
  }
}

async function handleResolveAllDiscrepancies() {
  const result = await Swal.fire({
    title: "Selesaikan Semua Selisih?",
    html: `
      <div class="text-start small text-muted">
        <p class="mb-2">Sistem akan memproses <strong>${unresolvedList.value.length} barcode selisih</strong> di lantai ${auth.activeFloor}:</p>
        <ul class="ps-3 mb-2">
          <li>Seluruh barcode yang berstatus selisih (misal: sudah posting, brankas, display) akan diubah menjadi <strong>Laku (Terjual)</strong>.</li>
          <li>Stok pada masing-masing lokasi asal barcode akan dipotong secara otomatis.</li>
          <li>Seluruh laporan selisih aktif akan ditandai sebagai <strong>Selesai</strong>.</li>
        </ul>
      </div>
    `,
    icon: "question",
    showCancelButton: true,
    confirmButtonText: "Ya, Selesaikan Semua",
    cancelButtonText: "Batal",
    confirmButtonColor: "#198754",
    cancelButtonColor: "#6c757d",
  });

  if (!result.isConfirmed) return;

  actioning.value = true;
  try {
    const res = await resolveAllBarcodeDiscrepancies(
      auth.activeFloor,
      auth.user?.username || auth.user?.displayName || "Supervisor"
    );
    if (res.success) {
      toast(res.message);
      await loadData();
    }
  } catch (err) {
    showError("Gagal menyelesaikan selisih", err.message);
  } finally {
    actioning.value = false;
  }
}

const resolvingIgnored = ref(false);

async function handleResolveSingleIgnored(item) {
  const result = await Swal.fire({
    title: `Tandai ${item.barcode} Terjual?`,
    text: `Barcode ${item.barcode} akan dipindahkan dari Display ke lokasi Terjual (Laku) dan stok Display akan dipotong 1.`,
    icon: "question",
    showCancelButton: true,
    confirmButtonText: "Ya, Tandai Terjual",
    cancelButtonText: "Batal",
    confirmButtonColor: "#dc3545",
  });

  if (!result.isConfirmed) return;

  resolvingIgnored.value = true;
  try {
    await resolveSingleIgnoredSyncBarcode(
      auth.activeFloor,
      item,
      selectedDate.value,
      auth.user?.username || auth.user?.displayName || "Supervisor"
    );
    toast(`Barcode ${item.barcode} berhasil dipindahkan ke Terjual.`);
    await loadSyncStats();
    await loadData({ silent: true });
  } catch (err) {
    showError("Gagal menandai terjual", err.message);
  } finally {
    resolvingIgnored.value = false;
  }
}

async function handleResolve(item) {
  let staffList = [];
  try {
    staffList = await fetchStaffOptions({ floorId: auth.activeFloor });
  } catch (err) {
    console.error("Gagal memuat staff:", err);
  }

  const staffOptionsHtml = staffList
    .map(name => `<option value="${name}">${name}</option>`)
    .join("");

  const { value: formValues } = await Swal.fire({
    title: "Selesaikan Selisih Stok",
    html: `
      <div class="text-start">
        <p class="small text-muted mb-3">Selesaikan selisih barcode <b>${item.barcode}</b>.</p>
        
        <div class="mb-3">
          <label class="form-label small fw-bold text-secondary">Nama Sales</label>
          <select id="swal-sales-select" class="form-select form-select-sm border-2 rounded-2">
            <option value="">-- Pilih Nama Sales --</option>
            ${staffOptionsHtml}
          </select>
        </div>
        
        <div class="mb-2">
          <label class="form-label small fw-bold text-secondary">Keterangan / Alasan</label>
          <textarea id="swal-note-input" class="form-control form-control-sm border-2 rounded-2" rows="2" placeholder="Tulis keterangan (misal: Display terjual, lupa mutasi)..."></textarea>
        </div>
      </div>
    `,
    focusConfirm: false,
    showCancelButton: true,
    confirmButtonText: "Selesaikan",
    cancelButtonText: "Batal",
    confirmButtonColor: "#198754",
    preConfirm: () => {
      const salesSelect = document.getElementById("swal-sales-select");
      const noteInput = document.getElementById("swal-note-input");
      
      const sales = salesSelect ? salesSelect.value.trim() : "";
      const note = noteInput ? noteInput.value.trim() : "";
      
      if (!sales) {
        Swal.showValidationMessage("Nama Sales wajib dipilih!");
        return false;
      }
      if (!note) {
        Swal.showValidationMessage("Keterangan wajib diisi!");
        return false;
      }
      return { sales, note };
    }
  });

  if (!formValues) return;
  const { sales, note } = formValues;

  actioning.value = true;
  try {
    const floorId = auth.activeFloor;

    await resolveBarcodeDiscrepancy({
      floorId,
      discrepancyId: item.id,
      resolvedBy: sales,
      note
    });

    // Optimistic local update to instantly refresh UI
    unresolvedList.value = unresolvedList.value.filter(u => u.id !== item.id);
    const resolvedItem = {
      ...item,
      resolved: true,
      resolvedAt: new Date().toISOString(),
      resolvedBy: sales,
      resolutionNote: note
    };
    resolvedList.value = [resolvedItem, ...resolvedList.value];

    toast("Berhasil menyelesaikan laporan selisih.");
    
    // Background sync without loader
    setTimeout(async () => {
      await loadData({ silent: true });
    }, 800);
  } catch (e) {
    showError("Gagal memproses resolusi", e.message);
  } finally {
    actioning.value = false;
  }
}

function createPagination(itemsRef, initialPerPage = 10) {
  const page = ref(1);
  const perPage = ref(initialPerPage);
  const state = computed(() => paginateItems(itemsRef.value, page.value, perPage.value));
  const visiblePages = computed(() => getVisiblePages(state.value.page, state.value.totalPages));

  watch(perPage, () => {
    page.value = 1;
  });

  watch(
    () => state.value.totalPages,
    (max) => {
      if (page.value > max) page.value = max;
    }
  );

  function goToPage(nextPage) {
    page.value = clampPage(nextPage, state.value.totalPages);
  }

  function setPerPage(nextPerPage) {
    perPage.value = Number(nextPerPage) || initialPerPage;
    page.value = 1;
  }

  return reactive({ page, perPage, state, visiblePages, goToPage, setPerPage });
}

const selectedDate = ref(new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Makassar" }));
const selectedDateDisplay = ref(formatIsoDateToDmy(selectedDate.value));
const syncDateInvalid = ref(false);
const dateDisplayInputRef = ref(null);
const nativeDateInputRef = ref(null);
const syncStatsLoading = ref(false);
const syncDetailsLoading = ref(false);
const syncStatsData = ref(null);
let syncDetailsRequestId = 0;

function openNativeDatePicker() {
  const el = nativeDateInputRef.value;
  if (!el) return;
  if (typeof el.showPicker === "function") {
    try {
      el.showPicker();
      return;
    } catch {
      // Fallback below if showPicker is unavailable or blocked
    }
  }
  el.focus();
  el.click();
}

function handleNativeDateChange(event) {
  const iso = event.target?.value;
  if (!iso) return;
  selectedDate.value = iso;
  selectedDateDisplay.value = formatIsoDateToDmy(iso);
  syncDateInvalid.value = false;
}

function commitDateDisplay() {
  const parsed = parseDmyToIsoDate(selectedDateDisplay.value);
  if (!parsed) {
    syncDateInvalid.value = true;
    return false;
  }
  selectedDate.value = parsed;
  selectedDateDisplay.value = formatIsoDateToDmy(parsed);
  syncDateInvalid.value = false;
  return true;
}

function handleSyncDateSubmit() {
  if (!commitDateDisplay()) {
    dateDisplayInputRef.value?.focus();
    return;
  }
  loadSyncStats();
}

const enrichedSyncItems = computed(() => {
  catalogRevision.value;
  if (!syncStatsData.value || !Array.isArray(syncStatsData.value.items)) return [];
  const floorId = auth.activeFloor;
  return syncStatsData.value.items.map((item) => {
    const rawDetail = floorId ? getCatalogDetailAny(floorId, item.barcode) : null;
    const detail = normalizeDetailRecord(rawDetail);
    return {
      ...item,
      namaBarang: detail.n || "-",
      kadarLabel: formatKadar(detail.k),
      beratLabel: formatWeight(detail.b),
    };
  });
});

const filteredSyncItems = computed(() => {
  const q = searchQuery.value.trim().toLowerCase();
  if (!q) return enrichedSyncItems.value;
  return enrichedSyncItems.value.filter((item) =>
    matchesSearch(
      [item.barcode, item.invoice_no, item.namaBarang, item.salesName, item.dihapus_oleh],
      q
    )
  );
});

const discrepancyPager = createPagination(filteredList, 10);
const syncPager = createPagination(filteredSyncItems, 10);

const activePagination = computed(() => {
  if (loading.value) return null;
  if (currentTab.value === "discrepancies" && filteredList.value.length > 0) {
    return discrepancyPager;
  }
  if (
    currentTab.value === "syncStats" &&
    !syncStatsLoading.value &&
    syncStatsData.value &&
    filteredSyncItems.value.length > 0
  ) {
    return syncPager;
  }
  return null;
});

async function resolveSyncStatsDetails(floorId, items, dateId) {
  const barcodes = [...new Set((items || []).map((it) => it.barcode).filter(Boolean))];
  const requestId = ++syncDetailsRequestId;
  if (!floorId || barcodes.length === 0) {
    syncDetailsLoading.value = false;
    return;
  }

  syncDetailsLoading.value = true;
  try {
    await syncCatalogIndex(floorId).catch(() => {});
    if (requestId !== syncDetailsRequestId) return;

    await resolveCatalogDetailsForBarcodes(floorId, barcodes, {
      hintTimestamps: dateId ? [`${dateId}T12:00:00+08:00`] : [],
      isInactiveLog: true,
    });
  } catch (err) {
    console.warn("Gagal memuat detail katalog riwayat sinkronisasi:", err);
  } finally {
    if (requestId === syncDetailsRequestId) {
      syncDetailsLoading.value = false;
    }
  }
}

async function loadSyncStats() {
  if (!auth.activeFloor || !selectedDate.value) return;
  syncDetailsRequestId++;
  syncDetailsLoading.value = false;
  syncStatsLoading.value = true;
  syncStatsData.value = null;
  syncPager.page = 1;
  const floorId = auth.activeFloor;
  const dateId = selectedDate.value;
  try {
    const res = await fetchDailySyncStatsByDate(floorId, dateId);
    syncStatsData.value = res;
    if (!res) {
      toast("Tidak ada data sinkronisasi untuk tanggal ini.");
    } else if (Array.isArray(res.items) && res.items.length > 0) {
      resolveSyncStatsDetails(floorId, res.items, dateId);
    }
  } catch (e) {
    showError("Gagal memuat data sinkronisasi", e.message);
  } finally {
    syncStatsLoading.value = false;
  }
}

watch(searchQuery, () => {
  discrepancyPager.page = 1;
  syncPager.page = 1;
});

let unsubscribeSettings = null;

function setupSettingsListener(floorId) {
  if (unsubscribeSettings) {
    unsubscribeSettings();
    unsubscribeSettings = null;
  }
  if (!floorId) return;
  const cached = readSettingsCache(floorId);
  if (cached?.tableRows) {
    internalTableRows.value = cached.tableRows;
  }
  unsubscribeSettings = subscribeInventorySettings(
    (settings) => {
      if (settings?.tableRows) {
        internalTableRows.value = settings.tableRows;
      }
    },
    null,
    floorId
  );
}

watch(() => auth.activeFloor, (newFloor) => {
  discrepancyPager.page = 1;
  loadData();
  setupSettingsListener(newFloor);
  if (currentTab.value === 'syncStats') {
    loadSyncStats();
  } else {
    syncStatsData.value = null;
  }
});

watch(currentTab, (newTab) => {
  if (newTab === 'syncStats') {
    loadSyncStats();
  }
});

onMounted(() => {
  loadData();
  setupSettingsListener(auth.activeFloor);
});

onUnmounted(() => {
  if (unsubscribeSettings) {
    unsubscribeSettings();
    unsubscribeSettings = null;
  }
});
</script>

<style scoped>
.uppercase-label {
  text-transform: uppercase;
  letter-spacing: 0.05em;
  font-size: 0.7rem;
}
.stat-icon {
  width: 50px;
  height: 50px;
}
.bg-glass-warning {
  background: linear-gradient(135deg, rgba(255, 193, 7, 0.1) 0%, rgba(255, 193, 7, 0.05) 100%);
  border: 1px solid rgba(255, 193, 7, 0.15) !important;
}
.bg-glass-info {
  background: linear-gradient(135deg, rgba(13, 110, 253, 0.1) 0%, rgba(13, 110, 253, 0.05) 100%);
  border: 1px solid rgba(13, 110, 253, 0.15) !important;
}
.bg-glass-success {
  background: linear-gradient(135deg, rgba(25, 135, 84, 0.1) 0%, rgba(25, 135, 84, 0.05) 100%);
  border: 1px solid rgba(25, 135, 84, 0.15) !important;
}
.bg-light-warning {
  background-color: rgba(255, 193, 7, 0.15);
}
.bg-light-info {
  background-color: rgba(13, 110, 253, 0.15);
}
.bg-light-success {
  background-color: rgba(25, 135, 84, 0.15);
}
.bg-light-danger {
  background-color: rgba(220, 53, 69, 0.1);
}
.icon-box {
  width: 42px;
  height: 42px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.barcode-badge {
  background-color: #f8f9fa;
  border: 1px solid #dee2e6;
  color: #212529;
  font-family: monospace;
  font-size: 0.8rem;
  padding: 3px 8px;
  border-radius: 6px;
  font-weight: 600;
}
.search-input {
  transition: all 0.2s ease;
}
.search-input:focus {
  background-color: #fff !important;
  box-shadow: 0 0 0 0.25rem rgba(13, 110, 253, 0.15);
}
.hover-lift {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.hover-lift:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.08);
}
.data-row {
  transition: background-color 0.15s ease;
}
.data-row:hover {
  background-color: rgba(248, 249, 250, 0.8) !important;
}
.spinner-spin {
  animation: spin 1s linear infinite;
}
.italic {
  font-style: italic;
}
.text-muted-xs {
  font-size: 0.7rem;
  color: #6c757d;
}
@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* Segmented Control Tabs */
.custom-tabs-nav {
  display: flex;
  gap: 6px;
  padding: 6px;
  background-color: #f8f9fa;
  border: 1px solid #e9ecef;
  border-radius: 14px;
  width: fit-content;
  margin-bottom: 0;
  padding-left: 6px;
  padding-right: 6px;
}
.custom-tab-item {
  list-style: none;
}
.custom-tab-btn {
  background: transparent;
  border: none;
  color: #6c757d;
  font-weight: 600;
  font-size: 0.85rem;
  padding: 8px 16px;
  border-radius: 10px;
  transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
  display: flex;
  align-items: center;
  gap: 8px;
  cursor: pointer;
  position: relative;
}
.custom-tab-btn i {
  font-size: 0.95rem;
  opacity: 0.85;
}
.custom-tab-btn:hover {
  color: #212529;
  background-color: rgba(0, 0, 0, 0.04);
}
.custom-tab-btn.active {
  color: #ffffff;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  transform: translateY(-1px);
}
.custom-tab-btn.active.unresolved {
  background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%);
  box-shadow: 0 4px 12px rgba(245, 158, 11, 0.25);
}
.custom-tab-btn.active.resolved {
  background: linear-gradient(135deg, #10b981 0%, #059669 100%);
  box-shadow: 0 4px 12px rgba(16, 185, 129, 0.25);
}
.custom-tab-btn.active.salesEvaluation {
  background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
  box-shadow: 0 4px 12px rgba(99, 102, 241, 0.25);
}
.custom-tab-btn.active.syncStats {
  background: linear-gradient(135deg, #3b82f6 0%, #2563eb 100%);
  box-shadow: 0 4px 12px rgba(59, 130, 246, 0.25);
}
.custom-tab-btn .badge-count {
  font-size: 0.75rem;
  padding: 1px 6px;
  border-radius: 20px;
  background-color: rgba(255, 255, 255, 0.25);
  color: #fff;
  font-weight: 700;
}
.custom-tab-btn:not(.active) .badge-count {
  background-color: #f1f3f5;
  border: 1px solid #dee2e6;
  color: #495057;
}

/* Custom Refresh Button */
.btn-refresh-custom {
  background: #ffffff;
  border: 1px solid #dee2e6;
  color: #495057;
  font-weight: 600;
  font-size: 0.85rem;
  padding: 6px 14px;
  border-radius: 10px;
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  display: flex;
  align-items: center;
  gap: 6px;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.02);
}
.btn-refresh-custom:hover:not(:disabled) {
  color: #0d6efd;
  background-color: #f8f9fa;
  border-color: #c5dcfa;
  box-shadow: 0 4px 10px rgba(13, 110, 253, 0.08);
  transform: translateY(-1px);
}
.btn-refresh-custom:active:not(:disabled) {
  transform: translateY(0);
}
.btn-refresh-custom:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
.btn-refresh-custom .bi-arrow-clockwise {
  font-size: 1rem;
  transition: transform 0.3s ease;
}
.btn-refresh-custom:hover:not(:disabled) .bi-arrow-clockwise {
  transform: rotate(45deg);
}
.sync-date-group {
  position: relative;
}
.sync-date-picker-btn:hover {
  color: #0d6efd;
  background-color: #f8f9fa !important;
}
/* Anchor native calendar popup directly over the input group without capturing clicks */
.sync-native-date-input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  pointer-events: none;
}
</style>
