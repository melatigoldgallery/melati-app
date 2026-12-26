<template>
  <div class="modal fade" id="barcodeRincianModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered modal-xl">
      <div class="modal-content rincian-modal-content border-0 overflow-hidden">
        <div class="modal-header py-3 px-4 bg-primary text-white border-0 d-flex align-items-center justify-content-between gap-2">
          <div class="d-flex align-items-center flex-wrap gap-2">
            <span class="modal-header-icon-badge" aria-hidden="true"><i class="bi bi-qr-code-scan"></i></span>
            <h6 class="modal-title fw-bold mb-0">
              Rincian Barcode: {{ mainCat }} - {{ locationLabel }}
            </h6>
            <span v-if="stockMismatchNote" class="header-mismatch-pill">
              {{ stockMismatchNote }}
            </span>
          </div>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Tutup"></button>
        </div>
        <div class="modal-body p-4 rincian-modal-body" style="min-height: 460px;">
          <div
            v-if="isDisplayRestricted"
            class="d-flex align-items-center justify-content-center"
            style="min-height: 380px;"
          >
            <div class="rincian-surface-card text-center p-4 p-md-5" style="max-width: 520px;">
              <div
                class="d-inline-flex align-items-center justify-content-center rounded-circle bg-warning-subtle text-warning-emphasis mb-3"
                style="width: 56px; height: 56px;"
              >
                <i class="bi bi-info-circle-fill fs-3"></i>
              </div>
              <h6 class="fw-bold text-dark mb-2">Rincian Barcode Display Tidak Ditampilkan</h6>
              <p class="text-secondary small mb-0 lh-base">
                Lokasi Display menggunakan metode update stok manual, sehingga rincian barcode tidak ditampilkan agar tidak menimbulkan perbedaan dengan jumlah stok di tabel.
              </p>
            </div>
          </div>

          <template v-else>
          <!-- Sub-tabs based on color / hala types + Tab Semua -->
          <div v-if="modalTabs.length > 0" class="d-flex justify-content-center mb-3">
            <ul class="nav nav-pills scrollable-pills modal-pills">
              <li v-for="tab in modalTabs" :key="tab.key" class="nav-item">
                <button
                  type="button"
                  class="nav-link btn-sm py-1 px-3 rounded-pill fw-semibold d-flex align-items-center gap-1 border-0"
                  :class="getTabClass(tab.key)"
                  :style="getTabStyle(tab.key)"
                  @click="selectModalTab(tab.key)"
                >
                  {{ tab.label }}
                  <span 
                    class="badge ms-1 tabular-num" 
                    :class="getTabBadgeClass(tab.key)"
                    :style="getTabBadgeStyle(tab.key)"
                  >
                    {{ getTabItemCount(tab.key) }}
                  </span>
                </button>
              </li>
            </ul>
          </div>

          <!-- Diagnostic Alert Banner for Cross-Category Search -->
          <div v-if="crossSearchFeedback" class="alert py-2.5 px-3 mb-3 border-0 rounded-3 d-flex align-items-center justify-content-between gap-2" :class="crossSearchFeedback.found ? 'alert-info' : 'alert-warning'">
            <div class="d-flex align-items-center gap-2 small">
              <i class="fs-5" :class="crossSearchFeedback.found ? 'bi bi-info-circle-fill text-primary' : 'bi bi-exclamation-triangle-fill text-warning'"></i>
              <div>
                <span>{{ crossSearchFeedback.message }}</span>
              </div>
            </div>
            <button type="button" class="btn-close btn-sm p-1.5" @click="crossSearchFeedback = null"></button>
          </div>

          <div>
            <div v-if="loadingBarcodes && categoryBarcodes.length === 0" class="text-center py-5">
              <div class="spinner-border text-primary" role="status"></div>
              <p class="mt-2 text-muted small fw-semibold">Memuat daftar barcode {{ mainCat }}...</p>
            </div>
            <div v-else :style="loadingBarcodes ? 'opacity: 0.55; pointer-events: none; transition: opacity 0.15s ease;' : 'transition: opacity 0.15s ease;'">
              <!-- Control Toolbar -->
              <div class="d-flex justify-content-between align-items-center mb-3 flex-wrap gap-2">
                <div class="d-flex align-items-center gap-2 flex-wrap">
                  <!-- Copy active tab / view -->
                  <button 
                    type="button"
                    class="rincian-pill-btn pill-neutral"
                    @click="copyAllBarcodes"
                    :disabled="copyingAll || copyingCategory || currentTabBarcodes.length === 0"
                    :title="`Salin barcode ${activeTabLabel}`"
                  >
                    <span v-if="copyingAll" class="spinner-border spinner-border-sm" role="status"></span>
                    <i v-else class="bi bi-clipboard"></i>
                    <span>Salin {{ activeTabLabel }} ({{ Number(currentTabBarcodes.length).toLocaleString('id-ID') }})</span>
                  </button>

                  <!-- Copy all colors of this main category -->
                  <button 
                    v-if="modalTabs.length > 0 && activeModalTab !== 'SEMUA'"
                    type="button"
                    class="rincian-pill-btn pill-indigo"
                    @click="copyAllCategoryBarcodes"
                    :disabled="copyingCategory || copyingAll || categoryBarcodes.length === 0"
                    :title="`Salin seluruh barcode ${mainCat}`"
                  >
                    <span v-if="copyingCategory" class="spinner-border spinner-border-sm" role="status"></span>
                    <i v-else class="bi bi-collection"></i>
                    <span>Salin Semua {{ mainCat }} ({{ Number(categoryBarcodes.length).toLocaleString('id-ID') }})</span>
                  </button>

                  <!-- Supervisor & Admin Physical Stock Sync Button -->
                  <button
                    v-if="canSyncStock"
                    type="button"
                    class="rincian-pill-btn pill-emerald"
                    @click="handleSyncStockToTable"
                    :disabled="syncingStock || loadingBarcodes"
                    title="Sinkronkan angka kolom jumlah tabel stok dengan total barcode fisik riil"
                  >
                    <span v-if="syncingStock" class="spinner-border spinner-border-sm" role="status"></span>
                    <i v-else class="bi bi-arrow-repeat"></i>
                    <span>Sinkronkan Data</span>
                  </button>

                  <!-- Supervisor Direct Server Reload Button -->
                  <button
                    v-if="isSupervisor"
                    type="button"
                    class="rincian-pill-btn pill-ghost"
                    @click="loadCategoryBarcodes(true)"
                    :disabled="loadingBarcodes || syncingStock"
                    title="Muat daftar barcode langsung dari server Firestore (bypass cache indeks)"
                  >
                    <span v-if="loadingBarcodes" class="spinner-border spinner-border-sm" role="status"></span>
                    <i v-else class="bi bi-cloud-download"></i>
                    <span>Muat Langsung Server</span>
                  </button>
                </div>
                <div>
                  <form @submit.prevent="handleBarcodeSearch" class="d-flex gap-1.5 align-items-center">
                    <div class="input-group input-group-sm rincian-search-box" style="max-width: 280px;">
                      <span class="input-group-text bg-transparent text-muted border-0 pe-1 ps-3">
                        <i class="bi bi-search" style="font-size: 0.82rem;"></i>
                      </span>
                      <input 
                        v-model="barcodeSearchQuery" 
                        type="text" 
                        class="form-control border-0 bg-transparent ps-1 py-1.5" 
                        :placeholder="canViewCatalogDetails ? 'Cari barcode, nama, berat, kadar, size...' : 'Cari barcode...'" 
                        style="font-size: 0.83rem;"
                      />
                      <button v-if="barcodeSearchQuery" type="button" class="btn btn-link btn-xs p-1 text-secondary bg-transparent border-0 d-inline-flex align-items-center justify-content-center hover-primary" @click="clearBarcodeSearch" style="width: 26px;">
                        <i class="bi bi-x fs-6"></i>
                      </button>
                    </div>
                    <button type="submit" class="rincian-search-submit" :disabled="searchingGlobal">
                      <span v-if="searchingGlobal" class="spinner-border spinner-border-sm" role="status"></span>
                      <span v-else>Cari</span>
                    </button>
                  </form>
                </div>
              </div>

              <!-- Barcodes empty list -->
              <div v-if="categoryBarcodes.length === 0" class="rincian-empty-card text-center py-5">
                <i class="bi bi-inbox fs-2 d-block mb-2 text-muted"></i>
                <p class="text-secondary small mb-0">Tidak ada barcode terdaftar untuk kategori <strong>{{ mainCat }}</strong> di lokasi ini.</p>
              </div>

              <!-- Barcodes empty tab list -->
              <div v-else-if="currentTabBarcodes.length === 0 && !barcodeSearchQuery" class="rincian-empty-card text-center py-5">
                <i class="bi bi-tag fs-2 d-block mb-2 text-muted"></i>
                <p class="text-secondary small mb-1">Tidak ada barcode {{ mainCat }} untuk warna/jenis <strong>{{ activeTabLabel }}</strong>.</p>
                <small class="text-muted">Silakan pilih tab warna/jenis lain di atas.</small>
              </div>

              <!-- Barcodes empty search result -->
              <div v-else-if="filteredBarcodes.length === 0" class="rincian-empty-card text-center py-5">
                <i class="bi bi-search fs-2 d-block mb-2 text-muted"></i>
                <p class="text-secondary small mb-1">Barcode "<strong>{{ barcodeSearchQuery }}</strong>" tidak ditemukan di kategori {{ mainCat }}.</p>
                <div class="d-flex justify-content-center gap-2 mt-3">
                  <button type="button" class="rincian-pill-btn pill-indigo" @click="handleBarcodeSearch" :disabled="searchingGlobal">
                    <span v-if="searchingGlobal" class="spinner-border spinner-border-sm me-1" role="status"></span>
                    <i v-else class="bi bi-globe"></i> Periksa di Seluruh Database
                  </button>
                  <button type="button" class="rincian-pill-btn pill-ghost" @click="clearBarcodeSearch">
                    <i class="bi bi-x-circle"></i> Reset
                  </button>
                </div>
              </div>

              <!-- Barcodes list table -->
              <div v-else>
                <div class="table-responsive rincian-table-card custom-scrollbar" style="max-height: 360px; overflow-y: auto;">
                  <table class="table rincian-table table-hover align-middle mb-0">
                    <thead>
                      <tr>
                        <th class="ps-3" style="width: 56px;">No</th>
                        <th v-if="canViewCatalogDetails" class="text-center" style="width: 64px;">Foto</th>
                        <th>Barcode</th>
                        <th v-if="canViewCatalogDetails">Nama Barang</th>
                        <th v-if="canViewCatalogDetails" class="text-end">Berat</th>
                        <th v-if="canViewCatalogDetails" class="text-end">Kadar</th>
                        <th v-if="canViewCatalogDetails">Size</th>
                        <th v-if="modalTabs.length > 0" style="width: 130px;">Sub-Kategori</th>
                        <th class="pe-3">Terakhir Update</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr
                        v-for="(b, idx) in enrichedPaginatedBarcodes"
                        :key="b.id || b.barcode"
                        class="barcode-row"
                        :style="canViewCatalogDetails ? 'cursor: pointer;' : ''"
                        @click="canViewCatalogDetails && openPhotoPreview(b)"
                      >
                        <td class="ps-3 text-muted small tabular-num">{{ (currentPage - 1) * pageSize + idx + 1 }}</td>
                        <td v-if="canViewCatalogDetails" class="text-center">
                          <img
                            v-if="b.photoUrl && !brokenPhotos[b.barcode]"
                            :src="b.photoUrl"
                            :alt="b.detail.n || b.barcode"
                            loading="lazy"
                            class="modal-thumb"
                            @error="brokenPhotos[b.barcode] = true"
                          />
                          <div
                            v-else
                            class="modal-thumb-placeholder bg-light text-muted d-inline-flex align-items-center justify-content-center"
                            :title="b.isInactive ? 'Foto disembunyikan' : 'Tanpa Foto'"
                          >
                            <i class="bi bi-image"></i>
                          </div>
                        </td>
                        <td>
                          <div class="d-flex align-items-center gap-2">
                            <span 
                              :class="getBarcodeRowBadgeClass(b.detailType)"
                              :style="getBarcodeRowBadgeStyle(b.detailType)"
                            >
                              {{ b.barcode }}
                            </span>
                            <button 
                              type="button"
                              class="btn btn-link btn-xs p-1 text-secondary hover-primary border-0 bg-transparent rounded-circle d-inline-flex align-items-center justify-content-center hover-bg-light"
                              @click.stop="copySingleBarcode(b.barcode, (currentPage - 1) * pageSize + idx)"
                              title="Salin Barcode"
                              style="width: 26px; height: 26px;"
                            >
                              <i :class="copiedIndex === ((currentPage - 1) * pageSize + idx) ? 'bi bi-check-lg text-success' : 'bi bi-clipboard fs-7'"></i>
                            </button>
                          </div>
                        </td>
                        <td v-if="canViewCatalogDetails" class="small">
                          <div class="fw-semibold text-dark">{{ b.detail.n || "-" }}</div>
                          <small v-if="!b.detail.hasDetail" class="text-muted" style="font-size: 0.7rem;">
                            Menunggu sync detail desktop
                          </small>
                        </td>
                        <td v-if="canViewCatalogDetails" class="text-end small fw-semibold text-nowrap tabular-num">{{ formatWeight(b.detail.b) }}</td>
                        <td v-if="canViewCatalogDetails" class="text-end small fw-semibold text-nowrap tabular-num">{{ formatKadar(b.detail.k) }}</td>
                        <td v-if="canViewCatalogDetails" class="small">{{ b.detail.s || "-" }}</td>
                        <td v-if="modalTabs.length > 0">
                          <span class="subcat-pill">
                            {{ getDetailTypeLabel(b.detailType) }}
                          </span>
                        </td>
                        <td class="pe-3 text-muted small text-nowrap tabular-num">
                          <span class="d-inline-flex align-items-center gap-1.5">
                            <i class="bi bi-clock text-secondary opacity-75"></i>
                            {{ formatDate(b.lastUpdated) }}
                          </span>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

                <!-- Pagination Toolbar -->
                <div class="d-flex justify-content-between align-items-center mt-3 pt-3 rincian-pagination-bar flex-wrap gap-2">
                  <div class="d-flex align-items-center gap-2 flex-wrap">
                    <div class="d-flex align-items-center gap-1.5 small text-secondary">
                      <select 
                        v-model.number="pageSize" 
                        @change="handlePageSizeChange"
                        class="form-select form-select-sm rincian-size-select"
                      >
                        <option :value="15">15</option>
                        <option :value="25">25</option>
                        <option :value="50">50</option>
                        <option :value="100">100</option>
                      </select>
                    </div>

                    <span class="text-secondary small ps-sm-2 border-start border-secondary-subtle tabular-num">
                      Menampilkan <strong class="text-dark">{{ rangeStart }}</strong> - <strong class="text-dark">{{ rangeEnd }}</strong> dari <strong class="text-dark">{{ totalFilteredCount }}</strong> barcode
                    </span>
                  </div>

                  <nav v-if="totalPages > 1" aria-label="Navigasi Halaman Barcode">
                    <ul class="pagination pagination-sm mb-0 align-items-center gap-1">
                      <li class="page-item" :class="{ disabled: currentPage === 1 }">
                        <button 
                          type="button"
                          class="page-link rounded-pill px-2 py-1 d-flex align-items-center justify-content-center" 
                          @click="goToPage(1)" 
                          title="Halaman Pertama"
                          :disabled="currentPage === 1"
                          style="min-width: 30px; height: 30px;"
                        >
                          <i class="bi bi-chevron-double-left" style="font-size: 0.75rem;"></i>
                        </button>
                      </li>
                      <li class="page-item" :class="{ disabled: currentPage === 1 }">
                        <button 
                          type="button"
                          class="page-link rounded-pill px-2 py-1 d-flex align-items-center justify-content-center" 
                          @click="goToPage(currentPage - 1)" 
                          title="Halaman Sebelumnya"
                          :disabled="currentPage === 1"
                          style="min-width: 30px; height: 30px;"
                        >
                          <i class="bi bi-chevron-left" style="font-size: 0.75rem;"></i>
                        </button>
                      </li>
                      <li 
                        v-for="(page, pIdx) in visiblePages" 
                        :key="pIdx" 
                        class="page-item"
                        :class="{ active: page === currentPage, disabled: page === '...' }"
                      >
                        <span v-if="page === '...'" class="page-link border-0 bg-transparent text-muted px-1">...</span>
                        <button 
                          v-else 
                          type="button"
                          class="page-link rounded-pill px-2.5 py-1 d-flex align-items-center justify-content-center fw-semibold tabular-num" 
                          @click="goToPage(page)"
                          style="min-width: 30px; height: 30px; font-size: 0.8rem;"
                        >
                          {{ page }}
                        </button>
                      </li>
                      <li class="page-item" :class="{ disabled: currentPage === totalPages }">
                        <button 
                          type="button"
                          class="page-link rounded-pill px-2 py-1 d-flex align-items-center justify-content-center" 
                          @click="goToPage(currentPage + 1)" 
                          title="Halaman Berikutnya"
                          :disabled="currentPage === totalPages"
                          style="min-width: 30px; height: 30px;"
                        >
                          <i class="bi bi-chevron-right" style="font-size: 0.75rem;"></i>
                        </button>
                      </li>
                      <li class="page-item" :class="{ disabled: currentPage === totalPages }">
                        <button 
                          type="button"
                          class="page-link rounded-pill px-2 py-1 d-flex align-items-center justify-content-center" 
                          @click="goToPage(totalPages)" 
                          title="Halaman Terakhir"
                          :disabled="currentPage === totalPages"
                          style="min-width: 30px; height: 30px;"
                        >
                          <i class="bi bi-chevron-double-right" style="font-size: 0.75rem;"></i>
                        </button>
                      </li>
                    </ul>
                  </nav>
                </div>
              </div>
            </div>
          </div>
          </template>
        </div>
      </div>
    </div>
    <BarcodePhotoPreviewModal v-if="canViewCatalogDetails && !isDisplayRestricted" :item="previewItem" @close="previewItem = null" />
  </div>
