<template>
  <div class="container-fluid py-3 stock-page">
    <div class="page-header mb-3 d-flex flex-wrap justify-content-between align-items-center gap-2">
      <div>
        <h1 class="mb-1">
          <i class="bi bi-archive me-2 text-dark"></i>
          Manajemen Stok
        </h1>
        <nav aria-label="breadcrumb">
          <ol class="breadcrumb mb-0">
            <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
            <li class="breadcrumb-item"><router-link to="/inventory/manajemen">Inventory</router-link></li>
            <li class="breadcrumb-item active" aria-current="page">Manajemen Stok</li>
          </ol>
        </nav>
      </div>

      <div
        v-if="isExternalEnabled"
        class="p-1 bg-light rounded-pill d-inline-flex align-items-center border shadow-sm"
        role="group"
        aria-label="Pilih mode manajemen stok"
      >
        <button
          type="button"
          class="btn btn-sm rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
          :class="!isExternalMode ? 'btn-primary shadow-sm' : 'btn-light text-secondary border-0 bg-transparent'"
          :aria-pressed="!isExternalMode"
          :disabled="saving"
          @click="switchStockScope('toko')"
        >
          <i class="bi bi-shop" aria-hidden="true"></i>
          <span>Stok Toko</span>
        </button>
        <button
          type="button"
          class="btn btn-sm rounded-pill px-3 fw-semibold d-inline-flex align-items-center gap-1"
          :class="isExternalMode ? 'btn-warning text-dark shadow-sm' : 'btn-light text-secondary border-0 bg-transparent'"
          :aria-pressed="isExternalMode"
          :disabled="saving"
          @click="switchStockScope('external')"
        >
          <i class="bi bi-box2-heart" aria-hidden="true"></i>
          <span>{{ externalLabel }}</span>
        </button>
      </div>
    </div>
    
    <div v-if="loading" class="text-center py-5">
      <div class="spinner-border text-warning" role="status"></div>
      <p class="mt-2 text-muted small">Memuat data stok...</p>
    </div>

    <template v-else>
      <!-- Pill Navigation for Aggregate vs Physical Barcode -->
      <div v-if="isBarcodeEnabled" class="d-flex justify-content-center mb-4">
        <div class="main-pills-container" role="tablist" aria-label="Menu Manajemen Stok">
          <button
            v-for="nav in mainNavTabs"
            :key="nav.id"
            type="button"
            role="tab"
            :aria-selected="mainTab === nav.id"
            class="main-pill-btn"
            :class="{ 'active': mainTab === nav.id }"
            @click="mainTab = nav.id"
          >
            <i :class="nav.icon" aria-hidden="true"></i>
            <span>{{ nav.label }}</span>
            <span v-if="nav.badge > 0" class="main-pill-badge">{{ nav.badge }}</span>
          </button>
        </div>
      </div>

      <!-- Stok Agregat Content -->
      <div v-if="mainTab === 'agregat'">
        <div class="summary-grid mb-3" :style="summaryGridStyle">
          <div
            v-for="card in summaryCards"
            :key="card.id"
            class="summary-grid-item"
            @click="activeTab = card.id"
          >
            <article
              class="jewelry-summary-card"
              :class="{
                'is-active': activeTab === card.id,
                'status-klop': getStockDiff(card.id) === 0,
                'status-kurang': getStockDiff(card.id) < 0,
                'status-lebih': getStockDiff(card.id) > 0,
              }"
              :style="getCardDynamicStyle(card.id)"
            >
              <!-- Top Accent Stripe with Dynamic Color from Settings -->
              <div class="card-accent-stripe"></div>

              <div class="card-inner">
                <!-- Top Header: Category Icon, Name, and Status Badge Pill -->
                <div class="card-top-row">
                  <div class="category-meta">
                    <div class="category-icon-box">
                      <!-- Kalung -->
                      <svg v-if="getCategoryIconType(card.id) === 'kalung'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <path d="M5 4c0 7 3.5 12 7 12s7-5 7-12"></path>
                        <circle cx="12" cy="18" fill="currentColor" r="1.8"></circle>
                        <path d="M12 16v0"></path>
                      </svg>
                      <!-- Liontin -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'liontin'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <path d="M12 2v6"></path>
                        <circle cx="12" cy="8" r="1.5"></circle>
                        <path d="M12 10l-4 6 4 5 4-5-4-6z" fill="currentColor" fill-opacity="0.15"></path>
                      </svg>
                      <!-- Anting -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'anting'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <path d="M7 3a4 4 0 0 1 4 4v4a2 2 0 1 1-4 0V7"></path>
                        <path d="M17 3a4 4 0 0 1 4 4v4a2 2 0 1 1-4 0V7"></path>
                        <circle cx="7" cy="18" fill="currentColor" r="1.8"></circle>
                        <circle cx="17" cy="18" fill="currentColor" r="1.8"></circle>
                      </svg>
                      <!-- Cincin -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'cincin'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <circle cx="12" cy="14" r="6.5"></circle>
                        <path d="M9 7.5l3-3.5 3 3.5" fill="currentColor" fill-opacity="0.2"></path>
                      </svg>
                      <!-- Hala -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'hala'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" viewBox="0 0 24 24">
                        <ellipse cx="12" cy="12" rx="9" ry="6"></ellipse>
                        <circle cx="6" cy="12" fill="currentColor" r="1.5"></circle>
                        <circle cx="18" cy="12" fill="currentColor" r="1.5"></circle>
                      </svg>
                      <!-- Gelang -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'gelang'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="7.5"></circle>
                        <path d="M12 4.5v2"></path>
                        <path d="M12 17.5v2"></path>
                      </svg>
                      <!-- Giwang -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'giwang'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <circle cx="8" cy="12" r="2.5"></circle>
                        <circle cx="16" cy="12" r="2.5"></circle>
                      </svg>
                      <!-- Berlian -->
                      <svg v-else-if="getCategoryIconType(card.id) === 'berlian'" class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <polygon points="6 3 18 3 22 9 12 21 2 9"></polygon>
                        <line x1="2" y1="9" x2="22" y2="9"></line>
                        <line x1="12" y1="21" x2="6" y2="3"></line>
                        <line x1="12" y1="21" x2="18" y2="3"></line>
                      </svg>
                      <!-- Default -->
                      <svg v-else class="jewelry-icon" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" viewBox="0 0 24 24">
                        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect>
                        <line x1="12" y1="8" x2="12" y2="16"></line>
                        <line x1="8" y1="12" x2="16" y2="12"></line>
                      </svg>
                    </div>
                    <div class="category-info">
                      <h3 class="category-name">{{ card.summaryLabel || card.label }}</h3>
                    </div>
                  </div>

                  <!-- Status Pill Badge -->
                  <div
                    class="status-pill"
                    :class="{
                      'pill-klop': getStockDiff(card.id) === 0,
                      'pill-kurang': getStockDiff(card.id) < 0,
                      'pill-lebih': getStockDiff(card.id) > 0,
                    }"
                  >
                    <template v-if="getStockDiff(card.id) === 0">KLOP</template>
                    <template v-else-if="getStockDiff(card.id) < 0">{{ getStockDiff(card.id) }} pcs</template>
                    <template v-else>+{{ getStockDiff(card.id) }} pcs</template>
                  </div>
                </div>

                <!-- Body: Hero Metric (Stok Fisik) -->
                <div class="card-metric-section">
                  <span class="metric-label">Total Fisik Barang</span>
                  <div class="metric-value-wrap">
                    <span class="metric-number">{{ (summary[card.id]?.fisik ?? 0).toLocaleString('id-ID') }}</span>
                    <span class="metric-unit">pcs</span>
                  </div>
                </div>

                <!-- Footer: System Stock Comparison -->
                <div class="card-bottom-row">
                  <span class="system-stock-text">
                    Sistem Desktop : <strong>{{ (summary[card.id]?.komputer ?? 0).toLocaleString('id-ID') }} pcs</strong>
                  </span>
                  <button
                    v-if="getCardDetailModeReactive(card.id) !== 'default'"
                    type="button"
                    class="card-detail-btn"
                    :aria-label="`Lihat rincian ${card.label}`"
                    @click.stop="openSummaryDetailModal(card.id)"
                  >
                    <i class="bi bi-list-ul" aria-hidden="true"></i>
                    <span>Detail</span>
                  </button>
                </div>
              </div>
            </article>
          </div>
        </div>

        <!-- Section Stok Fisik per Kategori & Data Sales Tidak Scan Barcode -->
        <div class="row g-3 mb-4">
          <!-- Kolom Kiri: Stok Fisik per Kategori (col-8 jika barcode aktif, col-12 jika nonaktif) -->
          <div :class="isBarcodeEnabled ? 'col-12 col-lg-8 d-flex flex-column' : 'col-12 d-flex flex-column'">
            <div class="stock-surface-card overflow-hidden h-100 d-flex flex-column">
              <!-- Card Header -->
              <div class="card-header bg-white border-0 pt-3 pb-2 px-3 px-md-4 d-flex justify-content-between align-items-center flex-wrap gap-2">
                <div class="d-flex align-items-center gap-2">
                  <div class="header-icon-pill" aria-hidden="true">
                    <i class="bi bi-box-seam fs-6"></i>
                  </div>
                  <div>
                    <h6 class="mb-0 fw-bold text-dark fs-6">Data Stok per Kategori</h6>
                    <small class="text-muted" style="font-size: 0.75rem;">Rincian Stok Barang Realtime</small>
                  </div>
                </div>
                <div v-if="isBarcodeEnabled" class="d-flex align-items-center gap-2 flex-wrap">
                  <button type="button" class="scan-cta-btn" @click="openQuickScanModal" :disabled="loading">
                    <span>Scan Barcode di Sini</span>
                    <span class="scan-cta-orb" aria-hidden="true">
                      <i class="bi bi-qr-code-scan"></i>
                    </span>
                  </button>
                </div>
              </div>

              <!-- Card Body -->
              <div class="card-body px-3 px-md-4 pt-2 pb-3 d-flex flex-column gap-3 flex-grow-1">
                <ul v-if="hasTabs" class="nav cat-tabs-strip justify-content-center mb-0" role="tablist">
                  <li v-for="tab in tabs" :key="tab.id" class="nav-item">
                    <button
                      type="button"
                      role="tab"
                      :aria-selected="activeTab === tab.id"
                      class="cat-tab-btn"
                      :class="{ active: activeTab === tab.id }"
                      @click="activeTab = tab.id"
                    >
                      {{ tab.label }}
                    </button>
                  </li>
                </ul>

                <div v-if="hasTabs" class="stock-table-wrap flex-grow-1">
                  <div v-if="!isComputerTab" class="table-responsive">
                    <table class="table stock-table align-middle mb-0">
                      <thead>
                        <tr>
                          <th class="ps-3" style="width: 44px">No</th>
                          <th>Jenis</th>
                          <th v-if="isBarcodeEnabled" class="text-center">Rincian Barcode</th>
                          <th class="text-center">Jumlah</th>
                          <th class="text-center">Aksi</th>
                          <th class="text-center">Riwayat</th>
                          <th class="text-center pe-3">Terakhir Update</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(sub, idx) in tableRows" :key="sub.key">
                          <td class="ps-3 text-muted fw-semibold">{{ idx + 1 }}</td>
                          <td class="fw-semibold text-dark">{{ sub.label }}</td>
                          <td v-if="isBarcodeEnabled" class="text-center">
                            <button
                              type="button"
                              class="action-pill-btn action-pill-primary"
                              @click="openBarcodeRincianModal(activeTab, sub)"
                            >
                              <i class="bi bi-qr-code-scan" aria-hidden="true"></i>
                              <span>Lihat</span>
                            </button>
                          </td>
                          <td class="text-center">
                            <span class="qty-pill qty-pill-success">{{ getQty(activeTab, sub.key) }}</span>
                          </td>
                          <td class="text-center">
                            <button
                              v-if="!isBarcodeEnabled || sub.key === 'barang-display'"
                              type="button"
                              class="action-pill-btn action-pill-success"
                              @click="openUpdateModal(activeTab, sub)"
                            >
                              <i class="bi bi-pencil" aria-hidden="true"></i>
                              <span>Update</span>
                            </button>
                            <span v-else class="text-muted small">-</span>
                          </td>
                          <td class="text-center">
                            <button type="button" class="action-pill-btn action-pill-info" aria-label="Lihat riwayat" @click="openHistoryModal(activeTab, sub)">
                              <i class="bi bi-clock-history" aria-hidden="true"></i>
                            </button>
                          </td>
                          <td class="text-center pe-3 text-muted small">
                            {{ formatDate(getItem(sub.key, activeTab)?.lastUpdated) }}
                          </td>
                        </tr>
                      </tbody>
                      <tfoot>
                        <tr class="stock-tfoot-row fw-bold">
                          <td class="ps-3" :colspan="isBarcodeEnabled ? 3 : 2">Total Fisik</td>
                          <td class="text-center tabular-num">{{ summary[activeTab]?.fisik ?? 0 }}</td>
                          <td colspan="3" class="text-center pe-3">
                            <span class="badge rounded-pill px-3 py-1" :class="`bg-${summary[activeTab]?.status.cls ?? 'secondary'}`">
                              {{ summary[activeTab]?.status.label ?? "-" }}
                            </span>
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  <div v-else class="table-responsive">
                    <table class="table stock-table align-middle mb-0">
                      <thead>
                        <tr>
                          <th class="ps-3" style="width: 44px">No</th>
                          <th>Jenis Barang</th>
                          <th class="text-center">Jumlah</th>
                          <th class="text-center">Aksi</th>
                          <th class="text-center pe-3">Terakhir Update</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr v-for="(card, idx) in nonComputerCards" :key="card.id">
                          <td class="ps-3 text-muted fw-semibold">{{ idx + 1 }}</td>
                          <td class="fw-semibold text-dark">{{ card.label }}</td>
                          <td class="text-center">
                            <span class="qty-pill qty-pill-primary">{{ getQty(card.id, "stok-komputer") }}</span>
                          </td>
                          <td class="text-center">
                            <button type="button" class="action-pill-btn action-pill-primary" @click="openKomputerModal(card.id)">
                              <i class="bi bi-pencil" aria-hidden="true"></i>
                              <span>Update</span>
                            </button>
                          </td>
                          <td class="text-center pe-3 text-muted small">
                            {{ formatDate(getItem("stok-komputer", card.id)?.lastUpdated) }}
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>
                <div v-else class="alert alert-warning mb-0">
                  Belum ada tab aktif. Silakan aktifkan card di halaman pengaturan.
                </div>
              </div>
            </div>
          </div>

          <!-- Kolom Kanan: Data Sales Tidak Scan Barcode (col-4) -->
          <div v-if="isBarcodeEnabled" class="col-12 col-lg-4 d-flex flex-column">
            <UnscannedSalesWidget class="flex-grow-1" />
          </div>
        </div>

      </div>

      <!-- Lacak Barang (Riwayat Pindah Data) Content -->
      <div v-else-if="mainTab === 'lacakFisik'">
        <MutationLog :can-view-details="canAccessCatalog" :cards="nonComputerCards" />
      </div>

      <!-- Stok Opname Content -->
      <div v-else-if="mainTab === 'stokOpname'">
        <StockOpname
          :cards="nonComputerCards"
          :locations="tableRows.filter((r) => r.key !== 'barang-display')"
          :color-types="COLOR_TYPES"
          :color-labels="COLOR_LABELS"
          :hala-types="HALA_TYPES"
          :hala-labels="HALA_LABELS"
          :staff-options="staffOptions"
        />
      </div>

      <!-- Laporan Selisih Content -->
      <div v-else-if="mainTab === 'selisihStok' && canAccessDiscrepancy">
        <DiscrepancyDashboard :table-rows="tableRows" />
      </div>

      <!-- Cari Barang Content -->
      <div v-else-if="mainTab === 'cariBarang' && canAccessCatalog">
        <CatalogSearchPanel
          :active-floor="auth.activeFloor"
          :table-rows="tableRows"
          :cards="nonComputerCards"
          :stock-stamp="latestPhysicalStockStamp"
        />
      </div>

      <!-- Keep ClipManager mounted once visited so tab switches avoid re-subscribing clipCodes -->
      <div v-if="hasVisitedKlipTab" v-show="mainTab === 'klipBarang'">
        <ClipManager
          :staff-options="staffOptions"
          :cards="nonComputerCards"
          :table-rows="tableRows"
          :color-types="COLOR_TYPES"
          :color-labels="COLOR_LABELS"
          :hala-types="HALA_TYPES"
          :hala-labels="HALA_LABELS"
        />
      </div>
    </template>

    <!-- Unified Modal for Manual Physical Stock Updates -->
    <StockUpdateModal
      :main-cat="updateForm.mainCat"
      :sub-doc="updateForm.subDoc"
      :sub-label="updateForm.subLabel"
      :quantity="updateForm.quantity"
      :original-details="updateForm.originalDetails"
      :detail-mode="updateForm.detailMode"
      :color-types="COLOR_TYPES"
      :color-labels="COLOR_LABELS"
      :hala-types="HALA_TYPES"
      :hala-labels="HALA_LABELS"
      :staff-options="staffOptions"
      :saving="saving"
      @submit="submitStockUpdate"
    />

    <!-- Unified Modal for Computer Stock Updates -->
    <KomputerUpdateModal
      :main-cat="komputerForm.mainCat"
      :detail-mode="komputerForm.detailMode"
      :quantity="komputerForm.quantity"
      :initial-details="komputerForm.details"
      :detail-types="komputerForm.detailTypes"
      :detail-labels="komputerForm.detailLabels"
      :saving="saving"
      @submit="submitKomputerUpdate"
    />

    <!-- Modal for Barcode Scanning Mutator -->
    <BarcodeUpdateModal
      :main-cat="barcodeForm.mainCat"
      :sub-doc="barcodeForm.subDoc"
      :sub-label="barcodeForm.subLabel"
      :is-quick-scan="barcodeForm.isQuickScan"
      :table-rows="tableRows"
      :staff-options="staffOptions"
      :color-types="COLOR_TYPES"
      :color-labels="COLOR_LABELS"
      :hala-types="HALA_TYPES"
      :hala-labels="HALA_LABELS"
      :active-floor="auth.activeFloor"
      :user-role="auth.userRole"
      :cards="nonComputerCards"
      @success="handleBarcodeUpdateSuccess"
    />

    <!-- Modal for Showing Local History Logs -->
    <HistoryModal
      :main-cat="historyInfo.mainCat"
      :sub-label="historyInfo.subLabel"
      :history-list="historyList"
      :color-labels="COLOR_LABELS"
      :hala-labels="HALA_LABELS"
      :active-floor="auth.activeFloor"
      :can-view-details="canAccessCatalog"
    />

    <!-- Modal for Displaying Detailed Barcode Pagination -->
    <BarcodeRincianModal
      :main-cat="rincianForm.mainCat"
      :location="rincianForm.location"
      :location-label="rincianForm.locationLabel"
      :stock-data="stockData"
      :active-floor="auth.activeFloor"
      :user-role="auth.userRole"
      :is-supervisor-or-admin="isSupervisorOrAdmin"
      :can-view-details="canAccessCatalog"
      :color-types="COLOR_TYPES"
      :color-labels="COLOR_LABELS"
      :hala-types="HALA_TYPES"
      :hala-labels="HALA_LABELS"
      @reverted="handleRevertSuccess"
    />

    <!-- Modal Rincian Warna / Jenis Perhiasan dari Card Summary -->
    <SummaryDetailModal
      :card-id="summaryDetailMeta.cardId"
      :card-label="summaryDetailMeta.cardLabel"
      :detail-mode="summaryDetailMeta.detailMode"
      :breakdown="summaryDetailMeta.breakdown"
    />
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { Modal } from "bootstrap";
import { useAlert } from "@/composables/useAlert";
import { useAuthStore } from "@/stores/auth";

