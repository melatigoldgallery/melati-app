<template>
  <div class="modal fade" id="historyModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-xl modal-dialog-centered">
      <div class="modal-content border-0 shadow-lg rounded-3 overflow-hidden">
        <div class="modal-header py-3 bg-info text-white border-0">
          <h6 class="modal-title fw-bold">
            <i class="bi bi-clock-history me-2"></i>
            Riwayat - {{ mainCat }} / {{ subLabel }}
          </h6>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body p-4 bg-light-subtle" style="min-height: 460px;">
          <div v-if="filteredHistoryList.length === 0" class="text-center text-muted py-5">
            <i class="bi bi-journal-x fs-2 d-block mb-2 opacity-50"></i>
            <span>Belum ada riwayat update untuk lokasi ini.</span>
          </div>
          <div v-else>
            <div class="table-responsive border rounded-3 bg-white shadow-sm custom-scrollbar" style="max-height: 450px; overflow-y: auto;">
              <table class="table table-striped table-hover align-middle mb-0">
                <thead class="table-light border-bottom">
                  <tr>
                    <th class="ps-3 text-secondary small fw-semibold" style="width: 50px;">No</th>
                    <th class="text-secondary small fw-semibold" style="width: 160px;">Tanggal</th>
                    <th class="text-secondary small fw-semibold" style="width: 140px;">Staff</th>
                    <th class="text-secondary small fw-semibold text-center" style="width: 110px;">Pcs</th>
                    <th class="pe-3 text-secondary small fw-semibold">Catatan / Detail Mutasi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="(h, i) in filteredHistoryList.slice(0, 25)" :key="i">
                    <td class="ps-3 text-muted small fw-medium">{{ i + 1 }}</td>
                    <td class="text-muted small">
                      <span class="d-inline-flex align-items-center gap-1.5">
                        <i class="bi bi-calendar3 opacity-75"></i>
                        {{ formatDate(h.date) }}
                      </span>
                    </td>
                    <td class="fw-semibold text-dark">
                      {{ h.petugas || "-" }}
                      <small v-if="h.sales && h.petugas && h.sales !== h.petugas" class="text-muted d-block" style="font-size: 0.9rem;">
                        <i class="bi bi-person me-1"></i>{{ h.sales }}
                      </small>
                    </td>
                    <td class="text-center">
                      <span class="badge bg-secondary-subtle text-dark border px-2.5 py-1 rounded fw-bold fs-7 shadow-xs">
                        {{ getHistoryPcs(h) }} pcs
                      </span>
                      <small v-if="h.oldQuantity !== undefined && h.newQuantity !== undefined" class="text-muted d-block font-monospace mt-0.5" style="font-size: 0.72rem;" title="Stok Sebelum → Sesudah">
                        {{ h.oldQuantity }} → {{ h.newQuantity }}
                      </small>
                    </td>
                    <td class="pe-3">
                      <div class="fw-bold text-dark-emphasis mb-1 d-flex align-items-center flex-wrap gap-1" style="font-size: 0.9rem;">
                        <span v-if="h.action === 'Kurangi'" class="badge bg-danger-subtle text-danger border" style="font-size: 0.72rem;">
                          <i class="bi bi-dash-circle me-1"></i>Kurangi
                        </span>
                        <span v-else-if="h.action === 'Tambah'" class="badge bg-success-subtle text-success border" style="font-size: 0.72rem;">
                          <i class="bi bi-plus-circle me-1"></i>Tambah
                        </span>
                        <span>{{ formatHistoryNote(h) }}</span>
                        <span v-if="getHistoryFlow(h)" class="badge bg-secondary-subtle text-secondary-emphasis border ms-1" style="font-size: 0.72rem;">
                          <i class="bi bi-arrow-left-right me-1"></i>
                          {{ getHistoryFlow(h) }}
                        </span>
                      </div>
                      <div v-if="getHistoryItemNotes(h)" class="small text-secondary mb-1">
                        <i class="bi bi-chat-left-text me-1"></i><span class="text-dark-emphasis">{{ getHistoryItemNotes(h) }}</span>
                      </div>
                      <div v-if="h.barcodes && h.barcodes.length" class="d-flex flex-wrap gap-1.5 align-items-center mt-1">
                        <span 
                          v-if="getHistoryRecordClassification(mainCat, h)"
                          :class="getHistoryRecordBadgeClass(mainCat, h)"
                          :style="getHistoryRecordBadgeStyle(mainCat, h)"
                        >
                          {{ getHistoryRecordClassification(mainCat, h) }}
                        </span>
                        <span 
                          v-for="bc in h.barcodes.slice(0, 5)" 
                          :key="getBarcodeKey(bc)" 
                          class="badge bg-light text-dark border monospace fw-bold" 
                          style="font-size: 0.9rem;"
                          :title="getBarcodeTooltip(bc)"
                        >
                          {{ getBarcodeKey(bc) }}
                        </span>
                        <span 
                          v-if="(h.totalBarcodesCount || h.barcodes.length) > 5" 
                          class="badge bg-secondary-subtle text-secondary border fw-semibold"
                          style="font-size: 0.7rem; cursor: pointer;"
                          @click="handleShowBulkDetail(h)"
                          title="Lihat Detail Perpindahan Gabungan"
                        >
                          +{{ (h.totalBarcodesCount || h.barcodes.length) - 5 }} lagi
                        </span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <div class="d-flex justify-content-between align-items-center mt-3 text-muted small">
              <span>Menampilkan maksimal 25 riwayat terbaru.</span>
              <span v-if="isFetchingLogs" class="d-inline-flex align-items-center gap-1.5 text-primary fw-semibold">
                <span class="spinner-border spinner-border-sm" role="status" style="width: 0.85rem; height: 0.85rem;"></span>
                Menyelaraskan log barcode...
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
    <BulkDetailModal ref="bulkDetailModalRef" />
  </div>
