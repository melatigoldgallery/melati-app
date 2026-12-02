<template>
  <Teleport to="body">
    <div class="modal fade" id="bulkDetailModal" tabindex="-1" aria-hidden="true" ref="modalRef">
    <div class="modal-dialog modal-dialog-centered modal-xl">
      <div class="modal-content border-0 shadow-lg rounded-4 overflow-hidden">
        <div class="modal-header py-3 bg-primary text-white border-0 d-flex justify-content-between align-items-center">
          <h6 class="modal-title fw-bold mb-0">
            <i class="bi bi-list-check me-2"></i>
            Detail Perpindahan Gabungan ({{ selectedLog?.barcodes?.length || 0 }} Barang)
          </h6>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
        </div>
        <div class="modal-body bg-light-subtle" style="min-height: 400px;">
          <div v-if="selectedLog" class="mb-3">
            <div class="row g-2 bg-light rounded-2 small p-0 mb-0">
              <div class="col-3"><strong>Waktu:</strong> {{ formatDate(selectedLog.timestamp) }}</div>
              <div class="col-3"><strong>Sales:</strong> {{ selectedLog.pemindah || selectedLog.createdBy || '-' }}</div>
              <div class="col-6 text-end d-flex justify-content-end">
                <button 
                  type="button" 
                  class="btn btn-secondary btn-sm rounded-pill px-2 py-1 d-flex align-items-center gap-2 shadow-sm"
                  style="font-size: 0.8rem;"
                  @click="copyAllBarcodes"
                  :disabled="!selectedLog?.barcodes?.length"
                >
                  <i class="bi" :class="copiedAll ? 'bi-check-lg text-success' : 'bi-clipboard'"></i>
                  <span>{{ copiedAll ? 'Copied' : 'Copy Semua Barcode' }}</span>
                </button>
              </div>                  
            </div>
            <div class="row g-2 mb-3 bg-light rounded-2 small p-0">
              <div class="col-3"><strong>Asal:</strong> {{ getSubDocLabel(selectedLog.origin) }}</div>
              <div class="col-3"><strong>Tujuan:</strong> {{ getSubDocLabel(selectedLog.destination) }}</div>
              <div class="col-4" v-if="selectedLog.notes"><strong>Catatan:</strong> {{ selectedLog.notes }}</div>
            </div>

            <div v-if="canViewCatalogDetails && resolvingDetails" class="d-flex align-items-center gap-2 text-primary small mb-2">
              <span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>
              <span>Memuat rincian barang...</span>
            </div>

            <div class="table-responsive border border-light rounded-4 shadow-sm bg-white custom-scrollbar" style="max-height: 360px; overflow-y: auto;">
              <table class="table table-sm table-hover align-middle mb-0" style="font-size: 0.84rem;">
                <thead class="table-secondary">
                  <tr>
                    <th class="ps-3" style="width: 48px;">No</th>
                    <th v-if="canViewCatalogDetails" class="text-center" style="width: 54px;">Foto</th>
                    <th>Barcode</th>
                    <th v-if="canViewCatalogDetails">Nama Barang</th>
                    <th v-if="canViewCatalogDetails" class="text-end">Berat EK</th>
                    <th v-if="canViewCatalogDetails" class="text-end">Kadar</th>
                    <th v-if="canViewCatalogDetails">Size</th>
                    <th>Detail/Warna</th>
                    <th class="pe-3">Asal</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(item, idx) in enrichedPaginatedBarcodes"
                    :key="item.barcode"
                    class="bulk-detail-row"
                    :style="canViewCatalogDetails ? 'cursor: pointer;' : ''"
                    @click="canViewCatalogDetails && openPreview(item)"
                  >
                    <td class="ps-3 text-muted">{{ (detailPage - 1) * detailPageSize + idx + 1 }}</td>
                    <td v-if="canViewCatalogDetails" class="text-center">
                      <img
                        v-if="item.photoUrl && !brokenPhotos[item.barcode]"
                        :src="item.photoUrl"
                        :alt="item.detail.n || item.barcode"
                        loading="lazy"
                        decoding="async"
                        class="rounded border bulk-thumb"
                        @error="brokenPhotos[item.barcode] = true"
                      />
                      <div
                        v-else
                        class="bulk-thumb-placeholder rounded border bg-light text-muted d-inline-flex align-items-center justify-content-center"
                        :title="item.isArchived ? 'Foto diarsipkan' : item.isInactive ? 'Foto disembunyikan' : 'Tanpa Foto'"
                      >
                        <i class="bi bi-image"></i>
                      </div>
                    </td>
                    <td class="monospace fw-bold text-primary text-nowrap">{{ item.barcode }}</td>
                    <td v-if="canViewCatalogDetails">
                      <div class="fw-semibold text-dark">{{ item.detail.n || "-" }}</div>
                      <small v-if="item.isArchived" class="text-muted" style="font-size: 0.7rem;">Arsip</small>
                      <small v-else-if="!item.detail.hasDetail" class="text-muted" style="font-size: 0.7rem;">
                        Detail belum tersinkron
                      </small>
                    </td>
                    <td v-if="canViewCatalogDetails" class="text-end fw-semibold text-nowrap">{{ formatWeight(item.detail.b) }}</td>
                    <td v-if="canViewCatalogDetails" class="text-end fw-semibold text-nowrap">{{ formatKadar(item.detail.k) }}</td>
                    <td v-if="canViewCatalogDetails" class="text-nowrap">{{ item.detail.s || "-" }}</td>
                    <td>
                      <span class="badge bg-light text-dark border">
                        {{ item.detailType || '-' }}
                      </span>
                    </td>
                    <td class="pe-3 text-muted text-nowrap">{{ getSubDocLabel(item.origin === selectedLog.destination ? 'sistem_baru' : item.origin) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Pagination Controls client-side -->
            <div v-if="selectedLog.barcodes.length > detailPageSize" class="d-flex justify-content-between align-items-center mt-3 pt-3 border-top border-light">
              <button
                class="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1.5 d-flex align-items-center gap-1.5"
                :disabled="detailPage === 1"
                @click="detailPage--"
              >
                <i class="bi bi-chevron-left"></i>
                Sebelumnya
              </button>
              <span class="small fw-bold text-secondary">Halaman {{ detailPage }} dari {{ totalDetailPages }}</span>
              <button
                class="btn btn-sm btn-outline-secondary rounded-pill px-3 py-1.5 d-flex align-items-center gap-1.5"
                :disabled="detailPage >= totalDetailPages"
                @click="detailPage++"
              >
                Berikutnya
                <i class="bi bi-chevron-right"></i>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
    <BarcodePhotoPreviewModal v-if="canViewCatalogDetails" :item="previewItem" @close="previewItem = null" />
  </div>
  </Teleport>
</template>

<script setup>
import { ref, computed, reactive, watch, onMounted } from "vue";
import { Modal } from "bootstrap";
import { useAuthStore } from "@/stores/auth";
import { formatLocationLabel } from "@/services/inventory-setting-service";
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
  activeFloor: { type: String, default: "" },
  canViewDetails: { type: Boolean, default: false },
});

