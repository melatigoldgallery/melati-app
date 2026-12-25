<template>
  <div class="mutation-log card border-0 shadow-sm rounded-3 overflow-hidden">
    <div class="card-header bg-white border-0 py-3">
      <div class="d-flex flex-column gap-3">
        <!-- Title Section -->
        <div class="d-flex align-items-center">
          <div class="icon-box bg-light-info rounded-3 me-2 p-2 text-info">
            <i class="bi bi-clock-history fs-5"></i>
          </div>
          <div>
            <h6 class="mb-0 fw-bold text-dark">Log Mutasi Fisik</h6>
            <small class="text-muted small">Riwayat perpindahan barcode</small>
          </div>
        </div>

        <!-- Filter & Search Toolbar (Row Layout) -->
        <div class="row g-2 align-items-center mt-1">
          <!-- Dropdown Filter Col -->
          <div class="col-auto">
            <div class="input-group input-group-sm shadow-xs rounded-2 border" style="width: 160px; height: 32px;">
              <span class="input-group-text bg-white border-0 text-muted pe-1">
                <i class="bi bi-funnel fs-7"></i>
              </span>
              <select 
                v-model="selectedCategory" 
                class="form-select border-0 ps-1 bg-white custom-select-clean small fw-semibold text-dark" 
                @change="currentPage = 1"
              >
                <option v-for="cat in availableCategories" :key="cat" :value="cat">
                  {{ formatCategory(cat) }}
                </option>
              </select>
            </div>
          </div>

          <!-- Search Input & Button Col -->
          <div class="col-auto">
            <form @submit.prevent="handleSearch" class="d-flex gap-2" style="width: 280px; height: 32px;">
              <div class="input-group input-group-sm shadow-xs rounded-2 border">
                <span class="input-group-text bg-white border-0 text-muted pe-1">
                  <i class="bi bi-search fs-7"></i>
                </span>
                <input 
                  v-model="searchQuery" 
                  type="text" 
                  class="form-control border-0 ps-1 small" 
                  placeholder="Cari satu barcode..." 
                />
                <button v-if="searchQuery" type="button" class="btn btn-link text-decoration-none border-0 text-muted px-2 py-0 d-flex align-items-center justify-content-center" @click="clearSearch">
                  <i class="bi bi-x text-dark"></i>
                </button>
              </div>
              <button type="submit" class="btn btn-sm btn-primary px-3 rounded-2 hover-lift fw-semibold shadow-xs d-flex align-items-center justify-content-center" :disabled="loading" style="height: 32px;">
                Cari
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>

    <div class="card-body p-0">
      <div v-if="loading" class="text-center py-5">
        <div class="spinner-border text-info" role="status"></div>
        <p class="mt-2 text-muted small">Memuat log mutasi...</p>
      </div>

      <div v-else-if="filteredLogs.length === 0" class="text-center py-5 px-3">
        <div class="empty-state-icon bg-light-secondary text-secondary rounded-circle mx-auto mb-3 d-flex align-items-center justify-content-center" style="width: 60px; height: 60px;">
          <i class="bi bi-journal-x fs-3"></i>
        </div>
        <h6 class="fw-semibold text-dark mb-1">Tidak Ada Data</h6>
        <p class="text-muted small mb-0">
          {{ logs.length === 0 ? "Tidak ditemukan riwayat mutasi barcode." : "Tidak ditemukan riwayat mutasi barcode untuk jenis yang dipilih." }}
        </p>
      </div>

      <div v-else>
        <!-- Search Timeline Info Banner (Instead of inline timeline) -->
        <div v-if="isSearchMode && filteredLogs.length > 0" class="px-4 py-3 bg-light-subtle border-bottom d-flex align-items-center justify-content-between flex-wrap gap-2">
          <div class="d-flex align-items-center gap-2">
            <span class="badge bg-primary fs-7 monospace px-3 py-2">{{ searchedBarcode }}</span>
            <span v-if="selectedCategory" class="text-muted small">Ditemukan {{ filteredLogs.length }} dari {{ logs.length }} riwayat mutasi.</span>
            <span v-else class="text-muted small">Ditemukan {{ logs.length }} riwayat mutasi.</span>
          </div>
          <button 
            type="button" 
            class="btn btn-sm btn-outline-primary rounded-pill px-3 d-flex align-items-center gap-1.5 hover-lift"
            @click="openTimelineModal"
          >
            <i class="bi bi-clock-history"></i>
            <span>Lihat Timeline Lacak</span>
          </button>
        </div>

        <!-- Table View -->
        <div class="table-responsive">
          <table class="table table-hover align-middle mb-0">
            <thead class="table-light">
              <tr>
                <th class="ps-3" style="width: 12%">Waktu</th>
                <th style="width: 18%">Barcode</th>
                <th style="width: 10%">Kategori</th>
                <th class="text-center">Rute Perpindahan</th>
                <th style="width: 12%">Staff</th>
                <th style="width: 10%">Status</th>
                <th class="text-start" style="width: 15%">Catatan</th>
                <th class="pe-3 text-end" style="width: 12%">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="log in paginatedLogs" :key="log.id" :class="{ 'table-danger-subtle': isStopLocation(log.destination) }" class="log-row">
                <td class="ps-3 text-muted small">
                  {{ formatDate(log.timestamp) }}
                </td>
                <td class="monospace fw-bold text-primary small text-nowrap">
                  <template v-if="log.barcodes && log.barcodes.length > 1">
                    <button 
                      type="button" 
                      class="btn btn-link btn-sm p-0 monospace fw-bold text-primary text-decoration-none d-inline-flex align-items-center gap-1 align-baseline text-nowrap"
                      @click="openBulkDetail(log)"
                    >
                      <i class="bi bi-layers text-secondary"></i>
                      <span>Gabungan ({{ log.barcodes.length }} Barang)</span>
                    </button>
                  </template>
                  <template v-else>
                    <button
                      v-if="canViewCatalogDetails"
                      type="button"
                      class="btn btn-link btn-sm p-0 monospace fw-bold text-primary text-decoration-none d-inline-flex align-items-center gap-1 align-baseline text-nowrap"
                      :disabled="!getSingleLogBarcode(log) || openingSingleBarcode === getSingleLogBarcode(log)"
                      title="Lihat rincian & pratinjau barang"
                      @click="openSingleBarcodePreview(log)"
                    >
                      <span>{{ getSingleLogBarcode(log) || "-" }}</span>
                      <span
                        v-if="openingSingleBarcode && openingSingleBarcode === getSingleLogBarcode(log)"
                        class="spinner-border spinner-border-sm"
                        style="width: 0.7rem; height: 0.7rem;"
                        role="status"
                        aria-hidden="true"
                      ></span>
                    </button>
                    <span v-else>{{ getSingleLogBarcode(log) || "-" }}</span>
                  </template>
                </td>
                <td>
                  <span class="small fw-semibold">{{ log.category || "-" }}</span>
                </td>
                <td>
                  <div class="d-flex align-items-center gap-2">
                    <span class="badge bg-secondary-subtle text-secondary border px-2 py-1 d-inline-block text-truncate text-center" style="width: 130px;">
                      {{ getSubDocLabel(log.origin) }}
                    </span>
                    <i class="bi bi-arrow-right text-muted small flex-shrink-0"></i>
                    <span class="badge d-inline-block text-truncate text-center" :class="isStopLocation(log.destination) ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-primary-subtle text-primary border'" style="width: 130px;">
                      {{ getSubDocLabel(log.destination) }}
                    </span>
                  </div>
                </td>
                <td>
                  <span class="small fw-semibold text-dark d-block">{{ log.pemindah }}</span>
                </td>
                <td>
                  <span class="badge" :class="log.status === 'rejected' ? 'bg-danger' : 'bg-success'">
                    {{ log.status || 'approved' }}
                  </span>
                </td>
                <td class="text-start text-muted small italic">
                  {{ log.notes || "-" }}
                </td>
                <td class="pe-3 text-end">
                  <button
                    type="button"
                    class="btn btn-outline-danger btn-xs px-2 py-0.5 rounded-pill transition-all d-inline-flex align-items-center gap-1 align-middle border-0"
                    @click="handleRevertLog(log.id)"
                    :disabled="revertingLogId === log.id"
                  >
                    <span v-if="revertingLogId === log.id" class="spinner-border spinner-border-sm" role="status" style="width: 0.75rem; height: 0.75rem;"></span>
                    <i v-else class="bi bi-arrow-counterclockwise fs-7"></i>
                    <span>Batalkan</span>
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Pagination Controls -->
        <div v-if="totalPages > 1" class="d-flex justify-content-between align-items-center px-4 py-3 border-top bg-light-subtle">
          <div class="small text-muted">
            Menampilkan <strong>{{ (currentPage - 1) * pageSize + 1 }}</strong> - 
            <strong>{{ Math.min(currentPage * pageSize, filteredLogs.length) }}</strong> dari 
            <strong>{{ filteredLogs.length }}</strong> riwayat mutasi.
          </div>
          <nav aria-label="Page navigation">
            <ul class="pagination pagination-sm mb-0 align-items-center gap-1">
              <!-- Previous Button -->
              <li class="page-item" :class="{ disabled: currentPage === 1 }">
                <button 
                  type="button" 
                  class="page-link rounded-circle d-flex align-items-center justify-content-center p-0 border-0" 
                  style="width: 32px; height: 32px;"
                  @click="currentPage--"
                  :disabled="currentPage === 1"
                >
                  <i class="bi bi-chevron-left"></i>
                </button>
              </li>

              <!-- Page Number Buttons -->
              <li 
                v-for="p in totalPages" 
                :key="p" 
                class="page-item" 
                :class="{ active: currentPage === p }"
              >
                <button 
                  type="button" 
                  class="page-link rounded-circle d-flex align-items-center justify-content-center p-0 border-0" 
                  style="width: 32px; height: 32px; font-weight: 600;"
                  @click="currentPage = p"
                >
                  {{ p }}
                </button>
              </li>

              <!-- Next Button -->
              <li class="page-item" :class="{ disabled: currentPage === totalPages }">
                <button 
                  type="button" 
                  class="page-link rounded-circle d-flex align-items-center justify-content-center p-0 border-0" 
                  style="width: 32px; height: 32px;"
                  @click="currentPage++"
                  :disabled="currentPage === totalPages"
                >
                  <i class="bi bi-chevron-right"></i>
                </button>
              </li>
            </ul>
          </nav>
        </div>
      </div>
    </div>

    <!-- Modal Detail Bulk Barcode (Teleported to body) -->
    <Teleport to="body">
      <BulkDetailModal ref="bulkDetailModalRef" :active-floor="auth.activeFloor" :can-view-details="canViewCatalogDetails" />

      <BarcodePhotoPreviewModal
        v-if="canViewCatalogDetails"
        :item="previewTarget === 'table' ? previewItem : null"
        @close="closePreviewModal"
      />

      <!-- Modal Timeline Lacak Barcode (Teleported to body) -->
      <div class="modal fade" id="timelineModal" tabindex="-1" aria-hidden="true" ref="timelineModalRef">
        <div class="modal-dialog modal-dialog-centered" style="max-width: 580px;">
          <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
            <div class="modal-header py-3 bg-gradient-primary text-white border-0">
              <h6 class="modal-title fw-bold d-flex align-items-center gap-2">
                <i class="bi bi-clock-history"></i>
                <span>Timeline Lacak Barcode</span>
              </h6>
              <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
            </div>
            <div class="modal-body p-4 bg-light-subtle custom-scrollbar" style="max-height: 75vh; overflow-y: auto;">
              <div class="text-center mb-3">
                <span class="text-muted small d-block mb-1">KODE BARCODE</span>
                <h4 class="text-primary monospace fw-bold mb-0">{{ searchedBarcode }}</h4>
              </div>

              <!-- Kartu Ringkasan Barang -->
              <div v-if="searchedBarcode && canViewCatalogDetails" class="card border border-light-subtle shadow-sm rounded-3 mb-4 bg-white">
                <div class="card-body p-3">
                  <div class="d-flex gap-3 align-items-start">
                    <div class="flex-shrink-0">
                      <img
                        v-if="timelineItemSummary.photoUrl && !brokenTimelinePhoto"
                        :src="timelineItemSummary.photoUrl"
                        :alt="timelineItemSummary.detail.n || searchedBarcode"
                        class="rounded-3 border timeline-item-thumb"
                        style="cursor: pointer;"
                        @click="openTimelineItemPreview"
                        @error="brokenTimelinePhoto = true"
                      />
                      <div
                        v-else
                        class="rounded-3 border bg-light text-secondary d-flex flex-column align-items-center justify-content-center timeline-item-thumb"
                        :title="timelineItemSummary.isArchived ? 'Foto diarsipkan (>30 hari)' : timelineItemSummary.isInactive ? 'Foto disembunyikan' : 'Belum ada foto'"
                      >
                        <i :class="timelineItemSummary.isArchived ? 'bi bi-archive fs-5' : timelineItemSummary.isInactive ? 'bi bi-bag-check fs-5' : 'bi bi-image fs-5'"></i>
                      </div>
                    </div>

                    <div class="flex-grow-1 min-w-0">
                      <div class="d-flex align-items-center flex-wrap gap-1 mb-1">
                        <span v-if="timelineItemSummary.category" class="badge bg-primary-subtle text-primary border border-primary-subtle" style="font-size: 0.7rem;">
                          {{ timelineItemSummary.category }}
                        </span>
                        <span
                          v-if="timelineItemSummary.currentLoc"
                          class="badge border"
                          :class="timelineItemSummary.isInactive ? 'bg-danger-subtle text-danger border-danger-subtle' : 'bg-success-subtle text-success border-success-subtle'"
                          style="font-size: 0.7rem;"
                        >
                          {{ getSubDocLabel(timelineItemSummary.currentLoc) }}
                        </span>
                        <span v-if="timelineItemSummary.isArchived" class="badge bg-secondary-subtle text-secondary border" style="font-size: 0.68rem;">
                          Arsip
                        </span>
                      </div>

                      <div class="fw-bold text-dark small mb-2" style="line-height: 1.35;">
                        {{ timelineItemSummary.detail.n || (resolvingTimelineDetail ? "Memuat rincian barang..." : "Rincian barang belum tersedia") }}
                      </div>

                      <div class="row g-1 small text-secondary" style="font-size: 0.76rem;">
                        <div class="col-6">
                          <span>Berat EK:</span> <strong class="text-dark">{{ formatWeight(timelineItemSummary.detail.b) }}</strong>
                        </div>
                        <div v-if="timelineItemSummary.detail.ep > 0" class="col-6">
                          <span>Berat EP:</span> <strong class="text-dark">{{ formatWeight(timelineItemSummary.detail.ep) }}</strong>
                        </div>
                        <div class="col-6">
                          <span>Kadar:</span> <strong class="text-dark">{{ formatKadar(timelineItemSummary.detail.k) }}</strong>
                        </div>
                        <div class="col-6">
                          <span>Size:</span> <strong class="text-dark">{{ timelineItemSummary.detail.s || "-" }}</strong>
                        </div>
                        <div class="col-6">
                          <span>Pabrik:</span> <strong class="text-dark">{{ timelineItemSummary.detail.p || "-" }}</strong>
                        </div>
                        <div class="col-6">
                          <span>Nota Reg:</span> <strong class="text-dark monospace">{{ timelineItemSummary.detail.nr || "-" }}</strong>
                        </div>
                      </div>

                      <div class="d-flex align-items-center flex-wrap gap-2 mt-2 pt-2 border-top border-light">

                        <button
                          v-if="!timelineItemSummary.detail.hasDetail && remainingOlderMonthsCount > 0"
                          type="button"
                          class="btn btn-outline-secondary btn-xs rounded-pill px-2.5 py-1 d-inline-flex align-items-center gap-1"
                          :disabled="searchingOlderArchive || resolvingTimelineDetail"
                          @click="searchOlderTimelineArchive"
                        >
                          <span v-if="searchingOlderArchive" class="spinner-border spinner-border-sm" style="width: 0.7rem; height: 0.7rem;" role="status"></span>
                          <i v-else class="bi bi-archive"></i>
                          <span>Cari di Arsip Lebih Lama</span>
                        </button>
                      </div>

                      <div v-if="!timelineItemSummary.detail.hasDetail && searchedOlderArchive && remainingOlderMonthsCount === 0" class="text-muted mt-1" style="font-size: 0.72rem;">
                        Detail tidak ditemukan pada arsip bulan tersedia.
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div v-if="sortedLogsForTimeline.length === 0" class="text-center py-4 text-muted small">
                Tidak ada riwayat untuk barcode ini.
              </div>
              <div v-else class="timeline-custom-modal ps-3 border-start position-relative ms-2">
                <div 
                  v-for="(log, idx) in sortedLogsForTimeline" 
                  :key="log.id" 
                  class="timeline-item-modal position-relative pb-4"
                >
                  <div class="timeline-dot-modal" :class="getTimelineDotClass(log, idx === 0)"></div>
                  <div class="timeline-card-modal p-3 bg-white border border-light-subtle rounded-3 shadow-sm-hover transition-all text-start">
                    <!-- Route Flow (Asal -> Tujuan) -->
                    <div class="d-flex align-items-center gap-2 mb-2.5 flex-wrap">
                      <span class="badge bg-secondary-subtle text-secondary border px-2 py-1 small fw-bold">
                        {{ getSubDocLabel(getBarcodeOriginInLog(log, searchedBarcode)) }}
                      </span>
                      <i class="bi bi-arrow-right text-muted fs-6"></i>
                      <span class="badge px-2 py-1 small fw-bold" :class="isStopLocation(log.destination) ? 'bg-danger-subtle text-danger border border-danger-subtle' : 'bg-primary-subtle text-primary border'">
                        {{ getSubDocLabel(log.destination) }}
                      </span>
                      
                      <!-- Status Badge -->
                      <span v-if="log.destination === 'laku'" class="badge bg-success text-white px-2 py-1 rounded-pill ms-1" style="font-size: 0.65rem;">
                        <i class="bi bi-check-circle me-1"></i>Terjual
                      </span>
                      <span v-else-if="log.destination === 'mutasi'" class="badge bg-danger text-white px-2 py-1 rounded-pill ms-1" style="font-size: 0.65rem;">
                        <i class="bi bi-arrow-left-right me-1"></i>Mutasi Keluar
                      </span>
                    </div>

                    <!-- Staff & Time Info -->
                    <div class="d-flex justify-content-between align-items-center text-muted small border-top pt-2" style="font-size: 0.78rem;">
                      <div>
                        <i class="bi bi-person me-1"></i>
                        <span>Sales: <strong>{{ log.pemindah }}</strong></span>
                      </div>
                      <div>
                        <i class="bi bi-clock me-1"></i>
                        <span>{{ formatDate(log.timestamp) }}</span>
                      </div>
                    </div>

                    <!-- Notes -->
                    <div v-if="log.notes" class="mt-2 p-2 bg-light rounded text-muted italic small border-start border-3 border-warning" style="font-size: 0.75rem;">
                      <i class="bi bi-chat-left-text me-1"></i> "{{ log.notes }}"
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div class="modal-footer py-2 border-0 bg-light-subtle">
              <button type="button" class="btn btn-secondary btn-sm rounded-pill px-3" data-bs-dismiss="modal">
                Tutup
              </button>
            </div>
          </div>
        </div>
        <BarcodePhotoPreviewModal
          v-if="canViewCatalogDetails"
          :item="previewTarget === 'timeline' ? previewItem : null"
          @close="closePreviewModal"
        />
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, computed, watch } from "vue";
import { collection, query, where, getDocs, orderBy, limit, onSnapshot } from "firebase/firestore";
import { db } from "@/config/firebase";
import { useAuthStore } from "@/stores/auth";
import { useAlert } from "@/composables/useAlert";
import { Modal } from "bootstrap";
import BulkDetailModal from "./BulkDetailModal.vue";
import Swal from "sweetalert2";
import { revertMutationLog } from "@/services/barcode-service";
import { formatLocationLabel, getCachedSettings } from "@/services/inventory-setting-service";
import { verifyInputBaruPassword } from "@/services/inventory-service";
import {
  catalogRevision,
  getCatalogDetailAny,
  getCatalogLocationEntry,
  isActiveLocation,
  resolveBarcodePhotoUrl,
  resolveCatalogDetailsForBarcodes,
  syncCatalogIndex,
} from "@/services/catalog-index-service";
import { formatKadar, formatWeight, normalizeDetailRecord, toMillisSafe } from "@/utils/catalog-search";
import BarcodePhotoPreviewModal from "@/components/inventory/BarcodePhotoPreviewModal.vue";

