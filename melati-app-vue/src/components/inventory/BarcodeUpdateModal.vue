<template>
  <div class="modal fade" id="barcodeUpdateModal" ref="modalRef" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered barcode-modal-dialog">
      <div class="modal-content barcode-modal-content border-0 overflow-hidden">
        <form @submit.prevent="submitBarcodeUpdate" @keydown.enter="handleBarcodeFormEnter">
          <div class="modal-header py-3 px-4 bg-primary text-white border-0">
            <div class="d-flex align-items-center gap-2">
              <span class="modal-header-icon-badge" aria-hidden="true"><i class="bi bi-qr-code-scan"></i></span>
              <h6 class="modal-title fw-bold mb-0">
                <span v-if="isQuickScan">Scan Barcode<span v-if="detectedMainCat">: {{ detectedMainCat }}</span></span>
                <span v-else>Update Barcode: {{ mainCat }} - {{ subLabel }}</span>
              </h6>
            </div>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Tutup"></button>
          </div>
          <div class="modal-body p-4 barcode-modal-body">
            <!-- Mode Operasional Toggle: Double-Bezel Segmented Switch -->
            <div class="mb-3">
              <span class="field-section-label">Mode Update Barang</span>
              <div class="bezel-shell bezel-shell-sm mode-switch-grid" role="group" aria-label="Mode Update Barang">
                <button type="button" class="mode-switch-btn" :class="{ 'is-active-primary': !isInputBaruMode }" @click="switchMode(false)">
                  <i class="bi bi-arrow-left-right"></i><span>Pindah Barang</span>
                </button>
                <button type="button" class="mode-switch-btn" :class="{ 'is-active-success': isInputBaruMode }" @click="switchMode(true)">
                  <i class="bi bi-box-seam"></i><span>Input Barcode Baru</span>
                </button>
              </div>
            </div>

            <!-- Input PIN / Kode Akses untuk Tim Input -->
            <div v-if="isInputBaruMode" class="mb-3 bezel-shell">
              <div class="bezel-core p-3">
                <label for="barcode-update-pin" class="field-section-label mb-2">Kode Akses</label>
                <div class="input-group input-group-sm melati-pin-group">
                  <input id="barcode-update-pin" v-model="inputBaruPin" :type="showPin ? 'text' : 'password'" class="form-control melati-control" placeholder="Masukkan kode akses..." autocomplete="off" />
                  <button type="button" class="btn btn-outline-secondary melati-pin-toggle" :aria-label="showPin ? 'Sembunyikan kode akses' : 'Tampilkan kode akses'" @click="showPin = !showPin">
                    <i :class="showPin ? 'bi bi-eye-slash' : 'bi bi-eye'"></i>
                  </button>
                </div>
              </div>
            </div>

            <!-- Banner Peringatan jika ada Barcode Tidak Terdaftar pada Mode Sales -->
            <div v-if="!isInputBaruMode && unregisteredBarcodes.length > 0" class="alert alert-danger py-2 px-3 small border-0 rounded-3 mb-3">
              <div class="fw-bold d-flex align-items-center gap-1 mb-1 text-danger">
                <i class="bi bi-exclamation-triangle-fill fs-6"></i><span>Barcode Tidak Ditemukan!</span>
              </div>
              <div>Barcode berikut belum terdaftar di database: <strong>{{ unregisteredBarcodes.join(", ") }}</strong></div>
              <div class="mt-1 text-dark"><i class="bi bi-info-circle me-1"></i>Pastikan barcode sudah sesuai atau konfirmasi ke devisi input.</div>
            </div>

            <!-- Banner Peringatan jika ada Barcode Sudah Berada di Lokasi Tujuan -->
            <div v-if="alreadyInDestBarcodes.length > 0" class="alert alert-danger py-2 px-3 small border-0 rounded-3 mb-3">
              <div class="fw-bold d-flex align-items-center gap-1 mb-1 text-danger">
                <i class="bi bi-exclamation-octagon-fill fs-6"></i><span>Barcode Sudah Berada di Lokasi Tujuan!</span>
              </div>
              <div>Barcode berikut sudah berada di <strong>{{ getDestinationLabel(destination) }}</strong>: <strong>{{ alreadyInDestBarcodes.join(", ") }}</strong></div>
              <div class="mt-1 text-dark"><i class="bi bi-info-circle me-1"></i>Hapus barcode di atas atau pilih lokasi tujuan lain untuk melanjutkan.</div>
            </div>

            <div class="mb-3">
              <label for="barcode-update-codes" class="field-section-label">Scan Barcode</label>
              <textarea
                id="barcode-update-codes"
                v-model="barcodes"
                name="barcodes"
                class="form-control form-control-sm melati-control"
                rows="3"
                placeholder="Scan barcode satu-persatu atau paste list barcode di sini (pisahkan dengan spasi/enter)..."
                required
              ></textarea>
              <div class="d-flex justify-content-between align-items-center mt-1">
                <div class="form-text text-muted small mb-0">Masukkan satu atau beberapa barcode sekaligus.</div>
                <span v-if="barcodeCount > 0" class="badge bg-primary rounded-pill px-3 py-1">
                  <i class="bi bi-qr-code me-1"></i>{{ barcodeCount }} Barcode
                </span>
              </div>
            </div>

            <!-- Dropdown Klasifikasi Dinamis -->
            <div v-if="currentDetailOptions.length > 0" class="mb-3">
              <div class="d-flex align-items-center justify-content-between mb-2">
                <label for="barcode-update-detail" class="field-section-label mb-0">
                  {{ hasNewBarcode ? 'Klasifikasi Warna / Jenis (Wajib untuk Barcode Baru)' : 'Ubah Klasifikasi Warna / Jenis (Opsional)' }}
                </label>
                <span v-if="detailType" class="selected-dest-chip tone-primary">
                  <i class="bi bi-tag" aria-hidden="true"></i>
                  <span>{{ getDetailLabel(detailType) }}</span>
                </span>
              </div>
              <div class="bezel-shell bezel-shell-sm">
                <div class="bezel-core detail-select-core position-relative" :class="{ 'is-filled': Boolean(detailType) }">
                  <span class="detail-select-icon" aria-hidden="true">
                    <i :class="detailType ? 'bi bi-tag-fill' : 'bi bi-tags'"></i>
                  </span>
                  <select id="barcode-update-detail" v-model="detailType" name="detailType" class="melati-select" :required="hasNewBarcode">
                    <option value="">{{ hasNewBarcode ? '-- Pilih Klasifikasi --' : '-- Tetap (Tidak Ada Perubahan) --' }}</option>
                    <option v-for="opt in currentDetailOptions" :key="`classif-${opt}`" :value="opt">{{ getDetailLabel(opt) }}</option>
                  </select>
                  <i class="bi bi-chevron-down detail-chevron" aria-hidden="true"></i>
                </div>
              </div>
              <div class="form-text text-muted small mt-1">
                <i class="bi bi-info-circle text-info me-1"></i>
                {{ hasNewBarcode ? 'Wajib diisi untuk barcode baru agar terdaftar ke kelompok yang benar.' : 'Pilih jika ingin memindahkan/mengoreksi barcode yang terdaftar salah.' }}
              </div>
            </div>

            <!-- 2-Zone Destination Picker: Double-Bezel Shell + Core -->
            <div class="mb-3">
              <div class="d-flex align-items-center justify-content-between mb-2">
                <span class="field-section-label mb-0">Lokasi Tujuan <span class="text-danger" aria-hidden="true">*</span></span>
                <span v-if="destination" class="selected-dest-chip" :class="destMeta.tone">
                  <i :class="getDestinationIcon(destination, destMeta.label)" aria-hidden="true"></i>
                  <span>{{ destMeta.label }}</span>
                </span>
              </div>

              <div class="bezel-shell">
                <div class="bezel-core p-3">
                  <!-- Zona 1: Lokasi Utama -->
                  <div class="d-flex align-items-center justify-content-between gap-2 mb-2">
                    <span class="eyebrow-tag">Lokasi Utama</span>
                    <span class="zone-meta-pill">Rutin · Langsung Simpan</span>
                  </div>

                  <div class="destination-grid" role="radiogroup" aria-label="Lokasi Utama">
                    <button
                      v-for="loc in destinationGroups.primary"
                      :key="`primary-${loc.key}`"
                      type="button"
                      role="radio"
                      :aria-checked="isDestSelected(loc.key)"
                      class="loc-tile"
                      :class="{ 'is-selected': isDestSelected(loc.key), 'tone-display': loc.canonicalKey === 'barang-display' }"
                      @click="destination = loc.key"
                    >
                      <span class="loc-icon-ring" aria-hidden="true"><i :class="getDestinationIcon(loc.key, loc.label)"></i></span>
                      <span class="loc-tile-text">
                        <span class="loc-tile-title">{{ loc.label }}</span>
                      </span>
                      <span class="loc-check-dot" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                    </button>
                  </div>

                  <!-- Zona 2: Lokasi Lainnya (Terpisah & Konfirmasi Wajib) -->
                  <div v-if="destinationGroups.other.length > 0" class="other-zone-divider">
                    <button
                      type="button"
                      class="other-zone-toggle"
                      :class="destMeta.isOther ? destMeta.tone : ''"
                      :aria-expanded="showOtherLocations"
                      aria-controls="barcode-update-other-zone"
                      @click="showOtherLocations = !showOtherLocations"
                    >
                      <span class="d-flex align-items-center gap-2 flex-wrap">
                        <span class="eyebrow-tag eyebrow-other">Lokasi Lainnya</span>
                        <span class="other-count-pill">{{ destinationGroups.other.length }}</span>
                        <span v-if="!showOtherLocations && destMeta.isOther" class="other-picked-pill">Terpilih: {{ destMeta.label }}</span>
                      </span>
                      <span class="d-flex align-items-center">
                        <i class="bi bi-chevron-down other-chevron" :class="{ 'is-rotated': showOtherLocations }" aria-hidden="true"></i>
                      </span>
                    </button>

                    <div v-if="showOtherLocations" id="barcode-update-other-zone" class="other-zone-panel">
                      <div class="destination-grid" role="radiogroup" aria-label="Lokasi Lainnya">
                        <button
                          v-for="loc in destinationGroups.other"
                          :key="`other-${loc.key}`"
                          type="button"
                          role="radio"
                          :aria-checked="isDestSelected(loc.key)"
                          class="loc-tile loc-tile-other"
                          :class="[loc.caution ? 'tone-caution is-caution' : 'tone-other', { 'is-selected': isDestSelected(loc.key) }]"
                          @click="destination = loc.key"
                        >
                          <span class="loc-icon-ring" aria-hidden="true"><i :class="getDestinationIcon(loc.key, loc.label)"></i></span>
                          <span class="loc-tile-text"><span class="loc-tile-title">{{ loc.label }}</span></span>
                          <span class="loc-check-dot" aria-hidden="true"><i class="bi bi-check-lg"></i></span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div class="mb-2">
              <StaffCombobox v-model="petugas" :staff-options="staffOptions" />
            </div>

            <div v-if="barcodeStatus" class="alert py-2 px-3 mt-3 mb-0 small border-0 rounded-3 d-flex align-items-center gap-2" :class="barcodeStatus.startsWith('Gagal:') ? 'alert-danger' : 'alert-info'">
              <div class="spinner-border spinner-border-sm text-info" role="status" v-if="saving || checkingBarcodes"></div>
              <span>{{ barcodeStatus }}</span>
            </div>
          </div>
          <div class="modal-footer py-3 px-4 border-0 bg-white d-flex justify-content-between align-items-center gap-2">
            <button type="button" class="btn btn-light btn-sm rounded-pill px-3 fw-semibold border" data-bs-dismiss="modal" :disabled="saving">Batal</button>
            <button
              type="submit"
              class="cta-pill-btn"
              :class="destMeta.tone"
              :disabled="saving || checkingBarcodes || alreadyInDestBarcodes.length > 0 || (!isInputBaruMode && unregisteredBarcodes.length > 0)"
            >
              <span>{{ submitButtonLabel }}</span>
              <span class="cta-icon-orb" aria-hidden="true">
                <span v-if="saving" class="spinner-border spinner-border-sm" role="status"></span>
                <i v-else class="bi bi-arrow-right-short fs-5"></i>
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from "vue";
import { Modal } from "bootstrap";
import { useAlert } from "@/composables/useAlert";
import {
  parseBarcodes,
  executeBarcodeMutation,
  checkBarcodesStatus,
  parseBarcodeDetails
} from "@/services/barcode-service";
import { getCardDetailMode, getCanonicalLocationKey, verifyInputBaruPassword, invalidateBarcodeCache } from "@/services/inventory-service";
import { formatLocationLabel } from "@/services/inventory-setting-service";
import { resolveCategoryFromPrefix } from "@/services/mutasi-service";
import { playScanFeedback } from "@/services/audio-service";
import StaffCombobox from "@/components/inventory/StaffCombobox.vue";
import {
  isPrimaryDestinationLocation,
  normalizeDestinationCanonicalKey,
  partitionDestinationLocations,
  resolveDefaultDestinationNote,
} from "@/utils/inventory-ops";