</template>

<script setup>
import { ref, computed, watch, reactive, onMounted, onUnmounted } from "vue";
import {
  collection,
  query,
  where,
  getDocs,
  getCountFromServer,
  doc,
  getDoc,
  writeBatch,
  serverTimestamp,
  increment,
} from "firebase/firestore";
import { db } from "@/config/firebase";
import { useAlert } from "@/composables/useAlert";
import { useAuthStore } from "@/stores/auth";
import Swal from "sweetalert2";
import {
  getCardDetailMode,
  getCanonicalLocationVariants,
  getCanonicalLocationKey,
  syncStockCounterFromBarcodes,
} from "@/services/inventory-service";
import { formatLocationLabel } from "@/services/inventory-setting-service";
import {
  catalogRevision,
  getBarcodesByCategoryAndLocation,
  getCatalogDetail,
  getCatalogLocationEntry,
  hasCatalogLocationIndex,
  isActiveLocation,
  isDryRunCatalogMode,
  markCatalogLocDirty,
  reconcileLocalCategoryLocations,
  resolveBarcodePhotoUrl,
  syncCatalogIndex,
} from "@/services/catalog-index-service";
import {
  canonicalizeLocation,
  formatKadar,
  formatWeight,
  isDisplayBarcodeRestricted,
  matchesRincianSearch,
  normalizeDetailRecord,
  toMillisSafe,
} from "@/utils/catalog-search";
import { loadCategoryBarcodesWithCountGuard } from "@/utils/inventory-ops";
import BarcodePhotoPreviewModal from "@/components/inventory/BarcodePhotoPreviewModal.vue";