const props = defineProps({
  canViewDetails: { type: Boolean, default: false },
  cards: { type: Array, default: () => [] },
});

const auth = useAuthStore();
const { toast, error: showError, confirm } = useAlert();
const isSupervisor = computed(() => {
  const role = String(auth.userRole || "").trim().toLowerCase();
  const username = String(auth.user?.username || auth.user?.displayName || "").trim().toLowerCase();
  return role === "supervisor" || username === "supervisor";
});
const canViewCatalogDetails = computed(() => props.canViewDetails || isSupervisor.value);
const revertingLogId = ref("");

async function handleRevertLog(logId) {
  let accessCode = "";

  if (isSupervisor.value) {
    // Hanya Supervisor: konfirmasi langsung tanpa kode akses
    const result = await confirm({
      title: "Batalkan Sesi?",
      text: "Semua barcode yang ditambahkan/dipindahkan pada sesi ini akan dihapus/di-revert massal, dan stok fisik dipulihkan otomatis.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonText: "Ya, Batalkan",
      cancelButtonText: "Batal"
    });

    if (!result.isConfirmed) return;
  } else {
    // Selain Supervisor (Admin, Staff, dll): wajib memasukkan kode akses Tim Input
    const { value: pin, isConfirmed } = await Swal.fire({
      title: "Masukkan Password",
      html: `
        <div class="small text-muted mb-3 text-start">
          Membatalkan sesi ini memerlukan verifikasi.
        </div>
      `,
      input: "password",
      inputPlaceholder: "Masukkan Password...",
      inputAttributes: {
        autocomplete: "off",
        autocapitalize: "off"
      },
      showCancelButton: true,
      confirmButtonText: "Verifikasi",
      cancelButtonText: "Batal",
      confirmButtonColor: "#dc3545",
      cancelButtonColor: "#6c757d",
      showLoaderOnConfirm: true,
      preConfirm: async (inputPin) => {
        const cleanPin = String(inputPin || "").trim();
        if (!cleanPin) {
          Swal.showValidationMessage("Password wajib diisi!");
          return false;
        }
        const isValid = await verifyInputBaruPassword(cleanPin, auth.activeFloor);
        if (!isValid) {
          Swal.showValidationMessage("Password salah!");
          return false;
        }
        return cleanPin;
      }
    });

    if (!isConfirmed || !pin) return;
    accessCode = pin;
  }

  revertingLogId.value = logId;
  try {
    await revertMutationLog({ logId, floorId: auth.activeFloor, accessCode });
    toast("Sesi mutasi berhasil dibatalkan dan stok dipulihkan.");
  } catch (e) {
    showError("Gagal membatalkan sesi mutasi", e.message);
  } finally {
    revertingLogId.value = "";
  }
}