// Sub-components
import StockUpdateModal from "@/components/inventory/StockUpdateModal.vue";
import KomputerUpdateModal from "@/components/inventory/KomputerUpdateModal.vue";
import BarcodeUpdateModal from "@/components/inventory/BarcodeUpdateModal.vue";
import HistoryModal from "@/components/inventory/HistoryModal.vue";
import BarcodeRincianModal from "@/components/inventory/BarcodeRincianModal.vue";
import SummaryDetailModal from "@/components/inventory/SummaryDetailModal.vue";

// Barcode-tracking specific components
import MutationLog from "@/components/inventory/barcode-tracking/MutationLog.vue";
import StockOpname from "@/components/inventory/barcode-tracking/StockOpname.vue";
import ClipManager from "@/components/inventory/barcode-tracking/ClipManager.vue";
import DiscrepancyDashboard from "@/components/inventory/barcode-tracking/DiscrepancyDashboard.vue";
import UnscannedSalesWidget from "@/components/inventory/barcode-tracking/UnscannedSalesWidget.vue";
import CatalogSearchPanel from "@/components/inventory/barcode-tracking/CatalogSearchPanel.vue";
import { useBarcodeDiscrepancies } from "@/composables/useBarcodeDiscrepancies";

import {
  calcFisikTotal,
  fetchAllStockData,
  getStockStatus,
  subscribeStocksRealtime,
  fetchStaffOptions,
  updateKomputerStock,
  updateStockItem,
  getCardDetailMode,
} from "@/services/inventory-service";
import {
  ensureInventorySettings,
  normalizeInventorySettings,
  subscribeInventorySettings,
  readSettingsCache,
  resolveScopedCards,
  resolveScopedTableRows,
} from "@/services/inventory-setting-service";
import { getStockScopeCollections, getScopedStockCacheKey } from "@/utils/inventory-ops";
import {
  catalogRevision,
  getBarcodeCountsByLocationAndCategory,
  getBarcodeDetailCountsByLocationAndCategory,
  hasCatalogLocationIndex,
  syncCatalogIndex,
} from "@/services/catalog-index-service";
import {
  buildSummaryDetailBreakdown,
  canonicalizeLocation,
  extractLatestPhysicalStockStamp,
  hasFeatureUserAccess,
} from "@/utils/catalog-search";