const props = defineProps({
  mainCat: { type: String, default: "" },
  location: { type: String, default: "" },
  locationLabel: { type: String, default: "" },
  stockData: { type: Object, default: () => ({}) },
  activeFloor: { type: String, default: "" },
  userRole: { type: String, default: "" },
  isSupervisorOrAdmin: { type: Boolean, default: false },
  canViewDetails: { type: Boolean, default: false },
  colorTypes: { type: Array, default: () => [] },
  colorLabels: { type: Object, default: () => ({}) },
  halaTypes: { type: Array, default: () => [] },
  halaLabels: { type: Object, default: () => ({}) },
});

const emit = defineEmits(["reverted"]);
const { toast, error: showError, confirm } = useAlert();
const auth = useAuthStore();

const currentIdentity = computed(() => ({
  role: String(props.userRole || auth.userRole || "").trim().toLowerCase(),
  username: String(auth.user?.username || auth.user?.displayName || "").trim().toLowerCase(),
}));

const isSupervisor = computed(() => (
  currentIdentity.value.role === "supervisor" || currentIdentity.value.username === "supervisor"
));

const isDisplayRestricted = computed(() => isDisplayBarcodeRestricted(props.location, auth.user));

const canViewCatalogDetails = computed(() => props.canViewDetails || isSupervisor.value);