const logs = ref([]);
const loading = ref(false);
const searchQuery = ref("");
const searchedBarcode = ref("");
const isSearchMode = ref(false);

const selectedCategory = ref("KALUNG");
const activeCards = ref([]);

const availableCategories = computed(() => {
  return activeCards.value;
});

const filteredLogs = computed(() => {
  if (isSearchMode.value) return logs.value;
  if (!selectedCategory.value) return logs.value;
  return logs.value.filter(log => {
    const logCat = (log.category || "").toUpperCase().trim();
    return logCat === selectedCategory.value.toUpperCase().trim();
  });
});

function formatCategory(cat) {
  if (!cat) return "";
  const upper = cat.toUpperCase();
  if (upper === "HALA & SDW") return "Hala & SDW";
  if (upper === "KENDARI & EMAS BALI") return "Kendari & Emas Bali";
  return cat.split(" ").map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ");
}

const currentPage = ref(1);
const pageSize = ref(20);

const totalPages = computed(() => {
  return Math.ceil(filteredLogs.value.length / pageSize.value);
});

const paginatedLogs = computed(() => {
  const start = (currentPage.value - 1) * pageSize.value;
  return filteredLogs.value.slice(start, start + pageSize.value);
});

const bulkDetailModalRef = ref(null);
const timelineModalRef = ref(null);
let timelineModalInstance = null;

