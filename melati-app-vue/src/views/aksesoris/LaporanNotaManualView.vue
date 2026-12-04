<template>
  <div class="container-fluid py-3">
    <!-- Page Header -->
    <div class="page-header mb-3">
      <h1>
        <i class="bi bi-file-earmark-x me-2 text-danger"></i>
        Laporan Hapus Nota
      </h1>
      <nav aria-label="breadcrumb">
        <ol class="breadcrumb mb-0">
          <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
          <li class="breadcrumb-item"><router-link to="/aksesoris/penjualan">Aksesoris</router-link></li>
          <li class="breadcrumb-item active" aria-current="page">Laporan Hapus Nota</li>
        </ol>
      </nav>
    </div>

    <!-- Filter Card -->
    <div class="card border-0 shadow-sm mb-3">
      <div class="card-header bg-white border-bottom py-2">
        <h2 class="h6 mb-0 text-muted fw-semibold">
          <i class="fas fa-filter me-2 text-primary"></i>
          Filter Rentang Tanggal
        </h2>
      </div>
      <div class="card-body">
        <div class="d-flex gap-2 align-items-center flex-wrap">
          <div class="d-flex align-items-center gap-1">
            <span class="small text-muted">Mulai:</span>
            <input v-model="filterStart" type="date" class="form-control form-control-sm" style="width: 155px" />
          </div>
          <div class="d-flex align-items-center gap-1">
            <span class="small text-muted">Sampai:</span>
            <input v-model="filterEnd" type="date" class="form-control form-control-sm" style="width: 155px" />
          </div>
          <button @click="loadData" :disabled="isLoading" class="btn btn-primary btn-sm px-3">
            <span v-if="isLoading" class="spinner-border spinner-border-sm me-1"></span>
            <i v-else class="bi bi-search me-1"></i>
            Tampilkan
          </button>
        </div>
      </div>
    </div>

    <!-- Summary cards -->
    <div v-if="hasLoaded" class="row g-3 mb-3">
      <div class="col-12 col-md-4">
        <div class="card border-0 shadow-sm text-center py-3 bg-white">
          <div class="h4 fw-bold text-danger mb-0">{{ summary.totalNota }}</div>
          <div class="small text-muted mt-1">Total Nota Dihapus</div>
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="card border-0 shadow-sm text-center py-3 bg-white">
          <div class="h4 fw-bold text-primary mb-0">{{ summary.totalItem }}</div>
          <div class="small text-muted mt-1">Total Item Barang</div>
        </div>
      </div>
      <div class="col-12 col-md-4">
        <div class="card border-0 shadow-sm text-center py-3 bg-white">
          <div class="h5 fw-bold text-success mb-0">{{ formatCurrency(summary.totalHarga) }}</div>
          <div class="small text-muted mt-1">Total Nilai Nominal</div>
        </div>
      </div>
    </div>

    <!-- Data Table Card -->
    <div class="card border-0 shadow-sm">
      <div class="card-header bg-white border-bottom d-flex justify-content-between align-items-center py-2 flex-wrap gap-2">
        <div class="d-flex align-items-center gap-2">
          <span class="fw-semibold small">
            <i class="bi bi-table me-1 text-primary"></i>
            Daftar Nota Dihapus
          </span>
        </div>
        <div class="d-flex gap-2 align-items-center">
          <div class="input-group input-group-sm" style="width: 220px">
            <span class="input-group-text bg-white"><i class="bi bi-search text-muted"></i></span>
            <input
              v-model="searchText"
              type="search"
              class="form-control"
              placeholder="Cari jenis, sales, kasir, kode..."
              autocomplete="off"
            />
          </div>
        </div>
      </div>

      <div class="card-body p-0">
        <div v-if="isLoading" class="text-center py-5">
          <div class="spinner-border text-primary"></div>
          <div class="small text-muted mt-2">Memuat data nota dihapus...</div>
        </div>
        <div v-else-if="!hasLoaded" class="text-center py-5 text-muted">
          <i class="bi bi-calendar-range display-4 d-block mb-2 opacity-25"></i>
          Pilih rentang tanggal dan klik <strong>Tampilkan</strong>
        </div>
        <div v-else-if="flattenedRows.length === 0" class="text-center py-5 text-muted">
          <i class="bi bi-check-circle display-4 d-block mb-2 text-success opacity-50"></i>
          Tidak ada nota yang dihapus pada periode ini
        </div>
        <div v-else class="table-responsive">
          <table class="table table-sm table-hover table-bordered mb-0 align-middle">
            <thead class="table-primary sticky-top text-nowrap">
              <tr>
                <th class="text-center" style="width: 45px">No</th>
                <th style="min-width: 80px">Tanggal</th>
                <th style="min-width: 80px">Jam</th>
                <th class="text-center" style="min-width: 80px">Sales</th>
                <th class="text-center" style="min-width: 90px">Jenis</th>
                <th style="min-width: 70px">Kode</th>
                <th style="min-width: 180px">Nama Barang</th>
                <th class="text-center" style="min-width: 55px">Pcs</th>
                <th class="text-center" style="min-width: 65px">Berat</th>
                <th class="text-center" style="min-width: 65px">Kadar</th>
                <th class="text-end" style="min-width: 100px">Harga</th>
                <th class="text-center" style="min-width: 80px">Kasir</th>
                <th style="min-width: 180px">Keterangan Hapus</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(row, idx) in paginatedRows" :key="`${row.trx.id}-${idx}`">
                <td class="text-center text-muted small">{{ (currentPage - 1) * pageSize + idx + 1 }}</td>
                <td class="small text-nowrap">
                  <div>{{ displayTanggal(row.trx) }}</div>
                  <div v-if="row.trx.tanggalHapus && row.trx.tanggalHapus !== row.trx.tanggal" class="text-muted" style="font-size: 0.72rem;">
                    Hapus: {{ formatDateStr(row.trx.tanggalHapus) }}
                  </div>
                </td>
                <td class="small text-muted text-nowrap">
                  <span>{{ displayJam(row.trx) }}</span>
                  <span v-if="row.trx.jamHapus" class="ms-2" style="font-size: 0.72rem;">
                    Hapus: {{ row.trx.jamHapus }}
                  </span>
                </td>
                <td class="text-center small fw-semibold" style="font-size: 0.8rem;">{{ row.trx.salesName || row.trx.sales || "—" }}</td>
                <td class="text-center small">{{ formatJenis(row.trx, row.item) }}</td>
                <td class="small font-monospace">{{ row.item ? row.item.kode || row.item.kodeText || "—" : "—" }}</td>
                <td class="small fw-semibold text-dark">{{ row.item ? row.item.namaBarang || row.item.nama || "—" : "—" }}</td>
                <td class="text-center small">{{ row.item ? (row.item.qty ?? row.item.jumlah ?? 1) : "—" }}</td>
                <td class="text-center small">
                  {{ formatBerat(row.item ? (row.item.totalBerat ?? row.item.berat) : "—") }}
                </td>
                <td class="text-center small">
                  <span v-if="row.item && row.item.kadar" class="badge bg-light text-dark border">
                    {{ row.item.kadar }}
                  </span>
                  <span v-else class="text-muted">—</span>
                </td>
                <td class="text-end small fw-bold text-success font-monospace">
                  {{
                    formatCurrency(
                      row.item
                        ? row.item.subtotal ?? row.item.totalHarga ?? row.item.harga ?? 0
                        : row.trx.totalHarga ?? 0,
                    )
                  }}
                </td>
                <td class="text-center small">
                  <span v-if="row.trx.kasirHapus && row.trx.kasirHapus !== '-'" class="badge bg-light text-dark border">
                    {{ row.trx.kasirHapus }}
                  </span>
                  <span v-else class="text-muted">—</span>
                </td>
                <td class="small">
                  <div class="d-flex flex-column gap-1">
                    <span class="text-danger fw-semibold">
                      {{ row.trx.alasanHapus || row.item?.alasanHapus || "—" }}
                    </span>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Footer: Pagination & Info -->
      <div v-if="hasLoaded && flattenedRows.length > 0" class="card-footer bg-white d-flex align-items-center justify-content-between flex-wrap gap-2 py-2">
        <div class="d-flex align-items-center gap-2">
          <span class="small text-muted">Tampil</span>
          <select v-model="pageSize" class="form-select form-select-sm" style="width: 75px">
            <option :value="25">25</option>
            <option :value="50">50</option>
            <option :value="100">100</option>
          </select>
          <span class="small text-muted">
            {{ (currentPage - 1) * pageSize + 1 }}–{{ Math.min(currentPage * pageSize, flattenedRows.length) }}
            dari {{ flattenedRows.length }} baris
          </span>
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
              <button class="page-link" @click="typeof p === 'number' && (currentPage = p)">
                {{ p }}
              </button>
            </li>
            <li class="page-item" :class="{ disabled: currentPage === totalPages }">
              <button class="page-link" @click="currentPage++">›</button>
            </li>
          </ul>
        </nav>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, onMounted } from "vue";