const { toast, error: showError } = useAlert();
const auth = useAuthStore();


const CACHE_KEY_PREFIX = "melati-stock-cache-v2";
const CACHE_TTL = 5 * 60 * 1000;
const stockScope = ref("toko");

function getCacheFloorId() {
  return String(auth.activeFloor || "").trim().toUpperCase();
}

function getCacheKey(scope = activeScopeKey.value) {
  return getScopedStockCacheKey(CACHE_KEY_PREFIX, getCacheFloorId(), scope);
}

function readCache(scope = activeScopeKey.value) {
  const cacheKey = getCacheKey(scope);
  if (!cacheKey) return null;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.timestamp || !parsed?.data) return null;
    if (Date.now() - parsed.timestamp > CACHE_TTL) return null;
    if (parsed.floorId && parsed.floorId !== getCacheFloorId()) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeCache(data, scope = activeScopeKey.value) {
  const cacheKey = getCacheKey(scope);
  if (!cacheKey) return;
  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        floorId: getCacheFloorId(),
        timestamp: Date.now(),
        data,
      }),
    );
  } catch {
    // ignore local storage errors
  }
}

const initialSettings = readSettingsCache(auth.activeFloor) || normalizeInventorySettings({}, auth.activeFloor);
const initialCache = readCache("toko");
const loading = ref(!initialCache);
const saving = ref(false);
const stockData = ref(initialCache || {});
const staffOptions = ref([]);
const displaySettings = ref(initialSettings);
const initialActiveTab = initialSettings?.cards?.find((c) => c.enabled)?.id || "";
const activeTab = ref(initialActiveTab);