const previewItem = ref(null);
const previewTarget = ref("");
const openingSingleBarcode = ref("");
const resolvingTimelineDetail = ref(false);
const searchingOlderArchive = ref(false);
const searchedOlderArchive = ref(false);
const remainingOlderMonthsCount = ref(0);
const brokenTimelinePhoto = ref(false);

function closePreviewModal() {
  previewItem.value = null;
  previewTarget.value = "";
}

function getSingleLogBarcode(log) {
  const fromArray = Array.isArray(log?.barcodes) && log.barcodes.length === 1
    ? (typeof log.barcodes[0] === "string" ? log.barcodes[0] : log.barcodes[0]?.barcode)
    : "";
  return String(log?.barcode || fromArray || "").trim().toUpperCase();
}

function buildPreviewPayload(barcode, { fallbackCat = "", fallbackLoc = "" } = {}) {
  const floor = auth.activeFloor;
  const rawDetail = getCatalogDetailAny(floor, barcode);
  const detail = normalizeDetailRecord(rawDetail);
  const locEntry = getCatalogLocationEntry(floor, barcode);
  const currentLoc = locEntry ? locEntry[0] : fallbackLoc;
  const isArchived = Boolean(rawDetail?.isArchived);
  const isInactive = isArchived || (currentLoc ? !isActiveLocation(currentLoc) : false);
  const photoUrl = isInactive ? "" : resolveBarcodePhotoUrl(floor, barcode, detail, currentLoc);
  return {
    barcode,
    category: locEntry?.[1] || fallbackCat || "",
    location: currentLoc,
    locationLabel: getSubDocLabel(currentLoc),
    isInactive,
    isArchived,
    photoUrl,
    ...detail,
  };
}