const canSyncStock = computed(() => (
  props.isSupervisorOrAdmin ||
  isSupervisor.value ||
  currentIdentity.value.role === "admin" ||
  currentIdentity.value.username === "admin"
));

const categoryBarcodes = ref([]);
const currentPage = ref(1);
const pageSize = ref(15);
const loadingBarcodes = ref(false);
const searchingGlobal = ref(false);
const syncingStock = ref(false);
const activeModalTab = ref("SEMUA");
const copyingAll = ref(false);
const copyingCategory = ref(false);
const copiedIndex = ref(null);
const barcodeSearchQuery = ref("");
const crossSearchFeedback = ref(null);
const previewItem = ref(null);
const brokenPhotos = reactive({});
const verifiedMismatchStamps = new Map();
let lastWatchLoadAt = 0;

function getStockSnapshotForTarget(cat = props.mainCat, loc = props.location) {
  const canonicalLoc = getCanonicalLocationKey(loc);
  const stockItem = props.stockData?.[canonicalLoc]?.[cat] || props.stockData?.[loc]?.[cat] || null;
  if (!stockItem) {
    return { canonicalLoc, stockQty: null, rawStamp: "", expectedMinAtMs: 0 };
  }
  const detailMode = getCardDetailMode(cat);
  let stockQty = parseInt(stockItem.quantity, 10);
  if ((detailMode === "color" || detailMode === "hala") && stockItem.details && Object.keys(stockItem.details).length > 0) {
    stockQty = Object.values(stockItem.details).reduce((sum, v) => sum + (parseInt(v, 10) || 0), 0);
  }
  const rawStamp = stockItem.lastUpdated ? String(stockItem.lastUpdated) : "";
  return {
    canonicalLoc,
    stockQty: Number.isFinite(stockQty) ? stockQty : null,
    rawStamp,
    expectedMinAtMs: toMillisSafe(stockItem.lastUpdated),
  };
}

const stockMismatchNote = computed(() => {
  if (isDisplayRestricted.value || loadingBarcodes.value || !props.mainCat || !props.location) return "";
  const { canonicalLoc, stockQty } = getStockSnapshotForTarget();
  if (canonicalLoc !== "barang-display" && stockQty === null) return "";
  if (stockQty === null || categoryBarcodes.value.length === stockQty) return "";
  return `Angka tabel stok: ${stockQty.toLocaleString("id-ID")} pcs · Barcode terdaftar: ${categoryBarcodes.value.length.toLocaleString("id-ID")} pcs`;
});

const DEFAULT_HALA_LABELS = {
  KA: "Kalung",
  LA: "Liontin",
  AN: "Anting",
  CA: "Cincin",
  SA: "Giwang",
  GA: "Gelang",
};

const modalTabs = computed(() => {
  const cat = props.mainCat;
  if (!cat) return [];

  // Tab 1: Selalu "Semua [mainCat]"
  const tabs = [{ key: "SEMUA", label: `Semua ${cat}` }];

  const detailMode = getCardDetailMode(cat);
  let baseSubTabs = [];
  
  if (detailMode === "color") {
    baseSubTabs = props.colorTypes.map(k => ({ key: k, label: props.colorLabels[k] || k }));
  } else if (detailMode === "hala") {
    const halaKeys = props.halaTypes?.length ? props.halaTypes : ["KA", "LA", "AN", "CA", "SA", "GA"];
    baseSubTabs = halaKeys.map(k => ({ key: k, label: props.halaLabels[k] || DEFAULT_HALA_LABELS[k] || k }));
  }

  tabs.push(...baseSubTabs);

  const knownKeys = new Set(baseSubTabs.map(t => t.key));
  let hasFallbackItems = false;
  categoryBarcodes.value.forEach((b) => {
    const dt = b.detailType ? String(b.detailType).trim().toUpperCase() : "";
    if (!dt || !knownKeys.has(dt)) {
      hasFallbackItems = true;
    }
  });

  if (baseSubTabs.length > 0 && hasFallbackItems) {
    tabs.push({
      key: "LAINNYA",
      label: "Lainnya / Tanpa Klasifikasi",
      isFallback: true
    });
  }

  return tabs;
});

const activeTabLabel = computed(() => {
  if (activeModalTab.value === "SEMUA" || !activeModalTab.value) {
    return `Semua ${props.mainCat}`;
  }
  const found = modalTabs.value.find((t) => t.key === activeModalTab.value);
  return found ? found.label : activeModalTab.value;
});

function getDetailTypeLabel(detailType) {
  if (!detailType) return "-";
  const dt = String(detailType).trim().toUpperCase();
  const detailMode = getCardDetailMode(props.mainCat);
  if (detailMode === "color") {
    return props.colorLabels[dt] || dt;
  }
  if (detailMode === "hala") {
    return props.halaLabels[dt] || DEFAULT_HALA_LABELS[dt] || dt;
  }
  return dt;
}

function getTabItemCount(tabKey) {
  if (tabKey === "SEMUA") {
    return categoryBarcodes.value.length;
  }

  const baseTabs = modalTabs.value.filter(t => !t.isFallback && t.key !== "SEMUA");
  const knownKeys = new Set(baseTabs.map(t => t.key));

  if (tabKey === "LAINNYA") {
    return categoryBarcodes.value.filter(b => {
      const dt = b.detailType ? String(b.detailType).trim().toUpperCase() : "";
      return !dt || !knownKeys.has(dt);
    }).length;
  }

  return categoryBarcodes.value.filter(b => {
    const dt = b.detailType ? String(b.detailType).trim().toUpperCase() : "";
    return dt === tabKey;
  }).length;
}

function getTabClass(tabKey) {
  const isActive = activeModalTab.value === tabKey;
  if (!isActive) return "text-secondary bg-transparent";

  if (tabKey === "SEMUA") {
    return "active bg-primary text-white shadow-sm";
  }

  const detailMode = getCardDetailMode(props.mainCat);
  if (detailMode === "color") {
    switch (tabKey) {
      case "PUTIH":
        return "active bg-light text-dark border border-secondary-subtle shadow-sm";
      case "BIRU":
        return "active bg-primary text-white shadow-sm";
      case "KUNING":
        return "active bg-warning text-dark shadow-sm";
      case "HIJAU":
        return "active bg-success text-white shadow-sm";
      case "PINK":
        return "active shadow-sm";
      case "LAINNYA":
        return "active bg-secondary text-white shadow-sm";
      default:
        return "active bg-primary text-white shadow-sm";
    }
  }
  return "active bg-primary text-white shadow-sm";
}

function getTabStyle(tabKey) {
  const isActive = activeModalTab.value === tabKey;
  if (!isActive) return "";

  const detailMode = getCardDetailMode(props.mainCat);
  if (detailMode === "color" && tabKey === "PINK") {
    return "background-color: #fce4ec !important; border: 1px solid #f8bbd0 !important; color: #c2185b !important;";
  }
  return "";
}

