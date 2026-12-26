<template>
  <div class="modal fade" id="summaryDetailModal" tabindex="-1" aria-labelledby="summaryDetailModalTitle" aria-hidden="true">
    <div class="modal-dialog modal-md modal-dialog-centered">
      <div class="modal-content detail-modal-content border-0 overflow-hidden">
        <div class="modal-header py-3 px-4 border-0 d-flex align-items-center justify-content-between gap-2">
          <div class="d-flex align-items-center gap-2 min-w-0">
            <span class="detail-header-icon" aria-hidden="true">
              <i :class="detailMode === 'hala' ? 'bi bi-gem' : 'bi bi-palette'"></i>
            </span>
            <div class="min-w-0">
              <h6 id="summaryDetailModalTitle" class="modal-title fw-bold text-dark mb-0 text-truncate">
                Rincian {{ cardLabel || cardId }}
              </h6>
              <small class="text-muted d-block" style="font-size: 0.74rem;">
                Perbandingan fisik sistem vs komputer per {{ columnHeading.toLowerCase() }}
              </small>
            </div>
          </div>
          <div class="d-flex align-items-center gap-2 flex-shrink-0">
            <span class="diff-pill" :class="diffClass(breakdown.totalDiff)">
              {{ formatDiff(breakdown.totalDiff) }}
            </span>
            <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Tutup"></button>
          </div>
        </div>

        <div class="modal-body px-4 pt-2 pb-3">
          <div
            tabindex="0"
            role="region"
            :aria-label="`Tabel rincian stok ${cardLabel || cardId}`"
            class="table-responsive detail-table-wrap"
          >
            <table class="table detail-table align-middle mb-0">
              <thead>
                <tr>
                  <th scope="col" class="ps-3">{{ columnHeading }}</th>
                  <th scope="col" class="text-center">Fisik</th>
                  <th scope="col" class="text-center">Komputer</th>
                  <th scope="col" class="text-center pe-3">Selisih</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in breakdown.rows" :key="row.key" :class="{ 'row-other': row.isOther }">
                  <th scope="row" class="ps-3 fw-semibold text-dark">{{ row.label }}</th>
                  <td class="text-center tabular-num fw-semibold">{{ row.fisik.toLocaleString("id-ID") }}</td>
                  <td class="text-center tabular-num text-secondary">{{ row.komputer.toLocaleString("id-ID") }}</td>
                  <td class="text-center pe-3">
                    <span class="diff-pill" :class="diffClass(row.diff)">
                      {{ formatDiff(row.diff) }}
                    </span>
                  </td>
                </tr>
                <tr v-if="!breakdown.rows.length">
                  <td colspan="4" class="text-center text-muted py-3 small">
                    Belum ada daftar klasifikasi yang dikonfigurasi.
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr class="detail-tfoot-row fw-bold">
                  <th scope="row" class="ps-3">Total</th>
                  <td class="text-center tabular-num">{{ breakdown.totalFisik.toLocaleString("id-ID") }}</td>
                  <td class="text-center tabular-num">{{ breakdown.totalKomputer.toLocaleString("id-ID") }}</td>
                  <td class="text-center pe-3">
                    <span class="diff-pill" :class="diffClass(breakdown.totalDiff)">
                      {{ formatDiff(breakdown.totalDiff) }}
                    </span>
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        <div class="modal-footer py-2 px-4 bg-light-subtle border-0">
          <button type="button" class="btn btn-secondary btn-sm rounded-pill px-3" data-bs-dismiss="modal">
            Tutup
          </button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from "vue";

const props = defineProps({
  cardId: { type: String, default: "" },
  cardLabel: { type: String, default: "" },
  detailMode: { type: String, default: "default" },
  breakdown: {
    type: Object,
    default: () => ({ rows: [], totalFisik: 0, totalKomputer: 0, totalDiff: 0 }),
  },
});

const columnHeading = computed(() => (props.detailMode === "hala" ? "Jenis Perhiasan" : "Warna"));

function diffClass(diff) {
  if (diff === 0) return "diff-klop";
  if (diff < 0) return "diff-kurang";
  return "diff-lebih";
}

function formatDiff(diff) {
  if (diff === 0) return "KLOP";
  if (diff < 0) return `${diff}`;
  return `+${diff}`;
}
</script>

<style scoped>
.detail-modal-content {
  border-radius: 1rem;
  box-shadow: 0 20px 45px -15px rgba(15, 23, 42, 0.2);
}

.modal-header {
  background: #f8fafc;
  border-bottom: 1px solid rgba(15, 23, 42, 0.06) !important;
}

.detail-header-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(67, 97, 238, 0.1);
  color: #3f37c9;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}

.detail-table-wrap {
  border: 1px solid rgba(15, 23, 42, 0.07);
  border-radius: 0.75rem;
  max-height: min(420px, 65vh);
  overflow: auto;
}

.detail-table thead th {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: #64748b;
  background: #f8fafc;
  position: sticky;
  top: 0;
  z-index: 1;
  border-bottom: 1px solid rgba(15, 23, 42, 0.07);
}

.detail-table tbody th,
.detail-table tbody td {
  border-bottom: 1px solid rgba(15, 23, 42, 0.05);
  font-size: 0.86rem;
}

.detail-table tbody tr.row-other th {
  color: #64748b !important;
  font-style: italic;
}

.detail-tfoot-row th,
.detail-tfoot-row td {
  background: #f8fafc;
  border-top: 1px solid rgba(15, 23, 42, 0.08);
  border-bottom: 0;
  font-size: 0.86rem;
}

.tabular-num {
  font-variant-numeric: tabular-nums;
}

.diff-pill {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 52px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 800;
  font-variant-numeric: tabular-nums;
}

.diff-klop {
  background: rgba(16, 185, 129, 0.12);
  color: #047857;
}

.diff-kurang {
  background: rgba(220, 38, 38, 0.1);
  color: #dc2626;
}

.diff-lebih {
  background: rgba(37, 99, 235, 0.1);
  color: #2563eb;
}
</style>