async function openSingleBarcodePreview(log) {
  if (!canViewCatalogDetails.value) return;
  const bc = getSingleLogBarcode(log);
  if (!bc || !auth.activeFloor) return;
  openingSingleBarcode.value = bc;
  try {
    await syncCatalogIndex(auth.activeFloor).catch(() => {});
    const isInactiveLog = isStopLocation(log.destination);
    const logMs = toMillisSafe(log.timestamp);
    const isRecentActive = !isInactiveLog && logMs > 0 && Date.now() - logMs < 15 * 60 * 1000;
    await resolveCatalogDetailsForBarcodes(auth.activeFloor, [bc], {
      hintTimestamps: log.timestamp ? [log.timestamp] : [],
      skipArchiveIfLikelyNew: isRecentActive,
      isInactiveLog,
    });
    previewTarget.value = "table";
    previewItem.value = buildPreviewPayload(bc, {
      fallbackCat: log.category || "",
      fallbackLoc: log.destination || "",
    });
  } finally {
    openingSingleBarcode.value = "";
  }
}

const timelineItemSummary = computed(() => {
  catalogRevision.value;
  const bc = searchedBarcode.value;
  const list = sortedLogsForTimeline.value;
  const newestLog = list.length > 0 ? list[list.length - 1] : null;
  if (!bc || !canViewCatalogDetails.value) {
    return {
      detail: normalizeDetailRecord(null),
      category: "",
      currentLoc: "",
      isArchived: false,
      isInactive: false,
      photoUrl: "",
    };
  }
  const rawDetail = getCatalogDetailAny(auth.activeFloor, bc);
  const detail = normalizeDetailRecord(rawDetail);
  const locEntry = getCatalogLocationEntry(auth.activeFloor, bc);
  const currentLoc = locEntry ? locEntry[0] : (newestLog?.destination || "");
  const category = locEntry?.[1] || newestLog?.category || "";
  const isArchived = Boolean(rawDetail?.isArchived);
  const isInactive = isArchived || (currentLoc ? !isActiveLocation(currentLoc) : false);
  const photoUrl = isInactive ? "" : resolveBarcodePhotoUrl(auth.activeFloor, bc, detail, currentLoc);
  return { detail, category, currentLoc, isArchived, isInactive, photoUrl };
});