function getTabBadgeClass(tabKey) {
  const isActive = activeModalTab.value === tabKey;
  if (!isActive) return "bg-secondary text-white";

  if (tabKey === "SEMUA") {
    return "bg-white text-primary";
  }

  const detailMode = getCardDetailMode(props.mainCat);
  if (detailMode === "color") {
    switch (tabKey) {
      case "PUTIH":
        return "bg-secondary text-white";
      case "BIRU":
        return "bg-white text-primary";
      case "KUNING":
        return "bg-dark text-warning";
      case "HIJAU":
        return "bg-white text-success";
      case "PINK":
        return "";
      case "LAINNYA":
        return "bg-white text-dark";
      default:
        return "bg-white text-primary";
    }
  }
  return "bg-white text-primary";
}

function getTabBadgeStyle(tabKey) {
  const isActive = activeModalTab.value === tabKey;
  if (!isActive) return "";

  const detailMode = getCardDetailMode(props.mainCat);
  if (detailMode === "color" && tabKey === "PINK") {
    return "background-color: #c2185b !important; color: #ffffff !important;";
  }
  return "";
}

function getBarcodeRowBadgeClass(detailType) {
  const detailMode = getCardDetailMode(props.mainCat);
  const type = detailType ? String(detailType).trim().toUpperCase() : activeModalTab.value;
  const baseClass = "monospace fw-bold fs-7 px-2 py-1 rounded border";

  if (detailMode === "color") {
    switch (type) {
      case "PUTIH":
        return `${baseClass} bg-light text-dark border-secondary-subtle`;
      case "BIRU":
        return `${baseClass} bg-primary-subtle text-primary-emphasis border-primary-subtle`;
      case "KUNING":
        return `${baseClass} bg-warning-subtle text-warning-emphasis border-warning-subtle`;
      case "HIJAU":
        return `${baseClass} bg-success-subtle text-success-emphasis border-success-subtle`;
      case "PINK":
        return baseClass;
      default:
        return `${baseClass} bg-light text-dark`;
    }
  }
  return `${baseClass} bg-light text-dark`;
}

function getBarcodeRowBadgeStyle(detailType) {
  const detailMode = getCardDetailMode(props.mainCat);
  const type = detailType ? String(detailType).trim().toUpperCase() : activeModalTab.value;

  if (detailMode === "color" && type === "PINK") {
    return "background-color: #fce4ec !important; border-color: #f8bbd0 !important; color: #c2185b !important;";
  }
  return "";
}

const currentTabBarcodes = computed(() => {
  const activeTab = activeModalTab.value;

  if (!activeTab || activeTab === "SEMUA" || modalTabs.value.length === 0) {
    return categoryBarcodes.value;
  }

  const baseTabs = modalTabs.value.filter(t => !t.isFallback && t.key !== "SEMUA");
  const knownKeys = new Set(baseTabs.map(t => t.key));

  if (activeTab === "LAINNYA") {
    return categoryBarcodes.value.filter(b => {
      const dt = b.detailType ? String(b.detailType).trim().toUpperCase() : "";
      return !dt || !knownKeys.has(dt);
    });
  }

  return categoryBarcodes.value.filter(b => {
    const dt = b.detailType ? String(b.detailType).trim().toUpperCase() : "";
    return dt === activeTab;
  });
});

function formatDate(value) {
  if (!value) return "-";
  let d;
  if (value && typeof value.toDate === "function") d = value.toDate();
  else if (value && typeof value.seconds === "number") d = new Date(value.seconds * 1000);
  else d = new Date(value);
  if (Number.isNaN(d.getTime())) return "-";
  const dd = `${d.getDate()}`.padStart(2, "0");
  const mm = `${d.getMonth() + 1}`.padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = `${d.getHours()}`.padStart(2, "0");
  const mi = `${d.getMinutes()}`.padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

const filteredBarcodes = computed(() => {
  catalogRevision.value;
  const rawQuery = barcodeSearchQuery.value.trim();
  if (!rawQuery) return currentTabBarcodes.value;
  const canView = canViewCatalogDetails.value;
  return currentTabBarcodes.value.filter((b) =>
    matchesRincianSearch(b, canView ? getCatalogDetail(props.activeFloor, b.barcode) : null, rawQuery)
  );
});

const totalFilteredCount = computed(() => filteredBarcodes.value.length);

const totalPages = computed(() => {
  return Math.max(1, Math.ceil(totalFilteredCount.value / pageSize.value));
});

const paginatedBarcodes = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredBarcodes.value.slice(start, start + pageSize.value);
});

const enrichedPaginatedBarcodes = computed(() => {
  catalogRevision.value;
  const canView = canViewCatalogDetails.value;
  return paginatedBarcodes.value.map((b) => {
    const detail = normalizeDetailRecord(canView ? getCatalogDetail(props.activeFloor, b.barcode) : null);
    const locEntry = getCatalogLocationEntry(props.activeFloor, b.barcode);
    const effectiveLoc = locEntry ? locEntry[0] : (b.location || props.location);
    const isInactive = !isActiveLocation(b.location || props.location) || !isActiveLocation(effectiveLoc);
    const photoUrl = !canView || isInactive ? "" : resolveBarcodePhotoUrl(props.activeFloor, b.barcode, detail, effectiveLoc);
    return { ...b, detail, effectiveLoc, isInactive, photoUrl };
  });
});

const rangeStart = computed(() => {
  if (totalFilteredCount.value === 0) return 0;
  return (currentPage.value - 1) * pageSize.value + 1;
});

const rangeEnd = computed(() => {
  return Math.min(currentPage.value * pageSize.value, totalFilteredCount.value);
});

const visiblePages = computed(() => {
  const total = totalPages.value;
  const current = currentPage.value;
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, '...', total];
  }
  if (current >= total - 3) {
    return [1, '...', total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, '...', current - 1, current, current + 1, '...', total];
});

function goToPage(page) {
  if (typeof page === "number" && page >= 1 && page <= totalPages.value) {
    currentPage.value = page;
  }
}

function handlePageSizeChange() {
  currentPage.value = 1;
}

function selectModalTab(tabKey) {
  activeModalTab.value = tabKey;
  currentPage.value = 1;
}

function buildCategoryBarcodesQuery(catUpper, locVariants) {
  const colRef = collection(db, "floors", props.activeFloor, "barcodes");
  return query(
    colRef,
    where("category", "==", catUpper),
    where("location", "in", locVariants)
  );
}

async function fetchCategoryBarcodesCountFromServer(catUpper, locVariants) {
  const qActive = buildCategoryBarcodesQuery(catUpper, locVariants);
  const countSnap = await getCountFromServer(qActive);
  return Number(countSnap.data()?.count || 0);
}