const auth = useAuthStore();
const effectiveFloor = computed(() => props.activeFloor || auth.activeFloor);
const canViewCatalogDetails = computed(() => {
  const role = String(auth.userRole || "").trim().toLowerCase();
  const username = String(auth.user?.username || auth.user?.displayName || "").trim().toLowerCase();
  return props.canViewDetails || role === "supervisor" || username === "supervisor";
});

const selectedLog = ref(null);
const detailPage = ref(1);
const detailPageSize = 10;
const copiedAll = ref(false);
const resolvingDetails = ref(false);
const previewItem = ref(null);
const brokenPhotos = reactive({});
const modalRef = ref(null);
let modalInstance = null;

const totalDetailPages = computed(() => {
  if (!selectedLog.value?.barcodes) return 0;
  return Math.ceil(selectedLog.value.barcodes.length / detailPageSize);
});

const paginatedDetailBarcodes = computed(() => {
  if (!selectedLog.value?.barcodes) return [];
  const start = (detailPage.value - 1) * detailPageSize;
  return selectedLog.value.barcodes.slice(start, start + detailPageSize);
});

const isInactiveDestination = computed(() =>
  ["laku", "mutasi"].includes(String(selectedLog.value?.destination || "").trim().toLowerCase())
);

const enrichedPaginatedBarcodes = computed(() => {
  catalogRevision.value;
  const floor = effectiveFloor.value;
  const canView = canViewCatalogDetails.value;
  return paginatedDetailBarcodes.value.map((item) => {
    const rawDetail = canView ? getCatalogDetailAny(floor, item.barcode) : null;
    const detail = normalizeDetailRecord(rawDetail);
    const locEntry = canView ? getCatalogLocationEntry(floor, item.barcode) : null;
    const currentLoc = locEntry ? locEntry[0] : (isInactiveDestination.value ? selectedLog.value?.destination : "");
    const isArchived = Boolean(rawDetail?.isArchived);
    const isInactive = isInactiveDestination.value || isArchived || (currentLoc ? !isActiveLocation(currentLoc) : false);
    const photoUrl = !canView || isInactive ? "" : resolveBarcodePhotoUrl(floor, item.barcode, detail, currentLoc);
    return {
      ...item,
      category: item.category || locEntry?.[1] || selectedLog.value?.category || "",
      detail,
      currentLoc,
      isArchived,
      isInactive,
      photoUrl,
    };
  });
});