async function resolveTimelineItemDetail() {
  if (!canViewCatalogDetails.value) return;
  const bc = searchedBarcode.value;
  if (!bc || !auth.activeFloor) return;
  resolvingTimelineDetail.value = true;
  searchedOlderArchive.value = false;
  brokenTimelinePhoto.value = false;
  try {
    await syncCatalogIndex(auth.activeFloor).catch(() => {});
    const list = sortedLogsForTimeline.value;
    const newestLog = list.length > 0 ? list[list.length - 1] : null;
    const isInactiveLog = newestLog ? isStopLocation(newestLog.destination) : false;
    const newestMs = newestLog ? toMillisSafe(newestLog.timestamp) : 0;
    const isRecentActive = !isInactiveLog && newestMs > 0 && Date.now() - newestMs < 15 * 60 * 1000;
    const hintTimestamps = list.map((l) => l.timestamp).filter(Boolean);

    const res = await resolveCatalogDetailsForBarcodes(auth.activeFloor, [bc], {
      hintTimestamps,
      skipArchiveIfLikelyNew: isRecentActive,
      isInactiveLog,
    });
    remainingOlderMonthsCount.value = res.remainingOlderMonthsCount || 0;
  } finally {
    resolvingTimelineDetail.value = false;
  }
}

async function searchOlderTimelineArchive() {
  if (!canViewCatalogDetails.value) return;
  const bc = searchedBarcode.value;
  if (!bc || !auth.activeFloor) return;
  searchingOlderArchive.value = true;
  try {
    const res = await resolveCatalogDetailsForBarcodes(auth.activeFloor, [bc], {
      searchOlderMonths: true,
    });
    remainingOlderMonthsCount.value = res.remainingOlderMonthsCount || 0;
    searchedOlderArchive.value = true;
  } finally {
    searchingOlderArchive.value = false;
  }
}

