<template>
  <div class="unscanned-sales-widget card overflow-hidden h-100 d-flex flex-column">
    <!-- Header -->
    <div class="card-header bg-white border-0 pt-3 pb-2 px-3 d-flex align-items-center justify-content-between flex-wrap gap-2">
      <div class="d-flex align-items-center gap-2.5">
        <div class="widget-icon-pill" aria-hidden="true">
          <i class="bi bi-person-exclamation fs-5"></i>
        </div>
        <div>
          <h6 class="mb-0 fw-bold text-dark" style="font-size: 0.94rem;">Data Staff Tidak Scan Barcode</h6>
          <small class="text-secondary" style="font-size: 0.74rem;">Penjualan Desktop tanpa Scan Web</small>
        </div>
      </div>

      <!-- Timeframe Selector Pill -->
      <div class="timeframe-strip" role="group" aria-label="Pilih rentang waktu">
        <button
          type="button"
          class="timeframe-btn"
          :class="{ active: timeframe === 'today' }"
          @click="timeframe = 'today'"
        >
          Hari Ini
        </button>
        <button
          type="button"
          class="timeframe-btn"
          :class="{ active: timeframe === 'month' }"
          @click="timeframe = 'month'"
        >
          Bulan Ini
        </button>
      </div>
    </div>

    <!-- Card Body -->
    <div class="card-body p-3 d-flex flex-column gap-3 flex-grow-1 overflow-hidden">
      <!-- Summary Badges -->
      <div class="row g-2 flex-shrink-0">
        <div class="col-6">
          <div class="summary-stat-card stat-danger text-center">
            <span class="stat-label d-block">Tidak Scan Hari Ini</span>
            <span class="stat-value tabular-num">{{ statsToday.totalItems }}</span>
            <small class="stat-sub d-block tabular-num">({{ statsToday.totalSales }} Staff)</small>
          </div>
        </div>
        <div class="col-6">
          <div class="summary-stat-card stat-amber text-center">
            <span class="stat-label d-block">Tidak Scan Bulan Ini</span>
            <span class="stat-value tabular-num">{{ statsMonth.totalItems }}</span>
            <small class="stat-sub d-block tabular-num">({{ statsMonth.totalSales }} Staff)</small>
          </div>
        </div>
      </div>

      <!-- Empty State -->
      <div v-if="combinedSalesList.length === 0" class="widget-empty-box text-center py-4 px-3 my-auto">
        <div class="widget-empty-icon mx-auto mb-2" aria-hidden="true">
          <i class="bi bi-check-lg fs-4"></i>
        </div>
        <h6 class="fw-bold text-dark mb-1" style="font-size: 0.9rem;">Semua Sales Disiplin Scan!</h6>
        <p class="text-secondary small mb-0" style="font-size: 0.76rem;">
          Tidak ada catatan selisih scan barcode bulan ini.
        </p>
      </div>

      <template v-else>
        <!-- Modern Chart Container -->
        <div class="chart-container position-relative flex-shrink-0 d-flex justify-content-center align-items-center" style="height: 165px; contain: layout style;">
          <div v-if="activeSalesList.length === 0" class="text-center text-secondary my-auto py-2">
            <i class="bi bi-bar-chart-line fs-3 d-block mb-1 opacity-50"></i>
            <span class="small fw-semibold">Tidak ada grafik data {{ timeframe === 'today' ? 'hari ini' : 'bulan ini' }}</span>
          </div>
          <div v-else :style="chartWrapperStyle" class="position-relative w-100 h-100">
            <canvas ref="chartCanvasRef"></canvas>
          </div>
        </div>

        <!-- Sales Evaluation Ranking List (Always shows month data) -->
        <div
          tabindex="0"
          role="region"
          aria-label="Daftar ranking staff tidak scan barcode"
          class="sales-list-wrapper custom-scrollbar overflow-auto flex-grow-1"
          style="flex: 1 1 0; min-height: 150px;"
        >
          <table class="table widget-table table-hover align-middle mb-0">
            <thead>
              <tr>
                <th scope="col" class="ps-3" style="width: 42%">Nama Sales</th>
                <th scope="col" class="text-center" style="width: 22%">Hari Ini</th>
                <th scope="col" class="text-center" style="width: 22%">Bulan Ini</th>
                <th scope="col" class="text-end pe-3" style="width: 14%">Aksi</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(sales, idx) in combinedSalesList" :key="sales.name" class="data-row">
                <td class="ps-3 fw-semibold text-dark">
                  <div class="d-flex align-items-center gap-2">
                    <span
                      class="rank-dot tabular-num"
                      :class="hasUnresolved(sales) ? 'rank-alert' : 'rank-resolved'"
                      :title="hasUnresolved(sales) ? 'Belum diselesaikan' : 'Sudah diselesaikan'"
                    >
                      {{ idx + 1 }}
                    </span>
                    <span class="text-truncate">{{ sales.name }}</span>
                  </div>
                </td>
                <td class="text-center">
                  <span class="count-pill tabular-num" :class="sales.todayCount > 0 ? 'pill-danger' : 'pill-muted'">
                    {{ sales.todayCount }}
                  </span>
                </td>
                <td class="text-center">
                  <span class="count-pill tabular-num" :class="sales.monthCount > 0 ? 'pill-amber' : 'pill-muted'">
                    {{ sales.monthCount }}
                  </span>
                </td>
                <td class="text-end pe-3">
                  <button
                    type="button"
                    class="widget-detail-btn"
                    @click="openDetailModal(sales)"
                    title="Lihat Rincian Barcode"
                  >
                    Detail
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
    </div>

    <!-- Modal Detail Sales Unscanned Barcodes -->
    <div class="modal fade" id="unscannedDetailModal" tabindex="-1" aria-labelledby="unscannedDetailModalTitle" aria-hidden="true">
      <div class="modal-dialog modal-lg modal-dialog-centered">
        <div class="modal-content detail-modal-content border-0 overflow-hidden">
          <div class="modal-header detail-modal-header py-3 px-4 border-0 d-flex align-items-center justify-content-between gap-2">
            <div class="d-flex align-items-center gap-2">
              <span class="modal-header-icon-badge" aria-hidden="true"><i class="bi bi-person-badge"></i></span>
              <h6 id="unscannedDetailModalTitle" class="modal-title fw-bold mb-0">
                Detail Tidak Scan Barcode — {{ selectedSales?.name }}
              </h6>
            </div>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Tutup"></button>
          </div>
          <div class="modal-body p-3 p-md-4 detail-modal-body" style="max-height: 62vh; overflow-y: auto;">
            <div tabindex="0" role="region" aria-label="Rincian barcode tidak scan" class="table-responsive detail-table-card custom-scrollbar">
              <table class="table widget-table table-hover align-middle mb-0">
                <thead>
                  <tr>
                    <th scope="col" class="ps-3">Waktu Deteksi</th>
                    <th scope="col">Barcode</th>
                    <th scope="col">No. Faktur</th>
                    <th scope="col">Lokasi Web</th>
                    <th scope="col" class="pe-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="item in selectedSales?.items" :key="item.id" class="data-row">
                    <td class="ps-3 text-muted small text-nowrap tabular-num">{{ formatDate(item.detectedAt) }}</td>
                    <td><span class="barcode-chip monospace">{{ item.barcode }}</span></td>
                    <td><span class="text-dark fw-semibold small">{{ item.invoice_no || "-" }}</span></td>
                    <td><span class="loc-pill text-danger">{{ formatLocationLabel(item.webLocation) }}</span></td>
                    <td class="pe-3">
                      <span v-if="item.resolved" class="status-pill pill-success">Selesai</span>
                      <span v-else class="status-pill pill-danger">Belum Selesai</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
          <div class="modal-footer bg-white border-0 px-4 py-2.5 d-flex justify-content-end" style="border-top: 1px solid rgba(15, 23, 42, 0.06) !important;">
            <button type="button" class="detail-close-btn" data-bs-dismiss="modal">Tutup</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted, onUnmounted, shallowRef, nextTick } from "vue";