const COLOR_TYPES = computed(() => {
  if (displaySettings.value?.colorTypes) {
    return displaySettings.value.colorTypes.map((c) => c.key);
  }
  return ["HIJAU", "BIRU", "PUTIH", "PINK", "KUNING"];
});

const COLOR_LABELS = computed(() => {
  if (displaySettings.value?.colorTypes) {
    const labels = {};
    displaySettings.value.colorTypes.forEach((c) => {
      labels[c.key] = c.label;
    });
    return labels;
  }
  return { HIJAU: "Hijau", BIRU: "Biru", PUTIH: "Putih", PINK: "Pink", KUNING: "Kuning" };
});

const HALA_TYPES = computed(() => {
  if (displaySettings.value?.halaTypes) {
    return displaySettings.value.halaTypes.map((c) => c.key);
  }
  return ["KA", "LA", "AN", "CA", "SA", "GA"];
});

const HALA_LABELS = computed(() => {
  if (displaySettings.value?.halaTypes) {
    const labels = {};
    displaySettings.value.halaTypes.forEach((c) => {
      labels[c.key] = c.label;
    });
    return labels;
  }
  return { KA: "Kalung", LA: "Liontin", AN: "Anting", CA: "Cincin", SA: "Giwang", GA: "Gelang" };
});

const modalMap = new Map();

let unsubRealtime = null;
let unsubSettings = null;

const mainTab = ref("agregat"); // "agregat" or "lacakFisik"
const hasVisitedKlipTab = ref(false);
watch(mainTab, (tab) => {
  if (tab === "klipBarang") hasVisitedKlipTab.value = true;
  if (tab === "agregat") syncBarcodeCounts();
});

// Modals State Holders
const updateForm = ref({
  mainCat: "",
  subDoc: "",
  subLabel: "",
  quantity: 0,
  originalDetails: {},
  detailMode: "default",
});

const komputerForm = ref({
  mainCat: "",
  detailMode: "default",
  quantity: 0,
  details: {},
  detailTypes: [],
  detailLabels: {},
});

const barcodeForm = ref({
  mainCat: "",
  subDoc: "",
  subLabel: "",
  isQuickScan: false,
});

const historyInfo = ref({ mainCat: "", subLabel: "" });
const historyList = ref([]);

const rincianForm = ref({
  mainCat: "",
  location: "",
  locationLabel: "",
});

const externalStockConfig = computed(() => displaySettings.value?.externalStock || { enabled: false, label: "Ayu Gold" });
const isExternalEnabled = computed(() => !!externalStockConfig.value?.enabled);
const isExternalMode = computed(() => isExternalEnabled.value && stockScope.value === "external");
const activeScopeKey = computed(() => (isExternalMode.value ? "external" : "toko"));
const externalLabel = computed(() => externalStockConfig.value?.label || "Ayu Gold");

const isBarcodeEnabled = computed(() => {
  return isExternalMode.value ? false : !!displaySettings.value?.barcodeEnabled;
});

const barcodeCountsByLocCat = computed(() => {
  catalogRevision.value;
  if (!isBarcodeEnabled.value || !hasCatalogLocationIndex(auth.activeFloor)) return null;
  return getBarcodeCountsByLocationAndCategory(auth.activeFloor);
});

const barcodeDetailCountsByLocCat = computed(() => {
  catalogRevision.value;
  if (!isBarcodeEnabled.value || !hasCatalogLocationIndex(auth.activeFloor)) return null;
  return getBarcodeDetailCountsByLocationAndCategory(auth.activeFloor);
});

function syncBarcodeCounts() {
  if (!auth.activeFloor || !isBarcodeEnabled.value) return;
  syncCatalogIndex(auth.activeFloor, { syncDetails: false }).catch(() => {});
}

watch(
  () => [auth.activeFloor, isBarcodeEnabled.value],
  ([floor, enabled]) => {
    if (floor && enabled) syncBarcodeCounts();
  },
  { immediate: true }
);

const enabledCards = computed(() =>
  resolveScopedCards(displaySettings.value.cards, activeScopeKey.value, externalLabel.value),
);
const nonComputerCards = computed(() => enabledCards.value.filter((card) => card.type !== "computer"));
const summaryCards = computed(() => nonComputerCards.value.filter((card) => card.showInSummary !== false));
const tabs = computed(() => enabledCards.value);
const hasTabs = computed(() => tabs.value.length > 0);
const tableRows = computed(() => resolveScopedTableRows(displaySettings.value.tableRows, activeScopeKey.value));
const isComputerTab = computed(() => getCardType(activeTab.value) === "computer");
const isSupervisorOrAdmin = computed(() => ["supervisor", "admin"].includes(auth.userRole?.toLowerCase()));
const canAccessDiscrepancy = computed(() =>
  hasFeatureUserAccess(displaySettings.value?.discrepancyAccessUsers, auth.userRole, auth.user)
);
const canAccessCatalog = computed(() =>
  hasFeatureUserAccess(displaySettings.value?.catalogAccessUsers, auth.userRole, auth.user)
);
const latestPhysicalStockStamp = computed(() => extractLatestPhysicalStockStamp(stockData.value));
const barcodeDiscrepanciesStore = useBarcodeDiscrepancies();
const unresolvedDiscrepanciesCount = barcodeDiscrepanciesStore.unresolvedCount;

const mainNavTabs = computed(() => [
  { id: "agregat", label: "Stok Summary", icon: "bi bi-grid-3x3-gap" },
  ...(canAccessCatalog.value ? [{ id: "cariBarang", label: "Cari Barang", icon: "bi bi-search" }] : []),
  { id: "lacakFisik", label: "Lacak Barang", icon: "bi bi-arrow-left-right" },
  { id: "stokOpname", label: "Stok Opname", icon: "bi bi-clipboard-check" },
  { id: "klipBarang", label: "Klip Barcode", icon: "bi bi-paperclip" },
  ...(canAccessDiscrepancy.value
    ? [{ id: "selisihStok", label: "Laporan Selisih", icon: "bi bi-shield-exclamation", badge: unresolvedDiscrepanciesCount.value }]
    : []),
]);