const props = defineProps({
  mainCat: { type: String, default: "" },
  subDoc: { type: String, default: "" },
  subLabel: { type: String, default: "" },
  isQuickScan: { type: Boolean, default: false },
  tableRows: { type: Array, default: () => [] },
  staffOptions: { type: Array, default: () => [] },
  colorTypes: { type: Array, default: () => [] },
  colorLabels: { type: Object, default: () => ({}) },
  halaTypes: { type: Array, default: () => [] },
  halaLabels: { type: Object, default: () => ({}) },
  activeFloor: { type: String, default: "" },
  userRole: { type: String, default: "" },
  cards: { type: Array, default: () => [] },
});

const emit = defineEmits(["success"]);
const { toast, error: showError, swal } = useAlert();

function getCategoryLabel(catId) {
  if (!catId) return "";
  const foundCard = props.cards?.find(
    (c) => String(c.id).toUpperCase() === String(catId).toUpperCase()
  );
  if (foundCard && foundCard.label) return foundCard.label;
  return catId;
}

function getDestinationLabel(destKey) {
  return destKey ? formatLocationLabel(destKey, props.tableRows) : "";
}

const barcodes = ref("");
const modalRef = ref(null);
const destination = ref("");
const petugas = ref("");
const detailType = ref("");
const saving = ref(false);
const barcodeStatus = ref(null);