function openTimelineItemPreview() {
  const bc = searchedBarcode.value;
  if (!bc || !canViewCatalogDetails.value) return;
  const list = sortedLogsForTimeline.value;
  const newestLog = list.length > 0 ? list[list.length - 1] : null;
  previewTarget.value = "timeline";
  previewItem.value = buildPreviewPayload(bc, {
    fallbackCat: newestLog?.category || "",
    fallbackLoc: newestLog?.destination || "",
  });
}

function openBulkDetail(log) {
  bulkDetailModalRef.value?.show(log);
}

function openTimelineModal() {
  if (!timelineModalInstance && timelineModalRef.value) {
    timelineModalInstance = Modal.getOrCreateInstance(timelineModalRef.value);
  }
  timelineModalInstance?.show();
  resolveTimelineItemDetail();
}

function getBarcodeOriginInLog(log, barcode) {
  if (log.barcodes && Array.isArray(log.barcodes)) {
    const item = log.barcodes.find(b => b.barcode === barcode);
    if (item) return item.origin;
  }
  return log.origin;
}

const sortedLogsForTimeline = computed(() => {
  // Sort timeline logs from oldest to newest for chronological flow
  return [...logs.value].sort((a, b) => {
    const timeA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date(a.timestamp);
    const timeB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date(b.timestamp);
    return timeA - timeB;
  });
});

function isStopLocation(loc) {
  return ["mutasi", "laku"].includes(loc);
}

function getTimelineDotClass(log, isFirst) {
  if (isStopLocation(log.destination)) return 'bg-danger shadow-danger';
  if (isFirst) return 'bg-success shadow-success';
  return 'bg-primary shadow-primary';
}

function getSubDocLabel(key) {
  return formatLocationLabel(key);
}

function formatDate(value) {
  if (!value) return "-";
  let d;
  if (value.toDate) d = value.toDate();
  else d = new Date(value);
  
  if (Number.isNaN(d.getTime())) return "-";
  const dd = `${d.getDate()}`.padStart(2, "0");
  const mm = `${d.getMonth() + 1}`.padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = `${d.getHours()}`.padStart(2, "0");
  const mi = `${d.getMinutes()}`.padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
}

let unsubLogs = null;

async function loadLogs() {
  loading.value = true;
  isSearchMode.value = false;
  currentPage.value = 1;
  logs.value = [];
  
  if (unsubLogs) unsubLogs();
  
  try {
    const q = query(
      collection(db, "floors", auth.activeFloor, "barcodeMutationLogs"),
      orderBy("timestamp", "desc"),
      limit(100)
    );
    
    unsubLogs = onSnapshot(q, (snaps) => {
      logs.value = snaps.docs
        .map(doc => ({
          id: doc.id,
          ...doc.data()
        }))
        .filter(log => {
          const pemindah = String(log.pemindah || "").toLowerCase();
          const notes = String(log.notes || "").toLowerCase();
          const isSync = pemindah.includes("sync") || pemindah.includes("desktop") || notes.includes("sync") || notes.includes("kasir desktop");
          return !isSync;
        });
      loading.value = false;
    }, (e) => {
      showError("Gagal memuat log mutasi", e.message);
      loading.value = false;
    });
  } catch (e) {
    showError("Gagal memuat log mutasi", e.message);
    loading.value = false;
  }
}

async function handleSearch() {
  const queryVal = searchQuery.value.trim().toUpperCase();
  currentPage.value = 1;
  if (!queryVal) {
    await loadLogs();
    return;
  }

  if (unsubLogs) unsubLogs();
  loading.value = true;
  isSearchMode.value = true;
  searchedBarcode.value = queryVal;
  try {
    const qSingle = query(
      collection(db, "floors", auth.activeFloor, "barcodeMutationLogs"),
      where("barcode", "==", queryVal),
      limit(50)
    );
    const qBulk = query(
      collection(db, "floors", auth.activeFloor, "barcodeMutationLogs"),
      where("barcodeIds", "array-contains", queryVal),
      limit(50)
    );
    const qSyncSingle = query(
      collection(db, "floors", auth.activeFloor, "desktopSyncLogs"),
      where("barcode", "==", queryVal),
      limit(50)
    );
    const qSyncBulk = query(
      collection(db, "floors", auth.activeFloor, "desktopSyncLogs"),
      where("barcodeIds", "array-contains", queryVal),
      limit(50)
    );

    const [snapSingle, snapBulk, snapSyncSingle, snapSyncBulk] = await Promise.all([
      getDocs(qSingle),
      getDocs(qBulk),
      getDocs(qSyncSingle),
      getDocs(qSyncBulk)
    ]);

    const logMap = new Map();
    [...snapSingle.docs, ...snapBulk.docs, ...snapSyncSingle.docs, ...snapSyncBulk.docs].forEach(doc => {
      logMap.set(doc.id, { id: doc.id, ...doc.data() });
    });

    const combined = Array.from(logMap.values()).sort((a, b) => {
      const timeA = a.timestamp?.toDate ? a.timestamp.toDate() : new Date(a.timestamp || 0);
      const timeB = b.timestamp?.toDate ? b.timestamp.toDate() : new Date(b.timestamp || 0);
      return timeB - timeA;
    });

    logs.value = combined;
    if (combined.length > 0) {
      setTimeout(() => {
        openTimelineModal();
      }, 50);
    }
  } catch (e) {
    showError("Gagal melacak barcode", e.message);
  } finally {
    loading.value = false;
  }
}