const summaryGridStyle = computed(() => {
  const grid = displaySettings.value.summaryGrid || {};
  if (isExternalMode.value) {
    return {
      "--summary-md-cols": "3",
      "--summary-lg-cols": "3",
      "--summary-xl-cols": "3",
      "--summary-gap": `${grid.gap || 12}px`,
    };
  }
  return {
    "--summary-md-cols": String(grid.md || 2),
    "--summary-lg-cols": String(grid.lg || 3),
    "--summary-xl-cols": String(grid.xl || 3),
    "--summary-gap": `${grid.gap || 12}px`,
  };
});

const summary = computed(() => {
  const out = {};
  nonComputerCards.value.forEach((card) => {
    const cat = card.id;
    const fisik = barcodeCountsByLocCat.value
      ? tableRows.value.reduce((sum, row) => sum + getQty(cat, row.key), 0)
      : calcFisikTotal(stockData.value, cat, tableRows.value, getScopedDetailMode(cat));
    const komputer = toInt(stockData.value["stok-komputer"]?.[cat]?.quantity);
    out[cat] = {
      fisik,
      komputer,
      status: getStockStatus(fisik, komputer),
    };
  });
  return out;
});

function toInt(value) {
  return parseInt(value, 10) || 0;
}

function getScopedDetailMode(mainCat) {
  if (isExternalMode.value) return "default";
  return getCardDetailMode(mainCat);
}

function getCardById(id) {
  return enabledCards.value.find((card) => card.id === id) || displaySettings.value.cards.find((card) => card.id === id) || null;
}

function getCardType(id) {
  return getCardById(id)?.type || "simple";
}

function getCardDetailModeReactive(cardId) {
  if (isExternalMode.value) return "default";
  const card = getCardById(cardId);
  if (card) {
    const mode = String(card.detailMode || "").trim().toLowerCase();
    if (mode === "color" || mode === "hala" || mode === "default") return mode;
    if (card.type === "color") return "color";
    if (card.type === "hala") return "hala";
    return "default";
  }
  return getCardDetailMode(cardId);
}

const summaryDetailCat = ref("");

const summaryDetailMeta = computed(() => {
  const cat = summaryDetailCat.value;
  if (!cat) {
    return {
      cardId: "",
      cardLabel: "",
      detailMode: "default",
      breakdown: { rows: [], totalFisik: 0, totalKomputer: 0, totalDiff: 0 },
    };
  }
  const card = getCardById(cat);
  const detailMode = getCardDetailModeReactive(cat);
  const isHala = detailMode === "hala";
  return {
    cardId: cat,
    cardLabel: card?.label || cat,
    detailMode,
    breakdown: buildSummaryDetailBreakdown({
      category: cat,
      detailMode,
      types: isHala ? HALA_TYPES.value : COLOR_TYPES.value,
      labels: isHala ? HALA_LABELS.value : COLOR_LABELS.value,
      stockData: stockData.value,
      tableRows: tableRows.value,
      barcodeDetailCountsByLocCat: barcodeDetailCountsByLocCat.value,
    }),
  };
});

function openSummaryDetailModal(cardId) {
  summaryDetailCat.value = cardId;
  showModal("summaryDetailModal");
}

function getStockDiff(cardId) {
  const fisik = toInt(summary.value?.[cardId]?.fisik);
  const komputer = toInt(summary.value?.[cardId]?.komputer);
  return fisik - komputer;
}

function hexToRgba(hex, alpha = 0.15) {
  if (!hex || typeof hex !== "string" || hex.length < 7) {
    return `rgba(238, 247, 255, ${alpha})`;
  }
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) {
    return `rgba(238, 247, 255, ${alpha})`;
  }
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function getCardDynamicStyle(cardId) {
  const card = getCardById(cardId);
  const start = card?.colorStart || "#eef7ff";
  const end = card?.colorEnd || "#8cc8ff";
  return {
    "--card-color-start": start,
    "--card-color-end": end,
    "--card-color-start-alpha": hexToRgba(start, 0.16),
  };
}

function getCategoryIconType(cardId = "") {
  const id = String(cardId).toUpperCase();
  if (id.includes("KALUNG")) return "kalung";
  if (id.includes("LIONTIN")) return "liontin";
  if (id.includes("ANTING")) return "anting";
  if (id.includes("CINCIN")) return "cincin";
  if (id.includes("HALA") || id.includes("SDW")) return "hala";
  if (id.includes("GELANG")) return "gelang";
  if (id.includes("GIWANG")) return "giwang";
  if (id.includes("BERLIAN")) return "berlian";
  return "default";
}

function getItem(subDoc, mainCat) {
  return stockData.value[subDoc]?.[mainCat] || null;
}

function getQty(mainCat, subDoc) {
  const locKey = canonicalizeLocation(subDoc).toLowerCase();
  // Display supports manual edits into stocks/barang-display, so keep reading its stock counter.
  if (subDoc !== "stok-komputer" && locKey !== "barang-display" && barcodeCountsByLocCat.value) {
    const catKey = String(mainCat || "").trim().toUpperCase();
    return barcodeCountsByLocCat.value[locKey]?.[catKey] ?? 0;
  }
  const item = getItem(subDoc, mainCat);
  if (!item) return 0;
  const detailMode = getScopedDetailMode(mainCat);
  if ((detailMode === "color" || detailMode === "hala") && item.details && Object.keys(item.details).length > 0) {
    return Object.values(item.details).reduce((sum, v) => sum + toInt(v), 0);
  }
  return toInt(item.quantity);
}

function formatDate(value) {
  if (!value) return "-";
  let d;
  if (value && typeof value.toDate === "function") d = value.toDate();
  else d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const dd = `${d.getDate()}`.padStart(2, "0");
  const mm = `${d.getMonth() + 1}`.padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = `${d.getHours()}`.padStart(2, "0");
  const mi = `${d.getMinutes()}`.padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

function showModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const modal = Modal.getOrCreateInstance(el);
  modal.show();
  modalMap.set(id, modal);
}

function closeModal(id) {
  const modal = modalMap.get(id) || Modal.getInstance(document.getElementById(id));
  modal?.hide();
}


function sumDetails(details = {}) {
  return Object.values(details).reduce((sum, v) => sum + toInt(v), 0);
}

function normalizeDetails(details = {}) {
  const normalized = {};
  Object.keys(details).forEach((key) => {
    normalized[key] = toInt(details[key]);
  });
  return normalized;
}

function applyLocalUpdate({ subDoc, mainCat, details = null, quantity = null }) {
  const prevSub = stockData.value[subDoc] || {};
  const prevItem = prevSub[mainCat] || {};
  const nextItem = {
    ...prevItem,
    lastUpdated: new Date().toISOString(),
  };

  if (details) {
    const normalized = normalizeDetails(details);
    nextItem.details = normalized;
    nextItem.quantity = sumDetails(normalized);
  } else if (quantity !== null && quantity !== undefined) {
    nextItem.quantity = toInt(quantity);
    if (prevItem.details) nextItem.details = prevItem.details;
  }

  stockData.value = {
    ...stockData.value,
    [subDoc]: {
      ...prevSub,
      [mainCat]: nextItem,
    },
  };
}