</template>

<script setup>
import { ref, watch, computed } from "vue";
import { collection, query, where, getDocs, limit, orderBy } from "firebase/firestore";
import { db } from "@/config/firebase";
import { getCardDetailMode } from "@/services/inventory-service";
import BulkDetailModal from "@/components/inventory/barcode-tracking/BulkDetailModal.vue";

const bulkDetailModalRef = ref(null);

const props = defineProps({
  mainCat: { type: String, default: "" },
  subLabel: { type: String, default: "" },
  historyList: { type: Array, default: () => [] },
  colorLabels: { type: Object, default: () => ({}) },
  halaLabels: { type: Object, default: () => ({}) },
  activeFloor: { type: String, default: "" },
});

const mutationLogsCache = ref([]);
const isFetchingLogs = ref(false);

const filteredHistoryList = computed(() => {
  return (props.historyList || []).filter(h => {
    const petugas = String(h.petugas || "").toLowerCase();
    const keterangan = String(h.keterangan || "").toLowerCase();
    const isSync = petugas.includes("sync") || petugas.includes("desktop") || keterangan.includes("sync") || keterangan.includes("kasir desktop");
    return !isSync;
  });
});

function getSubDocLabel(key) {
  const map = {
    'brankas': 'Stok Brankas',
    'posting': 'Belum Posting',
    'barang-display': 'Display',
    'barang-rusak': 'Rusak',
    'batu-lepas': 'Batu Lepas',
    'manual': 'Manual',
    'admin': 'Admin',
    'DP': 'DP',
    'lainnya': 'Lainnya',
    'mutasi': 'Mutasi',
    'laku': 'Terjual',
    'sistem_baru': 'Awal Input'
  };
  return map[key] || key;
}

function getBarcodeKey(bc) {
  return typeof bc === "object" ? bc.barcode : bc;
}

function getTypeLabel(mainCat, key) {
  const detailMode = getCardDetailMode(mainCat);
  if (detailMode === "color") return props.colorLabels[key] || key;
  if (detailMode === "hala") return props.halaLabels[key] || key;
  return key;
}

function getFallbackDetailType(mainCat, code) {
  const cleanCode = String(code || "").trim().toUpperCase();
  const detailMode = getCardDetailMode(mainCat);
  
  if (detailMode === "color") {
    const types = ["HIJAU", "BIRU", "PUTIH", "PINK", "KUNING"]; // base fallback
    if (cleanCode.includes("-")) {
      const parts = cleanCode.split("-");
      if (parts.length >= 3) {
        const parsedType = parts[parts.length - 2];
        if (types.includes(parsedType)) return parsedType;
      }
    }
    for (const key of types) {
      if (cleanCode.includes(key)) return key;
    }
    return "PUTIH";
  }
  
  if (detailMode === "hala") {
    const types = ["KA", "LA", "AN", "CA", "SA", "GA"]; // base fallback
    if (cleanCode.includes("-")) {
      const parts = cleanCode.split("-");
      if (parts.length >= 3) {
        const parsedType = parts[parts.length - 2];
        if (types.includes(parsedType)) return parsedType;
      }
    }
    for (const key of types) {
      const parts = [`-${key}-`, key];
      if (parts.some(p => cleanCode.includes(p))) return key;
    }
    return "KA";
  }
  return "";
}

function getHistoryRecordClassification(mainCat, record) {
  if (!record?.barcodes || !record.barcodes.length) return "";
  const firstBc = record.barcodes[0];
  let detailType = "";
  if (typeof firstBc === "object") {
    detailType = firstBc.detailType;
  } else {
    detailType = getFallbackDetailType(mainCat, firstBc);
  }
  if (!detailType) return "";
  const label = getTypeLabel(mainCat, detailType);
  const detailMode = getCardDetailMode(mainCat);
  const prefix = detailMode === "hala" ? "Jenis" : "Barcode";
  return `${prefix}: ${label}`;
}