async function fetchCategoryBarcodesFromServer(catUpper, locVariants, canonicalLoc) {
  const qActive = buildCategoryBarcodesQuery(catUpper, locVariants);
  const activeSnaps = await getDocs(qActive);
  const items = [];
  activeSnaps.forEach((docSnap) => {
    const data = docSnap.data();
    const cleanBc = (data.barcode || docSnap.id).trim().toUpperCase();
    items.push({
      id: docSnap.id,
      barcode: cleanBc,
      detailType: data.detailType ? String(data.detailType).trim().toUpperCase() : null,
      category: catUpper,
      location: canonicalLoc,
      lastUpdated: data.lastUpdated || null,
    });
  });
  items.sort((a, b) => (a.barcode || "").localeCompare(b.barcode || ""));
  return items;
}

async function loadCategoryBarcodes(force = false) {
  const cat = props.mainCat;
  const loc = props.location;

  if (!cat || !loc || isDisplayRestricted.value) {
    categoryBarcodes.value = [];
    crossSearchFeedback.value = null;
    previewItem.value = null;
    return;
  }

  loadingBarcodes.value = true;
  crossSearchFeedback.value = null;

  try {
    const catUpper = String(cat).trim().toUpperCase();
    const locVariants = getCanonicalLocationVariants(loc);
    const { canonicalLoc, stockQty, rawStamp, expectedMinAtMs } = getStockSnapshotForTarget(cat, loc);
    const stockStampKey = `${canonicalLoc}:${catUpper}`;
    const mismatchKey = `${props.activeFloor}:${stockStampKey}`;

    await syncCatalogIndex(props.activeFloor, {
      force,
      expectedMinAtMs,
      stockStampKey,
      stockStampValue: rawStamp,
      syncDetails: canViewCatalogDetails.value,
    }).catch(() => {});

    const items = isDryRunCatalogMode()
      ? getBarcodesByCategoryAndLocation(props.activeFloor, catUpper, locVariants)
      : await loadCategoryBarcodesWithCountGuard({
          force,
          hasLocalIndex: hasCatalogLocationIndex(props.activeFloor),
          canonicalLoc,
          stockQty,
          rawStamp,
          mismatchKey,
          memoryMap: verifiedMismatchStamps,
          storage: typeof window !== "undefined" ? window.sessionStorage : null,
          getLocalItems: () => getBarcodesByCategoryAndLocation(props.activeFloor, catUpper, locVariants),
          fetchServerCount: () => fetchCategoryBarcodesCountFromServer(catUpper, locVariants),
          fetchServerItems: () => fetchCategoryBarcodesFromServer(catUpper, locVariants, canonicalLoc),
          reconcileLocal: (serverItems) => reconcileLocalCategoryLocations(props.activeFloor, catUpper, locVariants, serverItems),
        });

    categoryBarcodes.value = items;
    currentPage.value = 1;
  } catch (e) {
    showError("Gagal memuat list barcode", e.message);
  } finally {
    loadingBarcodes.value = false;
  }
}

async function handleBarcodeSearch() {
  if (isDisplayRestricted.value) return;
  currentPage.value = 1;
  crossSearchFeedback.value = null;

  const queryVal = barcodeSearchQuery.value.trim().toUpperCase();
  if (!queryVal) return;

  // 1. Check if barcode or attribute exists in the loaded category (across all colors/subtypes)
  const canView = canViewCatalogDetails.value;
  const matchInCategory = categoryBarcodes.value.find((b) =>
    matchesRincianSearch(b, canView ? getCatalogDetail(props.activeFloor, b.barcode) : null, queryVal)
  );

  if (matchInCategory) {
    if (activeModalTab.value !== "SEMUA") {
      activeModalTab.value = "SEMUA";
    }
    return;
  }

  if (/[\s/]/.test(queryVal)) {
    crossSearchFeedback.value = {
      found: false,
      message: `Tidak ada barang yang cocok dengan "${barcodeSearchQuery.value.trim()}" di kategori ${props.mainCat}.`,
    };
    return;
  }

  // 1b. Check local catalog location index before hitting Firestore (0 extra reads)
  const localLocEntry = getCatalogLocationEntry(props.activeFloor, queryVal);
  if (Array.isArray(localLocEntry) && localLocEntry[0]) {
    const actualLoc = canonicalizeLocation(localLocEntry[0]);
    const actualCat = String(localLocEntry[1] || "").trim().toUpperCase();
    const targetCat = props.mainCat.trim().toUpperCase();
    const targetLoc = getCanonicalLocationKey(props.location);
    if (actualCat !== targetCat || actualLoc !== targetLoc) {
      const locLabel = formatLocationLabel(actualLoc);
      crossSearchFeedback.value = actualCat !== targetCat
        ? {
            found: true,
            message: `Barcode ${queryVal} ada di lokasi ${locLabel}, tetapi terdaftar pada kategori ${actualCat} (bukan ${props.mainCat}). Silakan buka modal rincian pada kategori ${actualCat}.`,
          }
        : {
            found: true,
            message: `Barcode ${queryVal} adalah kategori ${actualCat}, tetapi saat ini berada di lokasi ${locLabel} (bukan ${props.locationLabel}).`,
          };
      return;
    }
  }

  // 2. Direct diagnosis lookup in Firestore for this exact barcode
  searchingGlobal.value = true;
  try {
    let snap = await getDoc(doc(db, "floors", props.activeFloor, "barcodes", queryVal));
    let isFromHistory = false;

    // Check lowercase active document
    if (!snap.exists()) {
      snap = await getDoc(doc(db, "floors", props.activeFloor, "barcodes", queryVal.toLowerCase()));
    }

    // Check barcodesHistory (both uppercase and lowercase)
    if (!snap.exists()) {
      snap = await getDoc(doc(db, "floors", props.activeFloor, "barcodesHistory", queryVal));
      if (!snap.exists()) {
        snap = await getDoc(doc(db, "floors", props.activeFloor, "barcodesHistory", queryVal.toLowerCase()));
      }
      if (snap.exists()) {
        isFromHistory = true;
      }
    }

    if (snap.exists()) {
      const data = snap.data();
      const actualCat = (data.category || "").trim().toUpperCase();
      const actualLoc = (data.location || "").trim();
      const locLabel = formatLocationLabel(actualLoc);
      const isDisplay = actualLoc === "barang-display" || actualLoc === "display" || !!data.in_display;
      const currentLocIsDisplay = props.location === "barang-display" || props.location === "display";

      if (actualCat === props.mainCat.trim().toUpperCase() && (actualLoc === props.location || (isDisplay && currentLocIsDisplay))) {
        const targetLabel = props.locationLabel || formatLocationLabel(props.location);
        const normalizedDetailType = data.detailType ? String(data.detailType).trim().toUpperCase() : null;
        // If it was trapped in barcodesHistory, restore it to active barcodes immediately
        if (isFromHistory) {
          const restoreBatch = writeBatch(db);
          const targetDoc = doc(db, "floors", props.activeFloor, "barcodes", queryVal);
          const canonicalLoc = getCanonicalLocationKey(props.location);
          const detailMode = getCardDetailMode(props.mainCat);
          restoreBatch.set(targetDoc, {
            ...data,
            barcode: queryVal,
            location: props.location,
            detailType: normalizedDetailType,
            in_display: currentLocIsDisplay,
            in_mutasi: false,
            lastUpdated: serverTimestamp()
          }, { merge: true });
          restoreBatch.delete(snap.ref);
          const stockRef = doc(db, "floors", props.activeFloor, "stocks", canonicalLoc);
          const stockCatPatch = {
            quantity: increment(1),
            lastUpdated: new Date().toISOString(),
          };
          if (normalizedDetailType && detailMode !== "default") {
            stockCatPatch.details = { [normalizedDetailType]: increment(1) };
          }
          restoreBatch.set(stockRef, { [props.mainCat]: stockCatPatch }, { merge: true });
          await restoreBatch.commit();
          markCatalogLocDirty(props.activeFloor);
          syncCatalogIndex(props.activeFloor, { syncDetails: false }).catch(() => {});
        }

        const newItem = {
          id: queryVal,
          barcode: (data.barcode || queryVal).trim().toUpperCase(),
          detailType: normalizedDetailType,
          category: props.mainCat,
          location: props.location,
          lastUpdated: data.lastUpdated || null,
        };

        if (!categoryBarcodes.value.some(b => b.barcode === newItem.barcode)) {
          categoryBarcodes.value.unshift(newItem);
        }
        activeModalTab.value = "SEMUA";
        crossSearchFeedback.value = {
          found: true,
          message: isFromHistory
            ? `Barcode ${queryVal} berhasil dipulihkan dari arsip lama ke ${targetLabel} dan ditampilkan!`
            : `Barcode ${queryVal} berhasil ditemukan dan ditampilkan!`
        };
      } else if (actualCat !== props.mainCat.trim().toUpperCase()) {
        // Inform user that barcode is under a different category
        crossSearchFeedback.value = {
          found: true,
          message: `Barcode ${queryVal} ada di lokasi ${locLabel}, tetapi terdaftar pada kategori ${actualCat} (bukan ${props.mainCat}). Silakan buka modal rincian pada kategori ${actualCat}.`
        };
      } else {
        crossSearchFeedback.value = {
          found: true,
          message: `Barcode ${queryVal} adalah kategori ${actualCat}, tetapi saat ini berada di lokasi ${locLabel} (bukan ${props.locationLabel}).`
        };
      }
    } else {
      crossSearchFeedback.value = {
        found: false,
        message: `Barcode ${queryVal} tidak terdaftar di database lantai ${props.activeFloor}.`
      };
    }
  } catch (err) {
    console.error("Gagal melakukan pencarian database barcode:", err);
  } finally {
    searchingGlobal.value = false;
  }
}