async function loadData({ force = false, silent = false } = {}) {
  const targetScope = activeScopeKey.value;
  const { stocksCollection } = getStockScopeCollections(targetScope);
  if (!silent && (!stockData.value || Object.keys(stockData.value).length === 0)) {
    loading.value = true;
  }
  try {
    if (!force) {
      const cacheData = readCache(targetScope);
      if (cacheData) {
        stockData.value = cacheData;
        if (!silent) loading.value = false;
        return;
      }
    }
    const fetched = await fetchAllStockData(auth.activeFloor, stocksCollection);
    if (activeScopeKey.value !== targetScope) return;
    stockData.value = fetched;
    writeCache(stockData.value, targetScope);
  } catch (e) {
    showError("Gagal memuat data stok", e.message);
  } finally {
    if (!silent) loading.value = false;
  }
}

async function loadStaffOptions() {
  try {
    staffOptions.value = await fetchStaffOptions({ floorId: auth.activeFloor });
  } catch {
    staffOptions.value = [];
  }
}

async function syncFloorScopedState() {
  const cachedSettings = readSettingsCache(auth.activeFloor);
  if (cachedSettings) {
    applyDisplaySettings(cachedSettings);
  }

  const targetScope = activeScopeKey.value;
  const cacheData = readCache(targetScope);

  if (cacheData) {
    stockData.value = cacheData;
    loading.value = false;
  } else {
    stockData.value = {};
    loading.value = true;
  }

  setupRealtimeListener();
  setupDisplaySettingsRealtime();

  try {
    await Promise.all([
      !cachedSettings ? loadDisplaySettings() : Promise.resolve(),
      loadStaffOptions(),
    ]);
  } catch (err) {
    console.error("[syncFloorScopedState error]:", err);
  }
}

function switchStockScope(nextScope) {
  if (saving.value) return;
  const target = nextScope === "external" && isExternalEnabled.value ? "external" : "toko";
  if (stockScope.value === target) return;

  ["stockUpdateModal", "komputerUpdateModal", "historyModal", "barcodeUpdateModal", "barcodeRincianModal", "summaryDetailModal"].forEach(closeModal);
  if (target === "external") {
    mainTab.value = "agregat";
  }

  stockScope.value = target;
  ensureActiveTab();
  const cacheData = readCache(target);
  stockData.value = cacheData || {};
  loading.value = !cacheData;
  setupRealtimeListener();
}

function ensureActiveTab() {
  const tabIds = tabs.value.map((card) => card.id);
  if (!tabIds.length) {
    activeTab.value = "";
    return;
  }
  if (!tabIds.includes(activeTab.value)) {
    activeTab.value = tabIds[0];
  }
}

function applyDisplaySettings(payload = {}) {
  displaySettings.value = normalizeInventorySettings(payload, auth.activeFloor);
  ensureActiveTab();
}

async function loadDisplaySettings() {
  try {
    const settings = await ensureInventorySettings(auth.activeFloor);
    applyDisplaySettings(settings);
  } catch (e) {
    showError("Gagal memuat setting manajemen stok", e.message);
  }
}

function setupDisplaySettingsRealtime() {
  if (unsubSettings) unsubSettings();
  unsubSettings = subscribeInventorySettings(
    (data) => {
      applyDisplaySettings(data);
    },
    () => {},
    auth.activeFloor,
  );
}

watch(
  () => auth.activeFloor,
  (newFloor) => {
    barcodeDiscrepanciesStore.initSubscription(newFloor);
  },
  { immediate: true }
);

watch(
  [() => isBarcodeEnabled.value, () => canAccessCatalog.value, () => canAccessDiscrepancy.value],
  ([enabled, allowCatalog, allowDiscrepancy]) => {
    if (!enabled && mainTab.value !== "agregat") {
      mainTab.value = "agregat";
    } else if ((!allowCatalog && mainTab.value === "cariBarang") || (!allowDiscrepancy && mainTab.value === "selisihStok")) {
      mainTab.value = "agregat";
    }
  }
);

watch(isExternalEnabled, (enabled) => {
  if (!enabled && stockScope.value === "external") {
    switchStockScope("toko");
  }
});

function openUpdateModal(mainCat, sub) {
  const detailMode = getScopedDetailMode(mainCat);
  const item = getItem(sub.key, mainCat) || {};
  let originalDetails = {};
  let quantity = 0;

  if (detailMode === "color") {
    COLOR_TYPES.value.forEach((k) => {
      originalDetails[k] = toInt(item.details?.[k]);
    });
    if (item.details) {
      Object.keys(item.details).forEach((k) => {
        if (toInt(item.details[k]) > 0 && !COLOR_TYPES.value.includes(k)) {
          originalDetails[k] = toInt(item.details[k]);
        }
      });
    }
  } else if (detailMode === "hala") {
    HALA_TYPES.value.forEach((k) => {
      originalDetails[k] = toInt(item.details?.[k]);
    });
    if (item.details) {
      Object.keys(item.details).forEach((k) => {
        if (toInt(item.details[k]) > 0 && !HALA_TYPES.value.includes(k)) {
          originalDetails[k] = toInt(item.details[k]);
        }
      });
    }
  } else {
    quantity = getQty(mainCat, sub.key);
  }

  updateForm.value = {
    mainCat,
    subDoc: sub.key,
    subLabel: sub.label,
    quantity,
    originalDetails,
    detailMode,
  };
  showModal("stockUpdateModal");
}

function openQuickScanModal() {
  barcodeForm.value = {
    mainCat: "",
    subDoc: "any",
    subLabel: "Scan Cepat",
    isQuickScan: true,
  };
  showModal("barcodeUpdateModal");
}

function openKomputerModal(mainCat) {
  const item = getItem("stok-komputer", mainCat) || { quantity: 0, details: {} };
  const detailMode = getScopedDetailMode(mainCat);
  let details = {};
  let quantity = 0;
  let detailTypes = [];
  let detailLabels = {};

  if (detailMode === "color" || detailMode === "hala") {
    const types = detailMode === "hala" ? HALA_TYPES.value : COLOR_TYPES.value;
    const labels = detailMode === "hala" ? HALA_LABELS.value : COLOR_LABELS.value;
    
    types.forEach((k) => {
      details[k] = toInt(item.details?.[k]);
    });
    if (item.details) {
      Object.keys(item.details).forEach((k) => {
        if (toInt(item.details[k]) > 0 && !types.includes(k)) {
          details[k] = toInt(item.details[k]);
        }
      });
    }
    
    detailTypes = types;
    detailLabels = labels;
  } else {
    quantity = toInt(item.quantity);
  }

  komputerForm.value = {
    mainCat,
    detailMode,
    quantity,
    details,
    detailTypes,
    detailLabels,
  };
  showModal("komputerUpdateModal");
}

function openHistoryModal(mainCat, sub) {
  historyInfo.value = {
    mainCat,
    subLabel: sub.label,
  };
  const rawHistory = getItem(sub.key, mainCat)?.history || [];
  historyList.value = rawHistory.filter(h => {
    const petugas = String(h.petugas || "").toLowerCase();
    const keterangan = String(h.keterangan || "").toLowerCase();
    const isSync = petugas.includes("sync") || petugas.includes("desktop") || keterangan.includes("sync") || keterangan.includes("kasir desktop");
    return !isSync;
  });
  showModal("historyModal");
}

function openBarcodeRincianModal(mainCat, sub) {
  rincianForm.value = {
    mainCat,
    location: sub.key,
    locationLabel: sub.label,
  };
  showModal("barcodeRincianModal");
}