import Chart from "chart.js/auto";
import { Modal } from "bootstrap";
import { useBarcodeDiscrepancies } from "@/composables/useBarcodeDiscrepancies";
import { formatLocationLabel } from "@/services/inventory-setting-service";

const { discrepancies } = useBarcodeDiscrepancies();

const timeframe = ref("today"); // 'today' | 'month'
const chartCanvasRef = ref(null);
const chartInstance = shallowRef(null);
const selectedSales = ref(null);

// Date Helpers (WITA / Local Date string)
function isSameDay(date1, date2) {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth() &&
    date1.getDate() === date2.getDate()
  );
}

function isSameMonth(date1, date2) {
  return (
    date1.getFullYear() === date2.getFullYear() &&
    date1.getMonth() === date2.getMonth()
  );
}

function parseItemDate(item) {
  if (!item) return null;
  const val = item.detectedAt || item.tanggalPenjualan;
  if (!val) return null;
  if (val.toDate && typeof val.toDate === "function") return val.toDate();
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d;
}

function toLocalDateKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Combined list of sales for ranking table & chart (counted per unique local day)
const combinedSalesList = computed(() => {
  const now = new Date();
  const salesData = {};

  discrepancies.value.forEach((item) => {
    const d = parseItemDate(item);
    if (!d || !isSameMonth(d, now)) return;

    const sName = item.namaSales || "Tanpa Nama";
    if (!salesData[sName]) {
      salesData[sName] = {
        name: sName,
        todayCount: 0,
        monthCount: 0,
        monthDates: new Set(),
        items: [],
      };
    }

    salesData[sName].monthDates.add(toLocalDateKey(d));
    salesData[sName].items.push(item);
    if (isSameDay(d, now)) {
      salesData[sName].todayCount = 1;
    }
  });

  return Object.values(salesData)
    .map(({ monthDates, ...rest }) => ({
      ...rest,
      monthCount: monthDates.size,
    }))
    .sort((a, b) => {
      const aUnresolved = hasUnresolved(a) ? 1 : 0;
      const bUnresolved = hasUnresolved(b) ? 1 : 0;
      if (bUnresolved !== aUnresolved) return bUnresolved - aUnresolved;
      return b.todayCount - a.todayCount || b.monthCount - a.monthCount;
    });
});