function clearBarcodeSearch() {
  barcodeSearchQuery.value = "";
  crossSearchFeedback.value = null;
  currentPage.value = 1;
}

async function copyBarcodeList(items, loadingRef, emptyMsg, buildSuccessMsg) {
  const list = items.map((b) => b.barcode).filter(Boolean);
  if (list.length === 0) {
    toast(emptyMsg, "warning");
    return;
  }

  loadingRef.value = true;
  try {
    await navigator.clipboard.writeText(list.join("\n"));
    toast(buildSuccessMsg(list.length));
  } catch (e) {
    showError("Gagal menyalin barcode", e.message);
  } finally {
    loadingRef.value = false;
  }
}

async function copyAllBarcodes() {
  await copyBarcodeList(
    currentTabBarcodes.value,
    copyingAll,
    "Tidak ada barcode untuk disalin",
    (count) => `Berhasil menyalin ${count.toLocaleString("id-ID")} barcode ke clipboard!`,
  );
}

async function copyAllCategoryBarcodes() {
  await copyBarcodeList(
    categoryBarcodes.value,
    copyingCategory,
    "Tidak ada barcode untuk disalin di kategori ini",
    (count) => `Berhasil menyalin seluruh ${count.toLocaleString("id-ID")} barcode ${props.mainCat} ke clipboard!`,
  );
}

async function handleSyncStockToTable() {
  const result = await Swal.fire({
    title: "Sinkronkan Jumlah ke Tabel Stok?",
    text: `Apakah Anda yakin ingin menyamakan angka kolom jumlah di tabel stok ${props.locationLabel || props.location} untuk kategori ${props.mainCat} dengan total barcode fisik riil di sistem?`,
    icon: "question",
    showCancelButton: true,
    confirmButtonText: "Ya, Sinkronkan",
    cancelButtonText: "Batal",
    confirmButtonColor: "#198754",
  });

  if (!result.isConfirmed) return;

  syncingStock.value = true;
  try {
    const res = await syncStockCounterFromBarcodes(
      props.activeFloor,
      props.mainCat,
      props.location,
      auth.user?.username || auth.user?.displayName || "Supervisor"
    );
    toast(`Berhasil sinkronisasi stok ${props.mainCat}. Total barcode fisik: ${res.totalCount} pcs (sebelumnya: ${res.previousQty})`, "success");
    emit("reverted", { category: props.mainCat, location: props.location, syncOnly: true });
    await loadCategoryBarcodes(false);
  } catch (err) {
    showError("Gagal sinkronisasi stok ke tabel", err.message);
  } finally {
    syncingStock.value = false;
  }
}

function copySingleBarcode(code, index) {
  navigator.clipboard.writeText(code);
  copiedIndex.value = index;
  toast("Barcode disalin");
  setTimeout(() => {
    if (copiedIndex.value === index) {
      copiedIndex.value = null;
    }
  }, 2000);
}

function openPhotoPreview(b) {
  if (isDisplayRestricted.value || !canViewCatalogDetails.value) return;
  previewItem.value = {
    barcode: b.barcode,
    category: b.category || props.mainCat,
    location: b.effectiveLoc || props.location,
    locationLabel: b.effectiveLoc ? formatLocationLabel(b.effectiveLoc) : (props.locationLabel || "-"),
    isInactive: b.isInactive,
    photoUrl: b.photoUrl,
    ...b.detail,
  };
}

function handleModalShown() {
  if (isDisplayRestricted.value || !props.activeFloor || !props.location || !props.mainCat) return;
  if (loadingBarcodes.value || Date.now() - lastWatchLoadAt < 1000) return;
  loadCategoryBarcodes(false);
}

onMounted(() => {
  const modalEl = document.getElementById("barcodeRincianModal");
  modalEl?.addEventListener("show.bs.modal", handleModalShown);
});

onUnmounted(() => {
  const modalEl = document.getElementById("barcodeRincianModal");
  modalEl?.removeEventListener("show.bs.modal", handleModalShown);
});

watch(
  () => [props.location, props.mainCat, isDisplayRestricted.value],
  ([loc, cat, restricted]) => {
    barcodeSearchQuery.value = "";
    crossSearchFeedback.value = null;
    currentPage.value = 1;
    categoryBarcodes.value = [];
    activeModalTab.value = "SEMUA";
    previewItem.value = null;
    Object.keys(brokenPhotos).forEach((k) => delete brokenPhotos[k]);

    if (loc && cat && !restricted) {
      lastWatchLoadAt = Date.now();
      loadCategoryBarcodes(false);
    }
  },
  { immediate: true }
);
</script>