const detectedMainCat = ref("");
const showOtherLocations = ref(false);

const destinationGroups = computed(() => partitionDestinationLocations(props.tableRows, true));
const allDestinationItems = computed(() => [...destinationGroups.value.primary, ...destinationGroups.value.other]);

const isDestSelected = (key) => Boolean(
  destination.value && key && normalizeDestinationCanonicalKey(destination.value) === normalizeDestinationCanonicalKey(key)
);

const destMeta = computed(() => {
  const key = destination.value;
  if (!key) return { item: null, label: "", isOther: false, isCaution: false, tone: "tone-primary" };
  const canon = normalizeDestinationCanonicalKey(key);
  const item = allDestinationItems.value.find((it) => it.canonicalKey === canon) || null;
  const isOther = !isPrimaryDestinationLocation(key);
  const isCaution = Boolean(item?.caution);
  const tone = isCaution ? "tone-caution" : isOther ? "tone-other" : canon === "barang-display" ? "tone-display" : "tone-primary";
  return { item, label: item?.label || getDestinationLabel(key), isOther, isCaution, tone };
});

const submitButtonLabel = computed(() => {
  if (saving.value) return "Memproses...";
  if (!destination.value) return "Simpan";
  return `${isInputBaruMode.value ? "Simpan ke" : "Pindah ke"} ${destMeta.value.label}`;
});

const autoDestinationNote = computed(() => (
  destination.value ? resolveDefaultDestinationNote(destination.value, destMeta.value.label) : ""
));

const DEST_ICONS = {
  "barang-display": "bi bi-gem",
  brankas: "bi bi-safe",
  posting: "bi bi-hourglass-split",
  "sudah-posting": "bi bi-patch-check",
  dp: "bi bi-receipt",
  manual: "bi bi-journal-text",
  mutasi: "bi bi-arrow-left-right",
  "barang-rusak": "bi bi-tools",
  "batu-lepas": "bi bi-tools",
  "kode-bermasalah": "bi bi-upc",
  "keep-staf": "bi bi-person-check",
  owner: "bi bi-briefcase",
  admin: "bi bi-person-badge",
};
const DEST_ICON_RULES = [
  [/\badmin\b|admin\s*(wa|ig|shopee)/i, "bi bi-person-badge"],
  [/rusak|batu[-_\s]?lepas/i, "bi bi-tools"],
  [/bermasalah/i, "bi bi-upc"],
  [/\bmanual\b/i, "bi bi-journal-text"],
  [/\bmutasi\b/i, "bi bi-arrow-left-right"],
  [/\bowner\b/i, "bi bi-briefcase"],
  [/keep[-_\s]?staf/i, "bi bi-person-check"],
];
const getDestinationIcon = (key, label = "") => {
  const canon = normalizeDestinationCanonicalKey(key);
  if (DEST_ICONS[canon]) return DEST_ICONS[canon];
  const text = `${key || ""} ${label || ""}`;
  return DEST_ICON_RULES.find(([re]) => re.test(text))?.[1] || "bi bi-geo-alt";
};

const barcodeCount = computed(() => {
  return parseBarcodes(barcodes.value).length;
});

const currentDetailOptions = computed(() => {
  const activeCat = props.isQuickScan ? detectedMainCat.value : props.mainCat;
  if (!activeCat) return [];
  const detailMode = getCardDetailMode(activeCat);
  if (detailMode === "color") return props.colorTypes;
  if (detailMode === "hala") return props.halaTypes;
  return [];
});

function getDetailLabel(opt) {
  const activeCat = props.isQuickScan ? detectedMainCat.value : props.mainCat;
  return getTypeLabel(activeCat, opt);
}