import { useAuthStore } from "@/stores/auth";
import { fetchDeletedManualSales } from "@/services/stock-service";
import { useAlert } from "@/composables/useAlert";
import { useWITA } from "@/composables/useWITA";

const authStore = useAuthStore();
const { swal } = useAlert();
const { todayStringWITA, toWITA } = useWITA();

// Filters default today (WITA)
const todayISO = todayStringWITA();
const filterStart = ref(todayISO);
const filterEnd = ref(todayISO);
const searchText = ref("");
const pageSize = ref(25);
const currentPage = ref(1);

const isLoading = ref(false);
const hasLoaded = ref(false);
const transactions = ref([]);

async function loadData() {
  if (!filterStart.value || !filterEnd.value) {
    swal("Pilih rentang tanggal mulai dan akhir", "warning");
    return;
  }
  if (filterStart.value > filterEnd.value) {
    swal("Tanggal mulai tidak boleh lebih besar dari tanggal akhir", "warning");
    return;
  }

  isLoading.value = true;
  try {
    const data = await fetchDeletedManualSales(
      filterStart.value,
      filterEnd.value,
      authStore.activeFloor || "",
    );
    transactions.value = data || [];
    hasLoaded.value = true;
    currentPage.value = 1;
  } catch (err) {
    swal(err.message || "Gagal memuat laporan hapus nota", "error");
  } finally {
    isLoading.value = false;
  }
}