async function resolveCurrentPageDetails() {
  if (!canViewCatalogDetails.value) return;
  const log = selectedLog.value;
  const floor = effectiveFloor.value;
  const pageItems = paginatedDetailBarcodes.value;
  if (!log || !floor || pageItems.length === 0) return;

  resolvingDetails.value = true;
  try {
    await syncCatalogIndex(floor).catch(() => {});
    const logMs = toMillisSafe(log.timestamp);
    const isRecentActive = !isInactiveDestination.value && logMs > 0 && Date.now() - logMs < 15 * 60 * 1000;
    await resolveCatalogDetailsForBarcodes(
      floor,
      pageItems.map((it) => it.barcode),
      {
        hintTimestamps: log.timestamp ? [log.timestamp] : [],
        skipArchiveIfLikelyNew: isRecentActive,
        isInactiveLog: isInactiveDestination.value,
      }
    );
  } finally {
    resolvingDetails.value = false;
  }
}

watch(
  () => [selectedLog.value?.id, selectedLog.value?.timestamp, detailPage.value],
  () => {
    if (selectedLog.value) {
      resolveCurrentPageDetails();
    }
  }
);

function openPreview(item) {
  if (!canViewCatalogDetails.value) return;
  const loc = item.currentLoc || selectedLog.value?.destination || "";
  previewItem.value = {
    barcode: item.barcode,
    category: item.category || selectedLog.value?.category || "",
    location: loc,
    locationLabel: getSubDocLabel(loc),
    isInactive: item.isInactive,
    isArchived: item.isArchived,
    photoUrl: item.photoUrl,
    ...item.detail,
  };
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

async function copyAllBarcodes() {
  if (!selectedLog.value?.barcodes) return;
  const list = selectedLog.value.barcodes.map(b => b.barcode).join("\n");
  try {
    await navigator.clipboard.writeText(list);
    copiedAll.value = true;
    setTimeout(() => {
      copiedAll.value = false;
    }, 2000);
  } catch (err) {
    console.error("Gagal menyalin barcode:", err);
  }
}

function show(log) {
  const origin = log.origin === log.destination ? "sistem_baru" : log.origin;
  const normalizedBarcodes = (log.barcodes || []).map(b => {
    const barcodeStr = String(typeof b === "string" ? b : (b.barcode || "")).trim().toUpperCase();
    const detailType = typeof b === "object" ? (b.detailType || "") : "";
    const category = typeof b === "object" ? (b.category || log.category || "") : (log.category || "");
    const barcodeOrigin = typeof b === "object" ? (b.origin || origin || "sistem_baru") : (origin || "sistem_baru");
    return {
      barcode: barcodeStr,
      detailType,
      category,
      origin: barcodeOrigin === log.destination ? "sistem_baru" : barcodeOrigin
    };
  });

  selectedLog.value = {
    ...log,
    origin,
    barcodes: normalizedBarcodes
  };
  detailPage.value = 1;
  copiedAll.value = false;
  previewItem.value = null;
  Object.keys(brokenPhotos).forEach((k) => delete brokenPhotos[k]);

  if (!modalInstance && modalRef.value) {
    modalInstance = Modal.getOrCreateInstance(modalRef.value);
  }
  modalInstance?.show();
}

function hide() {
  modalInstance?.hide();
}

onMounted(() => {
  if (modalRef.value) {
    modalRef.value.addEventListener("hidden.bs.modal", () => {
      // Jaga scroll lock body tetap aktif jika modal riwayat masih terbuka di bawahnya
      const openModals = document.querySelectorAll(".modal.show");
      if (openModals.length > 0) {
        document.body.classList.add("modal-open");
        document.body.style.overflow = "hidden";
        document.body.style.paddingRight = "17px";
      }
    });
  }
});

defineExpose({
  show,
  hide
});
</script>

<style scoped>
.modal-header {
  background: linear-gradient(135deg, #0d6efd 0%, #0a58ca 100%) !important;
  color: #fff;
}
.modal-dialog {
  will-change: transform;
  backface-visibility: hidden;
}
.modal-header .btn-close {
  filter: invert(1);
}
.monospace {
  font-family: var(--bs-font-monospace), monospace;
}
.bulk-thumb {
  width: 36px;
  height: 36px;
  object-fit: cover;
  background-color: #f8fafc;
}
.bulk-thumb-placeholder {
  width: 36px;
  height: 36px;
  font-size: 0.9rem;
}
.bulk-detail-row:hover {
  background-color: rgba(13, 110, 253, 0.04) !important;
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
</style>

<style>
/* Penumpukan modal (stacked modal) agar tidak tertutup backdrop */
#bulkDetailModal {
  z-index: 1090 !important;
}
.modal-backdrop + .modal-backdrop {
  z-index: 1080 !important;
}
.modal-backdrop.show + .modal-backdrop.show {
  opacity: 0.25 !important;
}
</style>