function getHistoryRecordDetailType(mainCat, record) {
  if (!record?.barcodes || !record.barcodes.length) return "";
  const firstBc = record.barcodes[0];
  let detailType = "";
  if (typeof firstBc === "object") {
    detailType = firstBc.detailType;
  } else {
    detailType = getFallbackDetailType(mainCat, firstBc);
  }
  return detailType ? String(detailType).trim().toUpperCase() : "";
}

function getHistoryRecordBadgeClass(mainCat, record) {
  const detailMode = getCardDetailMode(mainCat);
  const detailType = getHistoryRecordDetailType(mainCat, record);
  const baseClass = "badge fw-bold border";

  if (detailMode === "color") {
    switch (detailType) {
      case "PUTIH":
        return `${baseClass} bg-light text-dark`;
      case "BIRU":
        return `${baseClass} bg-primary text-white border-primary`;
      case "KUNING":
        return `${baseClass} bg-warning text-dark border-warning`;
      case "HIJAU":
        return `${baseClass} bg-success text-white border-success`;
      case "PINK":
        return baseClass;
      default:
        return `${baseClass} bg-light text-dark`;
    }
  }
  return `${baseClass} bg-light text-dark`;
}

function getHistoryRecordBadgeStyle(mainCat, record) {
  const detailMode = getCardDetailMode(mainCat);
  const detailType = getHistoryRecordDetailType(mainCat, record);

  if (detailMode === "color") {
    if (detailType === "PINK") {
      return "font-size: 0.7rem; background-color: #fce4ec !important; border-color: #f8bbd0 !important; color: #c2185b !important;";
    }
    if (detailType === "PUTIH") {
      return "font-size: 0.7rem; border-color: #dee2e6 !important;";
    }
    if (["BIRU", "KUNING", "HIJAU"].includes(detailType)) {
      return "font-size: 0.7rem;";
    }
  }
  return "font-size: 0.7rem; border-color: rgba(13, 202, 240, 0.4) !important;";
}

function formatHistoryQty(record) {
  if (record.oldQuantity !== undefined && record.newQuantity !== undefined) {
    return `${parseInt(record.oldQuantity, 10) || 0} → ${parseInt(record.newQuantity, 10) || 0}`;
  }
  return `${parseInt(record.quantity, 10) || 0}`;
}

function getHistoryPcs(record) {
  if (Array.isArray(record.items) && record.items.length) {
    const total = record.items.reduce((sum, it) => sum + Math.abs(Number(it.quantity) || 0), 0);
    if (total > 0) return total;
  }
  if (record.quantity !== undefined && record.quantity !== null && Number(record.quantity) !== 0) {
    return Math.abs(Number(record.quantity));
  }
  if (record.oldQuantity !== undefined && record.newQuantity !== undefined) {
    const diff = Math.abs((Number(record.newQuantity) || 0) - (Number(record.oldQuantity) || 0));
    if (diff > 0) return diff;
  }
  if (record.totalBarcodesCount) return Number(record.totalBarcodesCount);
  if (Array.isArray(record.barcodes) && record.barcodes.length) return record.barcodes.length;
  if (record.diff !== undefined && record.diff !== null) return Math.abs(Number(record.diff));
  return 1;
}

function formatHistoryNote(record) {
  let base = (record.keterangan || "-").toUpperCase();
  base = base.replace(/PEMBATALAN MUTASI BARCODE/g, "BATAL PEMINDAHAN BARCODE");
  if (!record.items || !Array.isArray(record.items) || !record.items.length) return base;
  const summaryText = record.items
    .filter((it) => (parseInt(it.quantity, 10) || 0) !== 0)
    .map((it) => `${it.jewelryName || it.jewelryType}: ${parseInt(it.oldQuantity, 10) || 0} → ${parseInt(it.newQuantity, 10) || 0}`)
    .join(", ");
  if (!summaryText) return base;
  return `${summaryText} | ${base}`;
}

function getBarcodeTooltip(bc) {
  if (typeof bc === "object" && bc !== null) {
    const parts = [
      bc.nama ? `Barang: ${bc.nama}` : "",
      bc.keterangan ? `Catatan: ${bc.keterangan}` : "",
      bc.sales ? `Sales: ${bc.sales}` : "",
    ].filter(Boolean);
    return parts.length ? parts.join(" | ") : bc.barcode || "";
  }
  return String(bc || "");
}