<style scoped>
.rincian-modal-content {
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
  font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
  border-radius: 1.35rem;
  box-shadow: 0 24px 60px -16px rgba(15, 23, 42, 0.22);
}
.modal-dialog { will-change: transform; backface-visibility: hidden; }
.modal-header { background: linear-gradient(135deg, #3f37c9, #4361ee) !important; color: #fff; }
.modal-header .btn-close { filter: invert(1); }
.modal-header-icon-badge {
  width: 32px; height: 32px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.16);
  display: inline-flex; align-items: center; justify-content: center;
}
.header-mismatch-pill {
  padding: 3px 10px; border-radius: 999px; font-size: 0.72rem; font-weight: 600;
  background: rgba(255, 255, 255, 0.16); border: 1px solid rgba(255, 255, 255, 0.22); color: #fff;
}
.rincian-modal-body { background: #f8fafc; }
.tabular-num { font-variant-numeric: tabular-nums; }
.monospace { font-family: var(--bs-font-monospace), monospace; }

.rincian-surface-card,
.rincian-table-card {
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.06);
  border-radius: 1rem;
  box-shadow: 0 2px 8px -4px rgba(15, 23, 42, 0.06);
}
.rincian-empty-card {
  background: #ffffff;
  border: 1px dashed rgba(15, 23, 42, 0.14);
  border-radius: 1rem;
}

.modal-thumb,
.modal-thumb-placeholder {
  width: 40px; height: 40px; border-radius: 8px;
  border: 1px solid rgba(15, 23, 42, 0.08);
}
.modal-thumb { object-fit: cover; background: #f8fafc; }
.modal-thumb-placeholder { font-size: 0.95rem; }

/* Sub-tabs Tray */
.scrollable-pills {
  display: flex; flex-wrap: nowrap !important; overflow-x: auto; -webkit-overflow-scrolling: touch; max-width: 100%;
}
.scrollable-pills::-webkit-scrollbar { height: 4px; }
.scrollable-pills::-webkit-scrollbar-thumb { background: rgba(15, 23, 42, 0.12); border-radius: 4px; }
.modal-pills {
  gap: 4px; padding: 4px;
  background: rgba(15, 23, 42, 0.04); border: 1px solid rgba(15, 23, 42, 0.05); border-radius: 999px;
}
.modal-pills .nav-link {
  font-size: 0.8rem; padding: 6px 13px; white-space: nowrap;
  transition: transform 0.28s var(--ease), background-color 0.28s var(--ease), box-shadow 0.28s var(--ease);
}
.modal-pills .nav-link .badge { font-size: 0.7rem; padding: 2px 6px; border-radius: 999px; }
.modal-pills .nav-link.active { box-shadow: 0 2px 6px -2px rgba(15, 23, 42, 0.14) !important; }

/* Soft-Tinted Toolbar Pills */
.rincian-pill-btn {
  display: inline-flex; align-items: center; gap: 6px;
  border: 0; border-radius: 999px; padding: 6px 13px;
  font-size: 0.8rem; font-weight: 700; cursor: pointer;
  transition: transform 0.28s var(--ease), background-color 0.28s var(--ease), opacity 0.2s var(--ease);
}
.rincian-pill-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.rincian-pill-btn:not(:disabled):active { transform: scale(0.97); }
.pill-neutral { background: rgba(15, 23, 42, 0.07); color: #1e293b; }
.pill-neutral:not(:disabled):hover { background: rgba(15, 23, 42, 0.12); }
.pill-indigo { background: rgba(67, 97, 238, 0.1); color: #3f37c9; }
.pill-indigo:not(:disabled):hover { background: rgba(67, 97, 238, 0.17); }
.pill-emerald { background: rgba(16, 185, 129, 0.12); color: #047857; }
.pill-emerald:not(:disabled):hover { background: rgba(16, 185, 129, 0.2); }
.pill-ghost { background: #ffffff; color: #475569; border: 1px solid rgba(15, 23, 42, 0.1); }
.pill-ghost:not(:disabled):hover { background: #f1f5f9; color: #0f172a; }

/* Search Bar */
.rincian-search-box {
  background: #ffffff; border: 1px solid rgba(15, 23, 42, 0.1); border-radius: 999px; overflow: hidden;
  transition: border-color 0.28s var(--ease), box-shadow 0.28s var(--ease);
}
.rincian-search-box:focus-within { border-color: rgba(67, 97, 238, 0.6); box-shadow: 0 0 0 2px rgba(67, 97, 238, 0.12); }
.rincian-search-box .form-control:focus { box-shadow: none !important; }
.rincian-search-submit {
  border: 0; border-radius: 999px; padding: 6px 14px; font-size: 0.82rem; font-weight: 700; color: #ffffff;
  background: linear-gradient(135deg, #3f37c9, #4361ee); cursor: pointer;
  transition: transform 0.28s var(--ease), opacity 0.2s var(--ease);
}
.rincian-search-submit:not(:disabled):active { transform: scale(0.97); }
.rincian-search-submit:disabled { opacity: 0.55; cursor: not-allowed; }

/* Table Styling */
.rincian-table thead th {
  font-size: 0.72rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
  color: #64748b; background: #f8fafc; border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  padding-top: 10px; padding-bottom: 10px; position: sticky; top: 0; z-index: 2;
}
.rincian-table tbody td { border-bottom: 1px solid rgba(15, 23, 42, 0.045); }
.barcode-row { transition: background-color 0.2s var(--ease); }
.barcode-row:hover { background-color: rgba(67, 97, 238, 0.03) !important; }
.subcat-pill {
  display: inline-flex; padding: 2px 8px; border-radius: 999px;
  font-size: 0.74rem; font-weight: 700; background: #f1f5f9; color: #334155;
}

.hover-primary { transition: color 0.2s var(--ease); }
.hover-primary:hover { color: #3f37c9 !important; }
.hover-bg-light { transition: background-color 0.2s var(--ease); }
.hover-bg-light:hover { background-color: #f1f5f9 !important; }

.custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
.custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
.custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(100, 116, 139, 0.25); border-radius: 4px; }
.custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(100, 116, 139, 0.45); }

/* Pagination */
.rincian-pagination-bar { border-top: 1px solid rgba(15, 23, 42, 0.06); }
.rincian-size-select {
  width: auto; font-size: 0.8rem; cursor: pointer; border-radius: 999px;
  border: 1px solid rgba(15, 23, 42, 0.1); padding: 4px 28px 4px 12px;
}
.pagination .page-link {
  border: 1px solid rgba(15, 23, 42, 0.08); color: #475569;
  transition: background-color 0.2s var(--ease), color 0.2s var(--ease);
}
.pagination .page-link:hover:not(:disabled) { background-color: #f1f5f9; color: #3f37c9; }
.pagination .page-item.active .page-link {
  background: linear-gradient(135deg, #3f37c9, #4361ee); border-color: transparent; color: #fff;
}
.pagination .page-item.disabled .page-link { opacity: 0.45; background-color: #f8fafc; }
</style>