function getTypeLabel(mainCat, key) {
  const activeCat = props.isQuickScan ? detectedMainCat.value : mainCat;
  const detailMode = getCardDetailMode(activeCat);
  if (detailMode === "color") return props.colorLabels[key] || key;
  if (detailMode === "hala") return props.halaLabels[key] || key;
  return key;
}

function getFallbackDetailType(mainCat, code) {
  const cleanCode = String(code || "").trim().toUpperCase();
  const resolved = resolveCategoryFromPrefix(cleanCode);
  if (resolved.detailType) return resolved.detailType;

  const detailMode = getCardDetailMode(mainCat);
  if (detailMode === "color") {
    return props.colorTypes[2] || "PUTIH";
  }
  if (detailMode === "hala") {
    return props.halaTypes[0] || "KA";
  }
  return "";
}

const checkingBarcodes = ref(false);
const hasNewBarcode = ref(false);
const checkedBarcodesList = ref([]);

const isInputBaruMode = ref(false);
const inputBaruPin = ref("");
const showPin = ref(false);

function switchMode(isNew) {
  isInputBaruMode.value = isNew;
  if (!isNew) {
    inputBaruPin.value = "";
    showPin.value = false;
  }
}

const unregisteredBarcodes = computed(() => {
  if (!checkedBarcodesList.value || !checkedBarcodesList.value.length) return [];
  return checkedBarcodesList.value.filter(item => !item.exists).map(item => item.barcode);
});

const alreadyInDestBarcodes = computed(() => {
  const canonicalDest = getCanonicalLocationKey(destination.value);
  if (!canonicalDest || !checkedBarcodesList.value?.length) return [];
  return checkedBarcodesList.value
    .filter((item) => item.exists && getCanonicalLocationKey(item.location) === canonicalDest)
    .map((item) => item.barcode);
});

const statusByBarcode = new Map();
const skippedHistoryBarcodes = new Set();
let checkGeneration = 0;
let lastAlreadyInDestToastKey = "";
let isSubmitting = false;

function resetModalState() {
  if (checkTimeout) clearTimeout(checkTimeout);
  checkGeneration++;
  lastAlreadyInDestToastKey = "";
  statusByBarcode.clear();
  skippedHistoryBarcodes.clear();
  barcodes.value = "";
  destination.value = props.isQuickScan ? "" : (props.subDoc || "");
  showOtherLocations.value = Boolean(destination.value && !isPrimaryDestinationLocation(destination.value));
  petugas.value = "";
  detailType.value = "";
  barcodeStatus.value = null;
  hasNewBarcode.value = false;
  checkedBarcodesList.value = [];
  detectedMainCat.value = "";
  isInputBaruMode.value = false;
  inputBaruPin.value = "";
  showPin.value = false;
}

// Reset modal state when triggered with a new location/category or floor change
watch(() => [props.subDoc, props.mainCat, props.isQuickScan, props.activeFloor], resetModalState);

function evaluateCheckedResults(parsed, { showToasts = true } = {}) {
  const results = parsed.map((bc) => statusByBarcode.get(bc)).filter(Boolean);
  checkedBarcodesList.value = results;
  hasNewBarcode.value = results.some((item) => !item.exists);

  let activeCategory = props.mainCat;
  if (props.isQuickScan) {
    const categories = results.map((item) =>
      item.exists && item.category ? item.category : parseBarcodeDetails(item.barcode).mainCat
    );
    const uniqueCategories = [...new Set(categories.filter(Boolean))];
    if (uniqueCategories.length > 1) {
      if (showToasts) {
        toast(`Gagal: Barcode berasal dari kategori berbeda (${uniqueCategories.join(", ")}). Harus dalam kategori yang sama!`, "warning");
      }
      barcodeStatus.value = `Gagal: Campuran kategori (${uniqueCategories.join(", ")}).`;
      detectedMainCat.value = "";
      return;
    }
    detectedMainCat.value = uniqueCategories[0] || "";
    activeCategory = detectedMainCat.value;
  }

  const canonicalDest = getCanonicalLocationKey(destination.value);
  const inDestItems = canonicalDest
    ? results.filter((item) => item.exists && getCanonicalLocationKey(item.location) === canonicalDest)
    : [];
  if (inDestItems.length > 0) {
    const inDestCodes = inDestItems.map((item) => item.barcode);
    const toastKey = `${canonicalDest}:${inDestCodes.join(",")}`;
    if (showToasts && toastKey !== lastAlreadyInDestToastKey) {
      lastAlreadyInDestToastKey = toastKey;
      toast(
        `Barcode ${inDestCodes.join(", ")} sudah berada di lokasi tujuan (${getDestinationLabel(destination.value)})`,
        "warning"
      );
    }
    barcodeStatus.value = `Gagal: Barcode ${inDestCodes.join(", ")} sudah berada di lokasi tujuan (${getDestinationLabel(destination.value)}).`;
    return;
  }
  lastAlreadyInDestToastKey = "";

  if (!props.isQuickScan && activeCategory) {
    const mismatchedItem = results.find((item) => item.exists && item.category && item.category !== activeCategory);
    if (mismatchedItem) {
      if (showToasts) {
        toast(`Barcode ${mismatchedItem.barcode} tidak sesuai dengan jenis (${activeCategory}). Barcode ini terdaftar sebagai ${mismatchedItem.category}!`, "warning");
        barcodes.value = parsed.filter((bc) => bc !== mismatchedItem.barcode).join("\n");
      } else {
        barcodeStatus.value = `Gagal: Barcode ${mismatchedItem.barcode} bukan jenis ${activeCategory}.`;
      }
      return;
    }
  }

  if (hasNewBarcode.value && !detailType.value && parsed.length > 0 && activeCategory) {
    const firstNew = parsed.find((bc) => !statusByBarcode.get(bc)?.exists) || parsed[0];
    const detected = getFallbackDetailType(activeCategory, firstNew);
    if (detected) detailType.value = detected;
  }

  if (!isInputBaruMode.value && unregisteredBarcodes.value.length > 0) {
    barcodeStatus.value = `Gagal: Ada ${unregisteredBarcodes.value.length} barcode belum terdaftar di sistem.`;
  } else {
    barcodeStatus.value = `Valid: Ready to update ${parsed.length} barcode.`;
  }
}