function applyCardsList(cardsList = []) {
  activeCards.value = (cardsList || [])
    .filter((card) => card && card.enabled !== false && card.type !== "computer")
    .map((card) => (typeof card === "string" ? card : card.id))
    .filter(Boolean);

  if (activeCards.value.length > 0) {
    if (!selectedCategory.value || !activeCards.value.includes(selectedCategory.value)) {
      selectedCategory.value = activeCards.value.includes("KALUNG")
        ? "KALUNG"
        : activeCards.value[0];
    }
  }
}

watch(
  () => props.cards,
  (cards) => {
    if (Array.isArray(cards) && cards.length > 0) {
      applyCardsList(cards);
    } else {
      applyCardsList(getCachedSettings(auth.activeFloor)?.cards || []);
    }
  },
  { immediate: true }
);

watch(
  () => auth.activeFloor,
  (next, prev) => {
    if (!next || next === prev) return;
    searchQuery.value = "";
    isSearchMode.value = false;
    searchedBarcode.value = "";
    logs.value = [];
    if (!Array.isArray(props.cards) || props.cards.length === 0) {
      applyCardsList(getCachedSettings(next)?.cards || []);
    }
    loadLogs();
  }
);

onMounted(() => {
  loadLogs();
});

onUnmounted(() => {
  if (unsubLogs) unsubLogs();
});

function clearSearch() {
  searchQuery.value = "";
  if (activeCards.value.includes("KALUNG")) {
    selectedCategory.value = "KALUNG";
  } else if (activeCards.value.length > 0) {
    selectedCategory.value = activeCards.value[0];
  }
  loadLogs();
}
</script>

<style scoped>
.icon-box {
  width: 38px;
  height: 38px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.bg-light-info {
  background-color: rgba(13, 202, 240, 0.1);
}
.bg-light-secondary {
  background-color: rgba(108, 117, 125, 0.1);
}
.monospace {
  font-family: monospace;
}
.hover-lift {
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}
.hover-lift:hover {
  transform: translateY(-1px);
  box-shadow: 0 4px 8px rgba(0, 0, 0, 0.08);
}
.table-danger-subtle {
  background-color: rgba(220, 53, 69, 0.03) !important;
}
.log-row {
  transition: background-color 0.15s ease;
}
.log-row:hover {
  background-color: rgba(248, 249, 250, 0.8) !important;
}

/* Timeline CSS */
.timeline-container {
  margin-top: 15px;
}
.timeline-item {
  min-height: 60px;
}
.timeline-dot {
  position: absolute;
  left: -21px;
  top: 4px;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2px solid #fff;
}
.shadow-primary {
  box-shadow: 0 0 0 3px rgba(63, 55, 201, 0.25);
}
.shadow-success {
  box-shadow: 0 0 0 3px rgba(25, 135, 84, 0.25);
}
.shadow-danger {
  box-shadow: 0 0 0 3px rgba(220, 53, 69, 0.25);
}
.timeline-content {
  border-radius: 8px;
}
.italic {
  font-style: italic;
}
/* Force reload cache */

.modal-header {
  background: linear-gradient(135deg, #5966e0 0%, #4c63d2 100%);
  color: #fff;
}

.modal-header .btn-close {
  filter: invert(1);
}

.custom-scrollbar::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}

.custom-scrollbar::-webkit-scrollbar-track {
  background: transparent;
}

.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(100, 116, 139, 0.25);
  border-radius: 4px;
}

.custom-scrollbar::-webkit-scrollbar-thumb:hover {
  background: rgba(100, 116, 139, 0.45);
}

/* Timeline modal styling */
.timeline-custom-modal {
  border-left: 2px solid #e2e8f0 !important;
  padding-left: 18px;
}

.timeline-item-modal {
  position: relative;
}

.timeline-dot-modal {
  position: absolute;
  left: -24px;
  top: 15px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid #fff;
  z-index: 2;
}

.timeline-card-modal {
  background-color: #fff;
  border-radius: 10px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}

.bg-gradient-primary {
  background: linear-gradient(135deg, #4f46e5 0%, #3b82f6 100%) !important;
}

.shadow-sm-hover {
  transition: all 0.2s ease-in-out;
}

.shadow-sm-hover:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.06);
}
.custom-select-clean {
  cursor: pointer;
  outline: none;
  box-shadow: none !important;
}
.custom-select-clean:focus {
  background-color: #fff;
}
.timeline-item-thumb {
  width: 64px;
  height: 64px;
  object-fit: cover;
  background-color: #f8fafc;
}
</style>