function getHistoryItemNotes(record) {
  if (record?.itemNotes) return record.itemNotes;
  if (Array.isArray(record?.barcodes)) {
    const notes = record.barcodes
      .map((b) => (typeof b === "object" ? b.keterangan : ""))
      .filter((k) => k && k !== record.keterangan);
    if (notes.length) return Array.from(new Set(notes)).join("; ");
  }
  return "";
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

function findMatchedMutationLog(h) {
  if (!h.barcodes || !h.barcodes.length) return null;
  const hTime = new Date(h.date).getTime();
  const hBarcodesSet = new Set(h.barcodes.map(getBarcodeKey));
  
  let bestMatch = null;
  let minDiff = Infinity;
  
  for (const log of mutationLogsCache.value) {
    const logBarcodes = log.barcodeIds || (log.barcodes ? log.barcodes.map(b => b.barcode) : []);
    const hasOverlap = logBarcodes.some(bc => hBarcodesSet.has(bc));
    
    if (hasOverlap) {
      const logTime = log.timestamp?.toDate ? log.timestamp.toDate().getTime() : new Date(log.timestamp || 0).getTime();
      const diff = Math.abs(hTime - logTime);
      
      // Matching within 30 seconds
      if (diff < 30000 && diff < minDiff) {
        minDiff = diff;
        bestMatch = log;
      }
    }
  }
  return bestMatch;
}

function getHistoryFlow(h) {
  if (h.origin && h.destination) {
    const origin = h.origin === h.destination ? "sistem_baru" : h.origin;
    return `${getSubDocLabel(origin)} → ${getSubDocLabel(h.destination)}`;
  }
  const matched = findMatchedMutationLog(h);
  if (matched) {
    const origin = matched.origin === matched.destination ? "sistem_baru" : matched.origin;
    return `${getSubDocLabel(origin)} → ${getSubDocLabel(matched.destination)}`;
  }
  return "";
}

async function handleShowBulkDetail(h) {
  if (!h.barcodes || !h.barcodes.length) return;
  let matched = findMatchedMutationLog(h);
  if (!matched) {
    isFetchingLogs.value = true;
    try {
      const firstBc = getBarcodeKey(h.barcodes[0]);
      let snap = await getDocs(query(
        collection(db, "floors", props.activeFloor, "barcodeMutationLogs"),
        where("barcodeIds", "array-contains", firstBc),
        limit(1)
      ));
      if (snap.empty) {
        snap = await getDocs(query(
          collection(db, "floors", props.activeFloor, "desktopSyncLogs"),
          where("barcodeIds", "array-contains", firstBc),
          limit(1)
        ));
      }
      if (!snap.empty) {
        matched = { id: snap.docs[0].id, ...snap.docs[0].data() };
      }
    } catch (e) {
      console.warn("Gagal mengambil detail mutasi:", e);
    } finally {
      isFetchingLogs.value = false;
    }
  }

  if (matched) {
    bulkDetailModalRef.value?.show(matched);
  } else {
    const mockLog = {
      timestamp: h.date,
      pemindah: h.petugas || "Staff",
      origin: h.origin || props.subLabel,
      destination: h.destination || props.subLabel,
      notes: h.keterangan || "",
      barcodes: h.barcodes
    };
    bulkDetailModalRef.value?.show(mockLog);
  }
}

// Watcher to fetch mutation logs from Firestore on history list load
watch(
  () => [filteredHistoryList.value, props.activeFloor],
  async () => {
    const list = filteredHistoryList.value;
    if (!list || !list.length || !props.activeFloor) return;

    const needFetch = list.some(h => h.barcodes?.length > 0 && (!h.origin || !h.destination));
    if (needFetch && mutationLogsCache.value.length === 0 && !isFetchingLogs.value) {
      isFetchingLogs.value = true;
      try {
        const q = query(
          collection(db, "floors", props.activeFloor, "barcodeMutationLogs"),
          where("category", "==", props.mainCat),
          orderBy("timestamp", "desc"),
          limit(20)
        );
        const snaps = await getDocs(q);
        const fetched = [];
        snaps.forEach((doc) => {
          const data = doc.data();
          const pemindah = String(data.pemindah || "").toLowerCase();
          const notes = String(data.notes || "").toLowerCase();
          const isSync = pemindah.includes("sync") || pemindah.includes("desktop") || notes.includes("sync") || notes.includes("kasir desktop");
          if (!isSync) {
            fetched.push({ id: doc.id, ...data });
          }
        });
        mutationLogsCache.value = fetched;
      } catch (e) {
        console.warn("Gagal memuat log mutasi untuk riwayat:", e);
      } finally {
        isFetchingLogs.value = false;
      }
    }
  },
  { deep: true, immediate: true }
);
</script>

<style scoped>
.modal-header {
  background: linear-gradient(135deg, #0dcaf0 0%, #0aa2c0 100%) !important;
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