// Flatten transactions into per-item rows
const flattenedRows = computed(() => {
  const query = searchText.value.trim().toLowerCase();
  const rows = [];

  transactions.value.forEach((trx) => {
    const items = trx.items ?? [];
    if (items.length === 0) {
      rows.push({ trx, item: null });
    } else {
      items.forEach((item) => {
        rows.push({ trx, item });
      });
    }
  });

  if (!query) return rows;

  return rows.filter((r) => {
    const trx = r.trx;
    const item = r.item;
    const textTarget = [
      formatJenis(trx, item),
      trx.salesName,
      trx.sales,
      trx.alasanHapus,
      trx.kasirHapus,
      trx.deletedBy,
      trx.tanggal,
      item?.kode,
      item?.kodeText,
      item?.namaBarang,
      item?.nama,
      item?.kadar,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return textTarget.includes(query);
  });
});

// Summary KPI cards
const summary = computed(() => {
  const uniqueNota = new Set();
  let totalItem = 0;
  let totalHarga = 0;

  flattenedRows.value.forEach((r) => {
    uniqueNota.add(r.trx.id);
    totalItem += Number(r.item?.qty ?? r.item?.jumlah ?? 1) || 1;
    totalHarga += Number(
      r.item ? (r.item.subtotal ?? r.item.totalHarga ?? r.item.harga ?? 0) : r.trx.totalHarga ?? 0,
    ) || 0;
  });

  return {
    totalNota: uniqueNota.size,
    totalItem,
    totalHarga,
  };
});

// Pagination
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

watch([searchText, pageSize], () => {
  currentPage.value = 1;
});

// Formatters
function formatJenis(trx, item = null) {
  const raw = String(trx?.jenisPenjualan || trx?.jenis || item?.tipe || "manual")
    .trim()
    .toLowerCase();
  const jenis = raw === "gantilock" ? "manual" : raw || "manual";
  if (jenis !== "manual") return jenis;
  const lockCodes = [
    ...new Set(
      (trx?.items ?? [])
        .map((it) => String(it?.kodeLock || "").trim())
        .filter((kode) => kode && kode !== "-"),
    ),
  ];
  return lockCodes.length ? `manual (${lockCodes.join(", ")})` : "manual";
}

function formatCurrency(val) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(val ?? 0);
}

function formatBerat(val) {
  if (val === null || val === undefined || val === "" || val === "—") return "—";
  const num = Number(val);
  return isNaN(num) ? val : `${num.toFixed(2)} gr`;
}

function formatDateStr(str) {
  if (!str) return "—";
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${d}/${m}/${y}`;
  }
  return str;
}

function getTimestampDate(trx) {
  const ts = trx.timestamp || trx.deletedAt;
  if (!ts) return null;
  if (typeof ts.toDate === "function") return toWITA(ts.toDate());
  if (ts.seconds) return toWITA(new Date(ts.seconds * 1000));
  if (ts instanceof Date) return toWITA(ts);
  return null;
}

function displayTanggal(trx) {
  if (trx.tanggal) return formatDateStr(trx.tanggal);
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

onMounted(() => {
  // Load today by default on initial entry
  loadData();
});
</script>

<style scoped>
.page-header h1 {
  font-size: 1.4rem;
  font-weight: 700;
  color: #212529;
  margin-bottom: 0.25rem;
}

.table th {
  font-size: 0.8rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.table td {
  padding-top: 0.45rem;
  padding-bottom: 0.45rem;
}

.badge {
  font-weight: 500;
}
</style>