async function ensureBarcodesChecked(parsed, { showToasts = true } = {}) {
  const gen = checkGeneration;
  const skipHistory = isInputBaruMode.value;
  if (!skipHistory) {
    // Re-check any barcodes previously cached with skipHistory before allowing non-InputBaru moves.
    for (const bc of parsed) {
      if (skippedHistoryBarcodes.has(bc)) {
        statusByBarcode.delete(bc);
        skippedHistoryBarcodes.delete(bc);
      }
    }
  }
  const missing = parsed.filter((bc) => !statusByBarcode.has(bc));
  if (missing.length > 0) {
    const res = await checkBarcodesStatus(missing, props.activeFloor, { skipHistory });
    if (gen !== checkGeneration) return;
    if (res && Array.isArray(res.results)) {
      res.results.forEach((item) => {
        statusByBarcode.set(item.barcode, item);
        if (skipHistory && !item.exists) {
          skippedHistoryBarcodes.add(item.barcode);
        } else {
          skippedHistoryBarcodes.delete(item.barcode);
        }
      });
    }
  }
  if (gen !== checkGeneration) return;
  evaluateCheckedResults(parsed, { showToasts });
}

// Watcher barcode scanners (adaptive debounce avoids checking half-typed manual fragments)
let checkTimeout = null;
watch(
  () => barcodes.value,
  (newVal) => {
    if (checkTimeout) clearTimeout(checkTimeout);
    const parsed = parseBarcodes(newVal);
    if (parsed.length === 0) {
      lastAlreadyInDestToastKey = "";
      hasNewBarcode.value = false;
      checkedBarcodesList.value = [];
      barcodeStatus.value = null;
      detectedMainCat.value = "";
      return;
    }

    const unique = [...new Set(parsed)];
    if (
      unique.length === parsed.length &&
      parsed.every((bc) => statusByBarcode.has(bc)) &&
      (isInputBaruMode.value || !parsed.some((bc) => skippedHistoryBarcodes.has(bc)))
    ) {
      evaluateCheckedResults(parsed, { showToasts: true });
      return;
    }

    const hasIncompleteManualToken = parsed.some((bc) => bc.length < 4);
    const delayMs = hasIncompleteManualToken ? 1200 : 750;
    barcodeStatus.value = "Memeriksa status barcode...";
    checkTimeout = setTimeout(async () => {
      const seen = new Set();
      const duplicates = [];
      parsed.forEach((bc) => {
        if (seen.has(bc)) duplicates.push(bc);
        else seen.add(bc);
      });

      if (duplicates.length > 0) {
        toast(`Barcode ${duplicates[0]} sudah discan!`, "warning");
        barcodes.value = [...seen].join("\n") + "\n";
        return;
      }

      checkingBarcodes.value = true;
      try {
        await ensureBarcodesChecked(parsed, { showToasts: true });
      } catch (err) {
        barcodeStatus.value = `Gagal memeriksa database: ${err.message}`;
      } finally {
        checkingBarcodes.value = false;
      }
    }, delayMs);
  }
);

watch([isInputBaruMode, destination, detailType], async () => {
  const parsed = parseBarcodes(barcodes.value);
  if (parsed.length === 0) return;
  if (!isInputBaruMode.value && parsed.some((bc) => skippedHistoryBarcodes.has(bc))) {
    checkingBarcodes.value = true;
    try {
      await ensureBarcodesChecked(parsed, { showToasts: true });
    } catch (err) {
      barcodeStatus.value = `Gagal memeriksa database: ${err.message}`;
    } finally {
      checkingBarcodes.value = false;
    }
    return;
  }
  if (parsed.every((bc) => statusByBarcode.has(bc))) {
    evaluateCheckedResults(parsed, { showToasts: true });
  }
});

function handleBarcodeFormEnter(event) {
  if (document.querySelector(".swal2-container")) return;
  if (event.target.tagName === "TEXTAREA") return;
  if (event.target.tagName === "BUTTON" && event.target.type !== "button") return;
  event.preventDefault();
}