// Stats Today (max 1 per sales per day)
const statsToday = computed(() => {
  const count = combinedSalesList.value.filter((s) => s.todayCount > 0).length;
  return {
    totalItems: count,
    totalSales: count,
  };
});

// Stats Month (sum of unique days per sales)
const statsMonth = computed(() => ({
  totalItems: combinedSalesList.value.reduce((sum, s) => sum + s.monthCount, 0),
  totalSales: combinedSalesList.value.length,
}));

function hasUnresolved(sales) {
  if (!sales || !Array.isArray(sales.items)) return false;
  return sales.items.some((item) => !item.resolved);
}

// Active list based on timeframe
const activeSalesList = computed(() => {
  if (timeframe.value === "today") {
    return combinedSalesList.value.filter((s) => s.todayCount > 0);
  }
  return combinedSalesList.value.filter((s) => s.monthCount > 0);
});

// Dynamic wrapper style to keep bars centered & close together when few items exist
const chartWrapperStyle = computed(() => {
  const count = activeSalesList.value.length;
  if (count === 0) return { width: "100%", height: "100%" };
  if (count === 1) return { width: "26%", height: "100%", margin: "0 auto" };
  if (count === 2) return { width: "44%", height: "100%", margin: "0 auto" };
  if (count === 3) return { width: "60%", height: "100%", margin: "0 auto" };
  if (count === 4) return { width: "75%", height: "100%", margin: "0 auto" };
  if (count === 5) return { width: "88%", height: "100%", margin: "0 auto" };
  return { width: "100%", height: "100%" };
});

// Chart initialization and update
function initOrUpdateChart() {
  if (activeSalesList.value.length === 0) {
    if (chartInstance.value) {
      chartInstance.value.destroy();
      chartInstance.value = null;
    }
    return;
  }
  if (!chartCanvasRef.value) return;

  const labels = activeSalesList.value.map((s) => s.name);
  const dataValues = activeSalesList.value.map((s) =>
    timeframe.value === "today" ? s.todayCount : s.monthCount
  );

  const barColor = timeframe.value === "today" ? "rgba(239, 68, 68, 0.85)" : "rgba(245, 158, 11, 0.85)";
  const borderColor = timeframe.value === "today" ? "#dc2626" : "#d97706";

  const categoryPct = 0.75;
  const barPct = 0.8;

  if (chartInstance.value) {
    chartInstance.value.data.labels = labels;
    chartInstance.value.data.datasets[0].data = dataValues;
    chartInstance.value.data.datasets[0].backgroundColor = barColor;
    chartInstance.value.data.datasets[0].borderColor = borderColor;
    chartInstance.value.data.datasets[0].categoryPercentage = categoryPct;
    chartInstance.value.data.datasets[0].barPercentage = barPct;
    chartInstance.value.update("none");
    return;
  }

  chartInstance.value = new Chart(chartCanvasRef.value, {
    type: "bar",
    data: {
      labels,
      datasets: [
        {
          label: "Tidak Scan Barcode",
          data: dataValues,
          backgroundColor: barColor,
          borderColor: borderColor,
          borderWidth: 1,
          borderRadius: 6,
          maxBarThickness: 32,
          categoryPercentage: categoryPct,
          barPercentage: barPct,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          callbacks: {
            label: (ctx) => ` ${ctx.raw} hari tidak scan`,
          },
        },
      },
      scales: {
        y: {
          beginAtZero: true,
          ticks: { stepSize: 1, precision: 0, font: { size: 10 }, color: "#64748b" },
          grid: { color: "rgba(15, 23, 42, 0.045)" },
        },
        x: {
          ticks: { font: { size: 10 }, color: "#475569" },
          grid: { display: false },
        },
      },
    },
  });
}