async function submitStockUpdate({ quantity: qty, details: dets, petugas, keterangan }) {
  saving.value = true;
  const isDefault = updateForm.value.detailMode === "default";
  const { stocksCollection, logsCollection } = getStockScopeCollections(activeScopeKey.value);
  try {
    await updateStockItem({
      subDoc: updateForm.value.subDoc,
      mainCat: updateForm.value.mainCat,
      newQuantity: isDefault ? qty : null,
      newDetails: !isDefault ? dets : null,
      petugas,
      keterangan,
      detailType: !isDefault ? updateForm.value.detailMode : (isExternalMode.value ? "default" : ""),
      floorId: auth.activeFloor,
      stocksCollection,
      logsCollection,
    });
    
    if (!isDefault) {
      applyLocalUpdate({
        subDoc: updateForm.value.subDoc,
        mainCat: updateForm.value.mainCat,
        details: dets,
      });
    }
    closeModal("stockUpdateModal");
    toast("Stok berhasil diperbarui");
  } catch (e) {
    showError("Gagal update stok", e.message);
  } finally {
    saving.value = false;
  }
}

async function submitKomputerUpdate({ quantity: qty, details: dets }) {
  saving.value = true;
  const isDefault = komputerForm.value.detailMode === "default";
  const { stocksCollection } = getStockScopeCollections(activeScopeKey.value);
  try {
    await updateKomputerStock({
      mainCat: komputerForm.value.mainCat,
      newQuantity: isDefault ? qty : null,
      newDetails: !isDefault ? dets : null,
      detailType: !isDefault ? komputerForm.value.detailMode : (isExternalMode.value ? "default" : ""),
      floorId: auth.activeFloor,
      stocksCollection,
    });
    closeModal("komputerUpdateModal");
    toast("Stok komputer diperbarui");
  } catch (e) {
    showError("Gagal update stok komputer", e.message);
  } finally {
    saving.value = false;
  }
}

async function handleBarcodeUpdateSuccess() {
  syncBarcodeCounts();
  if (!unsubRealtime) {
    await loadData({ force: true, silent: true });
  }
}

async function handleRevertSuccess(payload) {
  if (!payload || payload.syncOnly) {
    syncBarcodeCounts();
    return;
  }
  const { category, location, subType } = payload;
  // Optimistic local stock update for responsive feedback
  const prevSub = stockData.value[location] || {};
  const prevItem = prevSub[category] || {};
  const nextItem = {
    ...prevItem,
    lastUpdated: new Date().toISOString(),
  };
  if (subType && nextItem.details) {
    const curDetailQty = parseInt(nextItem.details[subType], 10) || 0;
    nextItem.details = {
      ...nextItem.details,
      [subType]: Math.max(0, curDetailQty - 1),
    };
    nextItem.quantity = Object.values(nextItem.details).reduce((sum, v) => sum + (parseInt(v, 10) || 0), 0);
  } else {
    const curQty = parseInt(nextItem.quantity, 10) || 0;
    nextItem.quantity = Math.max(0, curQty - 1);
  }
  
  stockData.value = {
    ...stockData.value,
    [location]: {
      ...prevSub,
      [category]: nextItem,
    },
  };
}

function setupRealtimeListener() {
  if (unsubRealtime) unsubRealtime();
  const targetScope = activeScopeKey.value;
  const { stocksCollection } = getStockScopeCollections(targetScope);
  unsubRealtime = subscribeStocksRealtime(
    (incoming) => {
      if (activeScopeKey.value !== targetScope) return;
      stockData.value = incoming;
      writeCache(stockData.value, targetScope);
      loading.value = false;
    },
    auth.activeFloor,
    (err) => {
      loading.value = false;
      showError("Gagal menyinkronkan data stok", err?.message || "Terjadi kesalahan");
    },
    stocksCollection,
  );
}

function handleStorageSync(event) {
  const cacheKey = getCacheKey();
  if (!cacheKey || event.key !== cacheKey || !event.newValue) return;
  try {
    const parsed = JSON.parse(event.newValue);
    if (!parsed?.data) return;
    if (parsed.floorId && parsed.floorId !== getCacheFloorId()) return;
    stockData.value = parsed.data;
  } catch {}
}

async function handleStockReload() {
  if (!unsubRealtime) {
    await loadData({ force: true, silent: true });
  }
}

onMounted(async () => {
  await syncFloorScopedState();
  window.addEventListener("storage", handleStorageSync);
  window.addEventListener("melati-stock-reload", handleStockReload);
});

watch(
  () => auth.activeFloor,
  async (nextFloor, previousFloor) => {
    if (!nextFloor || nextFloor === previousFloor) return;
    await syncFloorScopedState();
  },
);

onUnmounted(() => {
  if (unsubRealtime) unsubRealtime();
  if (unsubSettings) unsubSettings();
  barcodeDiscrepanciesStore.stopSubscription();
  window.removeEventListener("storage", handleStorageSync);
  window.removeEventListener("melati-stock-reload", handleStockReload);
});
</script>

<style scoped>
.stock-page {
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
  font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
}

.tabular-num {
  font-variant-numeric: tabular-nums;
}

/* Main Navigation Pill Tray */
.main-pills-container {
  display: inline-flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px;
  padding: 4px;
  background: rgba(15, 23, 42, 0.04);
  border: 1px solid rgba(15, 23, 42, 0.05);
  border-radius: 1.15rem;
}

.main-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 0;
  border-radius: 0.9rem;
  padding: 8px 16px;
  font-size: 0.85rem;
  font-weight: 700;
  color: #64748b;
  background: transparent;
  cursor: pointer;
  transition: transform 0.3s var(--ease), background-color 0.3s var(--ease), color 0.3s var(--ease), box-shadow 0.3s var(--ease);
}

.main-pill-btn:hover:not(.active) {
  color: #0f172a;
  background: rgba(255, 255, 255, 0.55);
}

.main-pill-btn:active {
  transform: scale(0.98);
}

.main-pill-btn:focus-visible,
.cat-tab-btn:focus-visible,
.action-pill-btn:focus-visible,
.scan-cta-btn:focus-visible {
  outline: 2px solid #4361ee;
  outline-offset: 2px;
}

.main-pill-btn.active {
  background: #ffffff;
  color: #3f37c9;
  box-shadow: 0 2px 6px -2px rgba(15, 23, 42, 0.1);
}

.main-pill-badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 999px;
  background: #dc2626;
  color: #ffffff;
  font-size: 0.66rem;
  font-weight: 800;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

/* Summary Grid & Modern Low-Shadow Cards */
.summary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--summary-gap, 12px);
}

@media (min-width: 768px) {
  .summary-grid { grid-template-columns: repeat(var(--summary-md-cols, 2), minmax(0, 1fr)); }
}

@media (min-width: 992px) {
  .summary-grid { grid-template-columns: repeat(var(--summary-lg-cols, 3), minmax(0, 1fr)); }
}

@media (min-width: 1200px) {
  .summary-grid { grid-template-columns: repeat(var(--summary-xl-cols, 3), minmax(0, 1fr)); }
}

.summary-grid-item {
  min-width: 0;
}

.jewelry-summary-card {
  --st-ink: #0f172a;
  --st-bg: rgba(15, 23, 42, 0.06);
  position: relative;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.06);
  border-radius: 1rem;
  box-shadow: 0 2px 8px -4px rgba(15, 23, 42, 0.06);
  cursor: pointer;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: transform 0.32s var(--ease), box-shadow 0.32s var(--ease), border-color 0.32s var(--ease), background-color 0.32s var(--ease);
}