async function submitBarcodeUpdate() {
  if (document.querySelector(".swal2-container")) return;
  if (isSubmitting || saving.value || checkingBarcodes.value) return;
  isSubmitting = true;
  try {
    if (!petugas.value.trim()) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, petugas belum dipilih" });
      return toast("Petugas wajib diisi", "warning");
    }
    if (!destination.value) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, lokasi tujuan belum dipilih" });
      return toast("Lokasi tujuan wajib dipilih", "warning");
    }
    if (!barcodes.value.trim()) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, barcode kosong" });
      return toast("Barcode tidak boleh kosong", "warning");
    }

    const barcodesArray = [...new Set(parseBarcodes(barcodes.value))];
    if (barcodesArray.length === 0) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, tidak ada barcode valid" });
      return toast("Tidak ada barcode yang valid", "warning");
    }

    if (checkTimeout) clearTimeout(checkTimeout);
    if (barcodesArray.some((bc) => !statusByBarcode.has(bc))) {
      checkingBarcodes.value = true;
      barcodeStatus.value = "Memeriksa status barcode...";
      try {
        await ensureBarcodesChecked(barcodesArray, { showToasts: false });
      } catch (err) {
        playScanFeedback({ success: false, errorMessage: "Gagal memeriksa status barcode" });
        showError("Gagal memeriksa database barcode", err.message);
        barcodeStatus.value = `Gagal memeriksa database: ${err.message}`;
        return;
      } finally {
        checkingBarcodes.value = false;
      }
    }

    if (checkedBarcodesList.value.length < barcodesArray.length) {
      playScanFeedback({ success: false, errorMessage: "Status barcode belum terverifikasi" });
      return toast("Status barcode belum terverifikasi. Coba lagi.", "warning");
    }

    if (currentDetailOptions.value.length > 0 && hasNewBarcode.value && !detailType.value) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, klasifikasi belum dipilih" });
      return toast("Klasifikasi warna/jenis wajib dipilih", "warning");
    }

    const activeCategory = props.isQuickScan ? detectedMainCat.value : props.mainCat;
    if (!activeCategory) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, kategori tidak valid" });
      return toast(props.isQuickScan ? "Silakan scan barcode terlebih dahulu dengan kategori/jenis perhiasan yang sama" : "Kategori/jenis perhiasan tidak valid", "warning");
    }

    if (alreadyInDestBarcodes.value.length > 0) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, barcode sudah di lokasi tujuan" });
      return swal(
        `Gagal: Barcode ${alreadyInDestBarcodes.value.join(", ")} sudah berada di lokasi tujuan (${getDestinationLabel(destination.value)})`,
        "warning"
      );
    }

    const mismatchedItem = checkedBarcodesList.value.find(item => item.exists && item.category && item.category !== activeCategory);
    if (mismatchedItem) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, jenis barang tidak sesuai" });
      return swal(`Gagal: Barcode ${mismatchedItem.barcode} tidak sesuai dengan jenis (${activeCategory})`, "warning");
    }

    if (!isInputBaruMode.value && unregisteredBarcodes.value.length > 0) {
      playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, barcode tidak terdaftar di sistem" });
      return swal(`Gagal: Barcode ${unregisteredBarcodes.value.join(", ")} belum terdaftar di sistem. Periksa kembali fisik barcode atau ganti ke mode Tim Input jika ini barang baru dari pengrajin/pabrik.`, "warning");
    }

    if (isInputBaruMode.value) {
      if (!inputBaruPin.value.trim()) {
        playScanFeedback({ success: false, errorMessage: "Pindah barang gagal, kode akses belum diisi" });
        return toast("Kode akses Tim Input wajib diisi untuk mendaftarkan barcode baru", "warning");
      }

      saving.value = true;
      barcodeStatus.value = "Memverifikasi kode akses Tim Input...";
      const isPinValid = await verifyInputBaruPassword(inputBaruPin.value.trim(), props.activeFloor);
      if (!isPinValid) {
        saving.value = false;
        playScanFeedback({ success: false, errorMessage: "Kode akses Tim Input salah" });
        barcodeStatus.value = "Gagal: Kode akses Tim Input salah.";
        return swal("Kode akses Tim Input salah!", "error");
      }
    }

    saving.value = true;
    barcodeStatus.value = `Memproses ${barcodesArray.length} barcode...`;
    try {
      // Chunking logic (max 200 barcodes per transaction)
      const chunks = [];
      const chunkSize = 200;
      for (let i = 0; i < barcodesArray.length; i += chunkSize) {
        chunks.push(barcodesArray.slice(i, i + chunkSize));
      }

      for (let i = 0; i < chunks.length; i++) {
        barcodeStatus.value = `Memproses ${barcodesArray.length} barcode (Bagian ${i + 1}/${chunks.length})...`;
        await executeBarcodeMutation({
          barcodes: chunks[i],
          origin: props.subDoc,
          destination: destination.value,
          pemindah: petugas.value.trim(),
          notes: autoDestinationNote.value,
          floorId: props.activeFloor,
          defaultDetailType: detailType.value,
          category: activeCategory,
          allowCategoryOverride: true,
          allowNewBarcode: isInputBaruMode.value
        });
      }
      toast("Mutasi barcode berhasil diproses.");

      // Mainkan audio & suara sukses menggunakan nama jenis / label tampilan
      const categoryName = getCategoryLabel(activeCategory);
      const destinationName = getDestinationLabel(destination.value);
      playScanFeedback({
        success: true,
        salesName: petugas.value.trim(),
        count: barcodesArray.length,
        category: categoryName,
        destination: destinationName
      });

      invalidateBarcodeCache(props.activeFloor, activeCategory, [props.subDoc, destination.value]);
      checkGeneration++;
      statusByBarcode.clear();
      skippedHistoryBarcodes.clear();
      emit("success");
      // Close modal dynamically
      const el = document.getElementById("barcodeUpdateModal");
      if (el) {
        Modal.getInstance(el)?.hide();
      }
    } catch (e) {
      playScanFeedback({ success: false });
      showError("Gagal memproses mutasi barcode", e.message);
      barcodeStatus.value = `Gagal: ${e.message}`;
      // Refresh cached statuses on backend conflict (e.g. multi-PC race) without costing reads on normal flow
      if (String(e?.code || "").includes("failed-precondition") || /sudah berada di lokasi tujuan/i.test(e?.message || "")) {
        barcodesArray.forEach((bc) => statusByBarcode.delete(bc));
        ensureBarcodesChecked(barcodesArray, { showToasts: false }).catch(() => {});
      }
    } finally {
      saving.value = false;
    }
  } finally {
    isSubmitting = false;
  }
}

const handleModalHidden = resetModalState;

onMounted(() => {
  if (modalRef.value) {
    modalRef.value.addEventListener("hidden.bs.modal", handleModalHidden);
  }
});

onUnmounted(() => {
  if (modalRef.value) {
    modalRef.value.removeEventListener("hidden.bs.modal", handleModalHidden);
  }
});
</script>