function openDetailModal(sales) {
  selectedSales.value = sales;
  const el = document.getElementById("unscannedDetailModal");
  if (el) {
    const modal = Modal.getOrCreateInstance(el);
    modal.show();
  }
}

function formatDate(val) {
  if (!val) return "-";
  let d;
  if (val.toDate) d = val.toDate();
  else d = new Date(val);
  if (Number.isNaN(d.getTime())) return "-";
  const dd = `${d.getDate()}`.padStart(2, "0");
  const mm = `${d.getMonth() + 1}`.padStart(2, "0");
  const hh = `${d.getHours()}`.padStart(2, "0");
  const mi = `${d.getMinutes()}`.padStart(2, "0");
  return `${dd}/${mm} ${hh}:${mi}`;
}

watch([activeSalesList, timeframe], () => {
  nextTick(() => {
    initOrUpdateChart();
  });
});

onMounted(() => {
  nextTick(() => {
    initOrUpdateChart();
  });
});

onUnmounted(() => {
  if (chartInstance.value) {
    chartInstance.value.destroy();
    chartInstance.value = null;
  }
});
</script>

<style scoped>
.unscanned-sales-widget {
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
  font-family: "Plus Jakarta Sans", "Segoe UI", system-ui, -apple-system, sans-serif;
  background: #ffffff;
  border: 1px solid rgba(15, 23, 42, 0.06);
  border-radius: 1rem;
  box-shadow: 0 2px 8px -4px rgba(15, 23, 42, 0.06);
}
.tabular-num { font-variant-numeric: tabular-nums; }
.monospace { font-family: var(--bs-font-monospace), monospace; }

.widget-icon-pill {
  width: 36px; height: 36px; border-radius: 10px;
  background: rgba(220, 38, 38, 0.1); color: #dc2626;
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
}