.jewelry-summary-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 18px -8px rgba(15, 23, 42, 0.1);
  border-color: rgba(15, 23, 42, 0.1);
}

.jewelry-summary-card:active {
  transform: scale(0.99);
}

.jewelry-summary-card.is-active {
  background: linear-gradient(180deg, var(--card-color-start-alpha, rgba(238, 247, 255, 0.16)) 0%, #ffffff 72%);
  border-color: var(--card-color-end, #4361ee);
  box-shadow: 0 8px 20px -10px rgba(15, 23, 42, 0.14);
}

.card-accent-stripe {
  height: 3px;
  width: 100%;
  opacity: 0.55;
  background: linear-gradient(90deg, var(--card-color-start, #eef7ff) 0%, var(--card-color-end, #8cc8ff) 100%);
  transition: opacity 0.3s var(--ease);
}

.jewelry-summary-card.is-active .card-accent-stripe,
.jewelry-summary-card:hover .card-accent-stripe {
  opacity: 1;
}

.card-inner {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card-top-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.category-meta {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
}

.category-icon-box {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: linear-gradient(135deg, var(--card-color-start, #eef7ff) 0%, var(--card-color-end, #8cc8ff) 100%);
  color: #1e293b;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.jewelry-icon {
  width: 19px;
  height: 19px;
  color: #1e293b;
}

.category-info {
  min-width: 0;
}

.category-name {
  font-size: 0.92rem;
  font-weight: 700;
  margin: 0;
  letter-spacing: 0.01em;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.status-klop { --st-ink: #047857; --st-bg: rgba(16, 185, 129, 0.1); }
.status-kurang { --st-ink: #dc2626; --st-bg: rgba(220, 38, 38, 0.09); }
.status-lebih { --st-ink: #2563eb; --st-bg: rgba(37, 99, 235, 0.09); }

.status-pill {
  padding: 4px 12px;
  border-radius: 999px;
  font-size: 0.94rem;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  white-space: nowrap;
  flex-shrink: 0;
  font-variant-numeric: tabular-nums;
  background: var(--st-bg);
  color: var(--st-ink);
}

.card-metric-section {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.metric-label {
  font-size: 0.68rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: #64748b;
}

.metric-value-wrap {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.metric-number {
  font-size: 1.7rem;
  font-weight: 800;
  line-height: 1.15;
  letter-spacing: -0.02em;
  font-variant-numeric: tabular-nums;
  color: var(--st-ink);
}

.metric-unit {
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: uppercase;
  color: var(--st-ink);
  opacity: 0.72;
}

.card-bottom-row {
  padding-top: 8px;
  border-top: 1px solid rgba(15, 23, 42, 0.05);
  font-size: 0.78rem;
  color: #64748b;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  flex-wrap: wrap;
}

.card-detail-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  border: 0;
  border-radius: 999px;
  padding: 2px 9px;
  font-size: 0.72rem;
  font-weight: 700;
  color: #3f37c9;
  background: rgba(67, 97, 238, 0.1);
  cursor: pointer;
  transition: background-color 0.25s var(--ease), transform 0.25s var(--ease);
}

.card-detail-btn:hover {
  background: rgba(67, 97, 238, 0.18);
}

.card-detail-btn:active {
  transform: scale(0.96);
}

.card-detail-btn:focus-visible {
  outline: 2px solid #4361ee;
  outline-offset: 2px;
}

.system-stock-text strong {
  color: #1e293b;
  font-variant-numeric: tabular-nums;
}

/* Main Data Table Surface */
.stock-surface-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.06);
  border-radius: 1rem;
  box-shadow: 0 2px 8px -4px rgba(15, 23, 42, 0.06);
}

.header-icon-pill {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(67, 97, 238, 0.1);
  color: #3f37c9;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.scan-cta-btn {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  border: 0;
  border-radius: 999px;
  padding: 5px 5px 5px 16px;
  font-size: 0.82rem;
  font-weight: 700;
  color: #ffffff;
  background: linear-gradient(135deg, #059669, #047857);
  box-shadow: 0 4px 12px -4px rgba(5, 150, 105, 0.35);
  cursor: pointer;
  transition: transform 0.35s var(--ease), box-shadow 0.35s var(--ease);
}

.scan-cta-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 8px 18px -6px rgba(5, 150, 105, 0.42);
}

.scan-cta-btn:active:not(:disabled) {
  transform: scale(0.98);
}

.scan-cta-orb {
  width: 28px;
  height: 28px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.18);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  transition: transform 0.35s var(--ease);
}

.scan-cta-btn:hover:not(:disabled) .scan-cta-orb {
  transform: scale(1.06);
}

/* Modern Category Tab Strip */
.cat-tabs-strip {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  background: #f1f5f9;
  border-radius: 0.85rem;
}

.cat-tab-btn {
  border: 0;
  border-radius: 0.65rem;
  padding: 6px 12px;
  font-size: 0.8rem;
  font-weight: 700;
  color: #64748b;
  background: transparent;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 0.25s var(--ease), color 0.25s var(--ease), box-shadow 0.25s var(--ease);
}

.cat-tab-btn:hover:not(.active) {
  color: #0f172a;
}

.cat-tab-btn.active {
  background: #ffffff;
  color: #0f172a;
  box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}

.stock-table-wrap {
  border: 1px solid rgba(15, 23, 42, 0.05);
  border-radius: 0.85rem;
  overflow: hidden;
}

.stock-table thead th {
  font-size: 0.74rem;
  font-weight: 700;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #64748b;
  background: #f8fafc;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  padding-top: 10px;
  padding-bottom: 10px;
  position: sticky;
  top: 0;
  z-index: 2;
}

.stock-table tbody td {
  border-bottom: 1px solid rgba(15, 23, 42, 0.045);
  padding-top: 9px;
  padding-bottom: 9px;
}

.stock-table tbody tr:hover {
  background: rgba(67, 97, 238, 0.025);
}

.stock-tfoot-row td {
  background: #f8fafc;
  border-top: 1px solid rgba(15, 23, 42, 0.06);
  border-bottom: 0;
  padding-top: 10px;
  padding-bottom: 10px;
}

.qty-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 36px;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.85rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.qty-pill-success {
  background: rgba(16, 185, 129, 0.12);
  color: #047857;
}

.qty-pill-primary {
  background: rgba(67, 97, 238, 0.1);
  color: #3f37c9;
}

.action-pill-btn {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  border: 0;
  border-radius: 999px;
  padding: 5px 11px;
  font-size: 0.78rem;
  font-weight: 700;
  cursor: pointer;
  transition: transform 0.28s var(--ease), background-color 0.28s var(--ease);
}

.action-pill-btn:active {
  transform: scale(0.96);
}

.action-pill-primary {
  background: rgba(67, 97, 238, 0.09);
  color: #3f37c9;
}
.action-pill-primary:hover {
  background: rgba(67, 97, 238, 0.16);
}

.action-pill-success {
  background: rgba(16, 185, 129, 0.11);
  color: #047857;
}
.action-pill-success:hover {
  background: rgba(16, 185, 129, 0.18);
}

.action-pill-info {
  background: rgba(14, 165, 233, 0.11);
  color: #0369a1;
  padding: 5px 9px;
}
.action-pill-info:hover {
  background: rgba(14, 165, 233, 0.19);
}

.table-responsive {
  max-height: none;
}
</style>