<style scoped>
.barcode-modal-dialog {
  max-width: 560px;
}
.barcode-modal-content {
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
  font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
  border-radius: 1.5rem;
  box-shadow: 0 24px 60px -16px rgba(15, 23, 42, 0.22);
}
.modal-header { background: linear-gradient(135deg, #3f37c9, #4361ee) !important; }
.modal-header .btn-close { filter: invert(1); }
.modal-header-icon-badge {
  width: 32px; height: 32px; border-radius: 10px;
  background: rgba(255, 255, 255, 0.16);
  display: inline-flex; align-items: center; justify-content: center;
}
.barcode-modal-body { background: #f8fafc; }
.field-section-label { display: block; font-size: 0.78rem; font-weight: 700; color: #334155; margin-bottom: 6px; }

/* Semantic Tone Tokens */
.tone-primary { --t: #4361ee; --t-ink: #312e81; --t-bg: rgba(67, 97, 238, 0.08); --t-bd: rgba(67, 97, 238, 0.24); --t-grad: linear-gradient(135deg, #3f37c9, #4361ee); --t-sh: rgba(63, 55, 201, 0.38); }
.tone-display { --t: #059669; --t-ink: #065f46; --t-bg: rgba(16, 185, 129, 0.09); --t-bd: rgba(5, 150, 105, 0.24); --t-grad: linear-gradient(135deg, #059669, #047857); --t-sh: rgba(5, 150, 105, 0.35); }
.tone-other   { --t: #334155; --t-ink: #1e293b; --t-bg: rgba(51, 65, 85, 0.08);  --t-bd: rgba(51, 65, 85, 0.26);  --t-grad: linear-gradient(135deg, #334155, #1e293b); --t-sh: rgba(30, 41, 59, 0.35); }
.tone-caution { --t: #dc2626; --t-ink: #991b1b; --t-bg: rgba(220, 38, 38, 0.08); --t-bd: rgba(220, 38, 38, 0.28); --t-grad: linear-gradient(135deg, #dc2626, #b91c1c); --t-sh: rgba(220, 38, 38, 0.42); }

/* Double-Bezel Shells & Cores */
.bezel-shell { background: rgba(15, 23, 42, 0.02); border: 1px solid rgba(15, 23, 42, 0.045); border-radius: 1.25rem; padding: 3px; }
.bezel-shell-sm { border-radius: 0.95rem; padding: 2px; }
.bezel-core { background: #fff; border-radius: calc(1.25rem - 3px); box-shadow: 0 2px 8px -4px rgba(15, 23, 42, 0.06); }
.bezel-shell-sm .bezel-core { border-radius: calc(0.95rem - 2px); }

/* Mode Switch */
.mode-switch-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
.mode-switch-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  border: 0; border-radius: calc(0.95rem - 4px); padding: 8px 12px;
  font-size: 0.82rem; font-weight: 700; color: #64748b; background: transparent; cursor: pointer;
  transition: transform 0.35s var(--ease), background-color 0.35s var(--ease), color 0.35s var(--ease), box-shadow 0.35s var(--ease);
}
.mode-switch-btn:active { transform: scale(0.98); }
.mode-switch-btn.is-active-primary { background: linear-gradient(135deg, #3f37c9, #4361ee); color: #fff; box-shadow: 0 6px 16px -6px rgba(63, 55, 201, 0.45); }
.mode-switch-btn.is-active-success { background: linear-gradient(135deg, #15803d, #0f766e); color: #fff; box-shadow: 0 6px 16px -6px rgba(21, 128, 61, 0.4); }

/* Inputs & Custom Selects */
.melati-control {
  background-color: #fff; border: 1px solid rgba(15, 23, 42, 0.12); border-radius: 0.75rem;
  padding: 0.5rem 0.75rem; font-size: 0.84rem; color: #0f172a;
  box-shadow: 0 1px 2px rgba(15, 23, 42, 0.03);
  transition: border-color 0.3s var(--ease), box-shadow 0.3s var(--ease);
}
.melati-control:focus { border-color: #4361ee; box-shadow: 0 0 0 3px rgba(67, 97, 238, 0.14); outline: none; }
.detail-select-core {
  display: flex; align-items: center; gap: 8px; min-height: 44px; padding: 4px 6px;
  border: 1px solid rgba(15, 23, 42, 0.08);
  transition: border-color 0.28s var(--ease), box-shadow 0.28s var(--ease);
}
.detail-select-core:focus-within { border-color: #4361ee; box-shadow: 0 0 0 3px rgba(67, 97, 238, 0.14); }
.detail-select-core.is-filled { border-color: rgba(67, 97, 238, 0.28); }
.detail-select-icon {
  width: 30px; height: 30px; border-radius: 9px; flex-shrink: 0; font-size: 0.86rem;
  background: rgba(15, 23, 42, 0.05); color: #64748b;
  display: inline-flex; align-items: center; justify-content: center;
  transition: background-color 0.28s var(--ease), color 0.28s var(--ease);
}
.detail-select-core.is-filled .detail-select-icon { background: rgba(67, 97, 238, 0.1); color: #3f37c9; }
.melati-select {
  appearance: none; -webkit-appearance: none; border: 0 !important; outline: none !important;
  background: transparent !important; background-image: none !important; box-shadow: none !important;
  flex: 1; min-width: 0; padding: 6px 28px 6px 2px; font-size: 0.84rem; font-weight: 600; color: #0f172a; cursor: pointer;
}
.detail-chevron {
  position: absolute; right: 12px; font-size: 0.78rem; color: #64748b; pointer-events: none;
  transition: transform 0.28s var(--ease), color 0.28s var(--ease);
}
.detail-select-core:focus-within .detail-chevron { color: #3f37c9; }
.detail-select-core:not(.is-filled) .melati-select { color: #64748b; font-weight: 500; }
@supports (appearance: base-select) {
  .melati-select, .melati-select::picker(select) { appearance: base-select; }
  .melati-select::picker-icon { display: none; }
  .melati-select:open + .detail-chevron { transform: rotate(180deg); color: #3f37c9; }
  .melati-select::picker(select) {
    background: #fff; border: 1px solid rgba(15, 23, 42, 0.08); border-radius: 1rem; padding: 6px; margin-top: 6px;
    box-shadow: 0 18px 42px -12px rgba(15, 23, 42, 0.2); font-family: inherit;
  }
  .melati-select option {
    padding: 8px 10px; border-radius: 0.6rem; font-size: 0.84rem; font-weight: 500; color: #1e293b; cursor: pointer;
  }
  .melati-select option:hover { background: rgba(67, 97, 238, 0.08); color: #3f37c9; }
  .melati-select option:checked { background: rgba(67, 97, 238, 0.12); color: #3f37c9; font-weight: 700; }
  .melati-select option::checkmark { color: #3f37c9; font-size: 0.78rem; }
}
.melati-pin-group .melati-control { border-top-right-radius: 0; border-bottom-right-radius: 0; }
.melati-pin-toggle { border-color: rgba(15, 23, 42, 0.12); border-radius: 0 0.75rem 0.75rem 0; }

/* Destination 2-Zone Picker */
.eyebrow-tag {
  display: inline-flex; align-items: center; border-radius: 999px; padding: 3px 10px;
  font-size: 0.68rem; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase;
  background: rgba(67, 97, 238, 0.1); color: #3f37c9;
}
.eyebrow-other { background: rgba(100, 116, 139, 0.12); color: #334155; }
.zone-meta-pill { font-size: 0.7rem; font-weight: 600; color: #64748b; }
.selected-dest-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px;
  border-radius: 999px; font-size: 0.72rem; font-weight: 700;
  background: var(--t-bg); color: var(--t-ink);
}
.destination-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }

.loc-tile {
  display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 10px;
  border: 1px solid rgba(15, 23, 42, 0.08); border-radius: 0.85rem;
  background: #f8fafc; color: #1e293b; text-align: left; cursor: pointer;
  transition: transform 0.35s var(--ease), background-color 0.35s var(--ease), border-color 0.35s var(--ease), box-shadow 0.35s var(--ease);
}
.loc-tile:hover { transform: translateY(-1px); background: #fff; border-color: rgba(67, 97, 238, 0.3); box-shadow: 0 6px 16px -8px rgba(15, 23, 42, 0.14); }
.loc-tile:active { transform: scale(0.98); }
.loc-tile:focus-visible, .other-zone-toggle:focus-visible, .cta-pill-btn:focus-visible { outline: 2px solid #4361ee; outline-offset: 2px; }
.loc-tile-other { min-height: 44px; padding: 7px 10px; }
.loc-tile-other.is-caution { background: #fffafb; border-color: rgba(220, 38, 38, 0.16); }

.loc-icon-ring {
  width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0; font-size: 0.92rem;
  background: rgba(15, 23, 42, 0.05); color: #475569;
  display: inline-flex; align-items: center; justify-content: center;
  transition: background-color 0.35s var(--ease), color 0.35s var(--ease);
}
.loc-tile-other.is-caution .loc-icon-ring { background: rgba(220, 38, 38, 0.1); color: #dc2626; }
.loc-tile-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.loc-tile-title { font-size: 0.82rem; font-weight: 700; line-height: 1.2; }
.loc-tile-sub { font-size: 0.68rem; font-weight: 600; color: #059669; margin-top: 1px; }
.loc-check-dot {
  width: 20px; height: 20px; border-radius: 999px; flex-shrink: 0; font-size: 0.68rem;
  border: 1.5px solid rgba(15, 23, 42, 0.14); color: transparent;
  display: inline-flex; align-items: center; justify-content: center;
  transition: transform 0.35s var(--ease), background-color 0.35s var(--ease), border-color 0.35s var(--ease), color 0.35s var(--ease);
}

.loc-tile.is-selected {
  background: var(--t-bg, rgba(67, 97, 238, 0.06));
  border-color: var(--t, #4361ee);
  box-shadow: 0 8px 20px -10px var(--t-sh, rgba(67, 97, 238, 0.35));
}
.loc-tile.is-selected .loc-icon-ring,
.loc-tile.is-selected .loc-check-dot { background: var(--t, #4361ee); border-color: var(--t, #4361ee); color: #fff; }
.loc-tile.is-selected .loc-check-dot { transform: scale(1.05); }

/* Zona 2: Lokasi Lainnya */
.other-zone-divider { margin-top: 12px; padding-top: 12px; border-top: 1px solid rgba(15, 23, 42, 0.07); }
.other-zone-toggle {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 8px 10px; border-radius: 0.85rem; border: 1px dashed rgba(15, 23, 42, 0.14);
  background: #f8fafc; cursor: pointer;
  transition: background-color 0.35s var(--ease), border-color 0.35s var(--ease), transform 0.35s var(--ease);
}
.other-zone-toggle:hover { background: #f1f5f9; border-color: rgba(15, 23, 42, 0.24); }
.other-zone-toggle:active { transform: scale(0.99); }
.other-zone-toggle.tone-other, .other-zone-toggle.tone-caution { border-style: solid; border-color: var(--t-bd); background: var(--t-bg); }
.other-count-pill { font-size: 0.68rem; font-weight: 700; color: #475569; background: rgba(15, 23, 42, 0.07); border-radius: 999px; padding: 1px 7px; }
.other-picked-pill { font-size: 0.72rem; font-weight: 700; color: #0f172a; }
.other-chevron { font-size: 0.8rem; color: #64748b; transition: transform 0.35s var(--ease); }
.other-chevron.is-rotated { transform: rotate(180deg); }
.other-zone-panel { margin-top: 10px; animation: zoneReveal 0.32s var(--ease); }
@keyframes zoneReveal { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }

/* Button-in-Button CTA */
.cta-pill-btn {
  display: inline-flex; align-items: center; gap: 10px; border: 0; border-radius: 999px;
  padding: 6px 6px 6px 18px; font-size: 0.84rem; font-weight: 700; color: #fff; cursor: pointer;
  background: var(--t-grad, linear-gradient(135deg, #3f37c9, #4361ee));
  box-shadow: 0 10px 24px -8px var(--t-sh, rgba(63, 55, 201, 0.42));
  transition: transform 0.45s var(--ease), box-shadow 0.45s var(--ease), opacity 0.3s var(--ease);
}
.cta-pill-btn:disabled { opacity: 0.55; cursor: not-allowed; }
.cta-pill-btn:not(:disabled):active { transform: scale(0.98); }
.cta-icon-orb {
  width: 28px; height: 28px; border-radius: 999px; background: rgba(255, 255, 255, 0.18);
  display: inline-flex; align-items: center; justify-content: center;
  transition: transform 0.45s var(--ease);
}
.cta-pill-btn:not(:disabled):hover .cta-icon-orb { transform: translate(2px, -1px) scale(1.06); }

@media (max-width: 480px) {
  .destination-grid { grid-template-columns: 1fr; }
}
.monospace { font-family: var(--bs-font-monospace), monospace; }
</style>