/* Segmented Timeframe Strip */
.timeframe-strip {
  display: inline-flex; gap: 3px; padding: 3px;
  background: #f1f5f9; border-radius: 999px;
}
.timeframe-btn {
  border: 0; border-radius: 999px; padding: 4px 12px;
  font-size: 0.74rem; font-weight: 700; color: #64748b; background: transparent;
  cursor: pointer; transition: background-color 0.25s var(--ease), color 0.25s var(--ease), box-shadow 0.25s var(--ease), transform 0.25s var(--ease);
}
.timeframe-btn:hover:not(.active) { color: #0f172a; }
.timeframe-btn.active {
  background: #ffffff; color: #dc2626; box-shadow: 0 1px 4px rgba(15, 23, 42, 0.08);
}
.timeframe-btn:active { transform: scale(0.97); }

/* Summary KPI Cards */
.summary-stat-card {
  padding: 10px 12px; border-radius: 0.85rem;
}
.stat-danger { background: rgba(239, 68, 68, 0.06); border: 1px solid rgba(239, 68, 68, 0.12); color: #b91c1c; }
.stat-amber { background: rgba(245, 158, 11, 0.08); border: 1px solid rgba(245, 158, 11, 0.16); color: #b45309; }
.stat-label { font-size: 0.68rem; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; opacity: 0.85; }
.stat-value { font-size: 1.35rem; font-weight: 800; line-height: 1.2; display: block; margin-top: 2px; }
.stat-sub { font-size: 0.68rem; color: #64748b; font-weight: 600; }

/* Empty & Chart Containers */
.widget-empty-box {
  background: #f8fafc; border: 1px dashed rgba(15, 23, 42, 0.12); border-radius: 0.9rem;
}
.widget-empty-icon {
  width: 46px; height: 46px; border-radius: 999px;
  background: rgba(16, 185, 129, 0.12); color: #047857;
  display: flex; align-items: center; justify-content: center;
}
.chart-container {
  background: #f8fafc; border: 1px solid rgba(15, 23, 42, 0.05); border-radius: 0.85rem; padding: 10px;
}

/* Table & Badges */
.sales-list-wrapper,
.detail-table-card {
  background: #ffffff; border: 1px solid rgba(15, 23, 42, 0.06); border-radius: 0.85rem;
}
.widget-table thead th {
  font-size: 0.7rem; font-weight: 700; letter-spacing: 0.05em; text-transform: uppercase;
  color: #64748b; background: #f8fafc; border-bottom: 1px solid rgba(15, 23, 42, 0.06);
  padding-top: 9px; padding-bottom: 9px; position: sticky; top: 0; z-index: 2;
}
.widget-table tbody td {
  font-size: 0.8rem; border-bottom: 1px solid rgba(15, 23, 42, 0.045); padding-top: 9px; padding-bottom: 9px;
}
.data-row { transition: background-color 0.2s var(--ease); }
.data-row:hover { background-color: rgba(67, 97, 238, 0.03) !important; }

.rank-dot {
  width: 20px; height: 20px; border-radius: 999px; font-size: 0.66rem; font-weight: 700;
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.rank-alert { background: rgba(239, 68, 68, 0.12); color: #dc2626; }
.rank-resolved { background: rgba(15, 23, 42, 0.08); color: #475569; }

.count-pill,
.status-pill {
  display: inline-flex; align-items: center; padding: 2px 9px; border-radius: 999px;
  font-size: 0.74rem; font-weight: 700;
}
.pill-danger { background: rgba(239, 68, 68, 0.1); color: #b91c1c; }
.pill-amber { background: rgba(245, 158, 11, 0.14); color: #b45309; }
.pill-success { background: rgba(16, 185, 129, 0.12); color: #047857; }
.pill-muted { background: #f1f5f9; color: #94a3b8; }

.widget-detail-btn {
  border: 0; border-radius: 999px; padding: 4px 10px;
  font-size: 0.72rem; font-weight: 700; background: rgba(67, 97, 238, 0.1); color: #3f37c9;
  cursor: pointer; transition: transform 0.25s var(--ease), background-color 0.25s var(--ease);
}
.widget-detail-btn:hover { background: rgba(67, 97, 238, 0.18); }
.widget-detail-btn:active { transform: scale(0.97); }

/* Detail Modal */
.detail-modal-content {
  border-radius: 1.35rem;
  box-shadow: 0 24px 60px -16px rgba(15, 23, 42, 0.22);
}
.detail-modal-header { background: linear-gradient(135deg, #3f37c9, #4361ee) !important; color: #fff; }
.detail-modal-header .btn-close { filter: invert(1); }
.modal-header-icon-badge {
  width: 32px; height: 32px; border-radius: 10px; background: rgba(255, 255, 255, 0.16);
  display: inline-flex; align-items: center; justify-content: center;
}
.detail-modal-body { background: #f8fafc; }
.barcode-chip {
  display: inline-flex; padding: 2px 8px; border-radius: 7px; font-size: 0.75rem; font-weight: 700;
  background: #f8fafc; color: #1e293b; border: 1px solid rgba(15, 23, 42, 0.08);
}
.loc-pill {
  display: inline-flex; padding: 2px 8px; border-radius: 999px; font-size: 0.73rem; font-weight: 600;
  background: rgba(239, 68, 68, 0.09);
}
.detail-close-btn {
  border: 0; border-radius: 999px; padding: 6px 16px; font-size: 0.8rem; font-weight: 700;
  background: rgba(15, 23, 42, 0.07); color: #1e293b; cursor: pointer;
  transition: transform 0.25s var(--ease), background-color 0.25s var(--ease);
}
.detail-close-btn:hover { background: rgba(15, 23, 42, 0.13); }
.detail-close-btn:active { transform: scale(0.97); }

.custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
.custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
.custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(100, 116, 139, 0.25); border-radius: 4px; }
.custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(100, 116, 139, 0.45); }
</style>
