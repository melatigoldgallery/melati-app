<template>
  <div class="page-content">
    <div class="page-header">
      <h1>
        <i class="bi bi-sliders me-2 text-dark"></i>
        Manajemen Absensi
      </h1>
      <nav aria-label="breadcrumb">
        <ol class="breadcrumb">
          <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
          <li class="breadcrumb-item"><router-link to="/absensi/kehadiran">Absensi</router-link></li>
          <li class="breadcrumb-item active" aria-current="page">Manajemen Absensi</li>
        </ol>
      </nav>
    </div>

    <div class="card shadow-sm mb-4">
      <div class="card-header p-3">
        <ul class="nav nav-tabs card-header-tabs absensi-tabs" role="tablist">
          <li class="nav-item" role="presentation">
            <button class="nav-link" :class="{ active: activeTab === 'headcount' }" @click="activeTab = 'headcount'">
              <i class="fas fa-user-clock me-1"></i>
              Lembur Headcount
            </button>
          </li>
          <li class="nav-item" role="presentation">
            <button class="nav-link" :class="{ active: activeTab === 'code' }" @click="activeTab = 'code'">
              <i class="fas fa-key me-1"></i>
              Kode Verifikasi
            </button>
          </li>
        </ul>
      </div>

      <div class="card-body">
        <div v-show="activeTab === 'headcount'">
          <div class="row g-2 align-items-end">
            <div class="col-6 col-md-2">
              <label class="form-label small fw-semibold mb-1">Tanggal</label>
              <input v-model="overtimeDate" type="date" class="form-control form-control-sm" />
            </div>
            <div class="col-6 col-md-2">
              <label class="form-label small fw-semibold mb-1">Nama Staf</label>
              <input
                v-model="overtimeName"
                type="text"
                class="form-control form-control-sm"
                placeholder="Masukkan nama staf"
              />
            </div>
            <div class="col-12 col-md-3">
              <label class="form-label small fw-semibold mb-1">Alasan</label>
              <input v-model="overtimeReason" type="text" class="form-control form-control-sm" />
            </div>
            <div class="col-12 col-md-1 d-grid">
              <button class="btn btn-primary btn-sm" @click="saveManualOvertime" :disabled="overtimeSaving">
                <span v-if="overtimeSaving" class="spinner-border spinner-border-sm me-1"></span>
                Simpan
              </button>
            </div>
          </div>

          <div class="border-top pt-3 mt-4">
            <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <h6 class="mb-0">
                <i class="fas fa-history me-2 text-secondary"></i>
                Riwayat Headcount
              </h6>
            </div>

            <div class="row g-2 align-items-end">
              <div class="col-6 col-md-2">
                <label class="form-label small fw-semibold mb-1">Tanggal Mulai</label>
                <input v-model="historyStartDate" type="date" class="form-control form-control-sm" />
              </div>
              <div class="col-6 col-md-2">
                <label class="form-label small fw-semibold mb-1">Tanggal Akhir</label>
                <input v-model="historyEndDate" type="date" class="form-control form-control-sm" />
              </div>
              <div class="col-12 col-md-auto">
                <button class="btn btn-tampilkan btn-sm" @click="loadHeadcountHistory" :disabled="historyLoading">
                  <span v-if="historyLoading" class="spinner-border spinner-border-sm me-1"></span>
                  <i v-else class="fas fa-search me-1"></i>
                  Tampilkan
                </button>
              </div>
              <div class="col-12 col-md-auto ms-md-auto">
                <div class="d-flex align-items-center gap-2">
                  <input
                    v-model="exportMonth"
                    type="month"
                    class="form-control form-control-sm"
                    style="width: auto"
                    aria-label="Bulan export riwayat headcount"
                  />
                  <button
                    class="btn btn-success btn-sm text-nowrap"
                    @click="exportHeadcountExcel"
                    :disabled="exportingExcel || !exportMonth"
                  >
                    <span v-if="exportingExcel" class="spinner-border spinner-border-sm me-1"></span>
                    <i v-else class="fas fa-file-excel me-1"></i>
                    Export Excel
                  </button>
                </div>
              </div>
            </div>

            <div v-if="historyTruncated" class="small text-warning mt-2">
              <i class="fas fa-exclamation-triangle me-1"></i>
              Data dibatasi {{ MANUAL_OVERTIME_QUERY_LIMIT }} baris terbaru. Persempit rentang tanggal untuk melihat seluruh data.
            </div>

            <div class="row g-3 align-items-start mt-1">
              <div class="col-12 col-md-8">
                <div class="table-responsive">
                  <table class="table table-sm table-striped mb-0">
                    <thead>
                      <tr>
                        <th style="width: 50px">No</th>
                        <th>Tanggal Input</th>
                        <th>Tanggal Lembur</th>
                        <th>Nama Staf</th>
                        <th>Alasan</th>
                        <th class="d-none d-md-table-cell">Dibuat Oleh</th>
                        <th class="text-center" style="width: 90px">Aksi</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr v-if="historyLoading">
                        <td colspan="7" class="text-center text-muted py-3">
                          <span class="spinner-border spinner-border-sm me-2"></span>
                          Memuat riwayat headcount...
                        </td>
                      </tr>
                      <tr v-else-if="historyError">
                        <td colspan="7" class="text-center text-danger py-3">
                          Gagal memuat riwayat headcount: {{ historyError }}
                        </td>
                      </tr>
                      <tr v-else-if="!loadedHistoryRange.start">
                        <td colspan="7" class="text-center text-muted py-3">
                          Pilih rentang tanggal lalu klik Tampilkan untuk melihat riwayat headcount.
                        </td>
                      </tr>
                      <tr v-else-if="headcountHistory.length === 0">
                        <td colspan="7" class="text-center text-muted py-3">
                          Belum ada riwayat headcount pada rentang ini.
                        </td>
                      </tr>
                      <tr v-for="(row, idx) in headcountHistory" v-else :key="row.id">
                        <td>{{ idx + 1 }}</td>
                        <td class="text-muted">{{ formatDateTimeId(row.createdAt) }}</td>
                        <td>{{ formatDateId(row.date) }}</td>
                        <td>{{ row.name || "-" }}</td>
                        <td>{{ row.reason || "Penambahan Headcount" }}</td>
                        <td class="text-muted d-none d-md-table-cell">{{ formatCreatedBy(row.createdBy) }}</td>
                        <td class="text-center">
                          <button
                            class="btn btn-outline-danger btn-xs"
                            @click="deleteManualOvertime(row)"
                            :disabled="deletingOvertimeId === row.id"
                            title="Hapus data headcount"
                          >
                            <span v-if="deletingOvertimeId === row.id" class="spinner-border spinner-border-sm"></span>
                            <i v-else class="fas fa-trash"></i>
                          </button>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              <div class="col-12 col-md-4">
                <aside class="headcount-summary-card" aria-label="Rekap lembur per staf">
                  <header class="headcount-summary-header">
                    <div class="headcount-summary-title">Rekap Lembur Staf</div>
                    <div class="headcount-summary-period">{{ loadedPeriodLabel }}</div>
                  </header>

                  <div class="headcount-kpis">
                    <div class="headcount-kpi">
                      <span class="headcount-kpi-value">{{ overtimeSummary.total }}</span>
                      <span class="headcount-kpi-label">Total Lembur</span>
                    </div>
                    <div class="headcount-kpi">
                      <span class="headcount-kpi-value">{{ overtimeSummary.staffCount }}</span>
                      <span class="headcount-kpi-label">Staf</span>
                    </div>
                  </div>

                  <div v-if="historyLoading" class="headcount-summary-empty">
                    <span class="spinner-border spinner-border-sm me-2"></span>
                    Memuat rekap...
                  </div>
                  <div v-else-if="!overtimeSummary.items.length" class="headcount-summary-empty">
                    {{ loadedHistoryRange.start ? "Belum ada data lembur pada rentang ini." : "Klik Tampilkan untuk melihat rekap." }}
                  </div>
                  <ol v-else class="headcount-bars">
                    <li
                      v-for="(item, idx) in overtimeSummary.items"
                      :key="`${loadedHistoryRange.start}-${loadedHistoryRange.end}-${item.name}`"
                      class="headcount-bar-item"
                    >
                      <div class="headcount-bar-meta">
                        <span class="headcount-rank" :class="{ 'is-top': idx === 0 }">{{ idx + 1 }}</span>
                        <span class="headcount-staff-name" :title="item.name">{{ item.name }}</span>
                        <span class="headcount-staff-count">
                          {{ item.count }}×
                          <span class="headcount-staff-share">{{ item.share }}%</span>
                        </span>
                      </div>
                      <div class="headcount-bar-track" aria-hidden="true">
                        <div
                          class="headcount-bar-fill"
                          :class="{ 'is-top': idx === 0 }"
                          :style="{ inlineSize: `${item.percent}%` }"
                        ></div>
                      </div>
                    </li>
                  </ol>
                </aside>
              </div>
            </div>
          </div>
        </div>

        <div v-show="activeTab === 'code'">
          <div class="row g-2 align-items-end">
            <div class="col-6 col-md-2">
              <label class="form-label small fw-semibold mb-1">Tanggal</label>
              <input v-model="codeDate" type="date" class="form-control form-control-sm" />
            </div>
            <div class="col-6 col-md-2">
              <label class="form-label small fw-semibold mb-1">Shift</label>
              <select v-model="codeShift" class="form-select form-select-sm">
                <option value="morning">Shift Pagi</option>
                <option value="afternoon">Shift Sore</option>
              </select>
            </div>
            <div class="col-6 col-md-2">
              <label class="form-label small fw-semibold mb-1">ID Sales (Wajib)</label>
              <input
                v-model="codeEmployeeId"
                type="text"
                class="form-control form-control-sm"
                placeholder="Contoh: EMP123"
                readonly
              />
            </div>
            <div class="col-6 col-md-3">
              <label class="form-label small fw-semibold mb-1">Nama Sales</label>
              <div class="position-relative">
                <input
                  v-model="salesSearchQuery"
                  type="text"
                  class="form-control form-control-sm"
                  placeholder="Ketik nama atau ID sales"
                  @focus="showSalesSuggestions = true"
                  @blur="handleSalesSearchBlur"
                  @input="handleSalesSearchInput"
                />
                <div
                  v-if="showSalesSuggestions && filteredSalesSuggestions.length"
                  class="list-group position-absolute w-100 shadow-sm sales-suggestion-list"
                >
                  <button
                    v-for="staff in filteredSalesSuggestions"
                    :key="staff.id"
                    type="button"
                    class="list-group-item list-group-item-action py-1"
                    @mousedown.prevent="selectSalesStaff(staff)"
                  >
                    <div class="fw-semibold small">{{ staff.name || "-" }}</div>
                    <div class="text-muted" style="font-size: 0.72rem">{{ staff.employeeId || "-" }}</div>
                  </button>
                </div>
              </div>
            </div>
            <div class="col-12 col-md-1 d-grid">
              <button class="btn btn-primary btn-sm text-white" @click="generateLateCode" :disabled="codeGenerating">
                <span v-if="codeGenerating" class="spinner-border spinner-border-sm"></span>
                <span v-else>Buat</span>
              </button>
            </div>
          </div>

          <div class="border-top pt-3 mt-4">
            <div class="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
              <h6 class="mb-0">
                <i class="fas fa-history me-2 text-secondary"></i>
                Data Kode Verifikasi
              </h6>
            </div>

            <div class="row g-2 align-items-end">
              <div class="col-6 col-md-2">
                <label class="form-label small fw-semibold mb-1">Tanggal Mulai</label>
                <input v-model="codeStartDate" type="date" class="form-control form-control-sm" />
              </div>
              <div class="col-6 col-md-2">
                <label class="form-label small fw-semibold mb-1">Tanggal Akhir</label>
                <input v-model="codeEndDate" type="date" class="form-control form-control-sm" />
              </div>
            </div>

            <div class="table-responsive mt-3">
              <table class="table table-sm table-striped mb-0">
                <thead>
                  <tr>
                    <th>Kode</th>
                    <th>Shift</th>
                    <th>Pengguna</th>
                    <th>Status</th>
                    <th class="d-none d-md-table-cell">Sudah Digunakan Oleh</th>
                    <th class="d-none d-md-table-cell">Waktu Digunakan</th>
                    <th class="text-center" style="width: 90px">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="latePermissionCodes.length === 0">
                    <td colspan="7" class="text-center text-muted py-3">Belum ada kode pada rentang tanggal ini.</td>
                  </tr>
                  <tr v-for="row in latePermissionCodes" :key="row.id">
                    <td>
                      <div class="d-flex align-items-center gap-2">
                        <span class="fw-semibold" style="letter-spacing: 0.5px">{{ row.code || row.id }}</span>
                        <button
                          class="btn btn-outline-secondary btn-xs"
                          @click="copyVerificationCode(row)"
                          :disabled="copyingCodeId === row.id"
                          title="Salin kode"
                        >
                          <span v-if="copyingCodeId === row.id" class="spinner-border spinner-border-sm"></span>
                          <i v-else class="bi bi-clipboard"></i>
                        </button>
                      </div>
                    </td>
                    <td>{{ row.shift === "afternoon" ? "Shift Sore" : "Shift Pagi" }}</td>
                    <td>
                      <span v-if="row.employeeId || row.employeeName">
                        {{ row.employeeName || "-" }}
                        <span class="text-muted">({{ row.employeeId || "-" }})</span>
                      </span>
                      <span v-else class="text-muted">Umum</span>
                    </td>
                    <td>
                      <span class="badge" :class="row.used ? 'bg-success' : 'bg-warning text-dark'">
                        {{ row.used ? "Sudah Digunakan" : "Belum Digunakan" }}
                      </span>
                    </td>
                    <td class="d-none d-md-table-cell">{{ row.usedByName || "-" }}</td>
                    <td class="d-none d-md-table-cell">{{ formatDateTimeId(row.usedAt) }}</td>
                    <td class="text-center">
                      <button
                        class="btn btn-outline-danger btn-xs"
                        @click="deleteLateCode(row)"
                        :disabled="deletingCodeId === row.id"
                        title="Hapus kode"
                      >
                        <span v-if="deletingCodeId === row.id" class="spinner-border spinner-border-sm"></span>
                        <i v-else class="fas fa-trash"></i>
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch, onMounted, onUnmounted, computed } from "vue";
import Swal from "sweetalert2";
import { useAuthStore } from "@/stores/auth";
import {
  addManualOvertimeEntry,
  deleteManualOvertimeEntry,
  fetchEmployees,
  fetchFloorUserDisplayMap,
  fetchManualOvertimeByDateRange,
  MANUAL_OVERTIME_QUERY_LIMIT,
  createLatePermissionCode,
  subscribeLatePermissionCodesByDateRange,
  deleteLatePermissionCode,
} from "@/services/absensi-service";
import {
  formatCreatedByLabel,
  getMonthDateRange,
  sortManualOvertimeRows,
  summarizeOvertimeByStaff,
} from "@/utils/headcount-history";

const auth = useAuthStore();

function todayDateLocal() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const overtimeDate = ref(todayDateLocal());
const overtimeName = ref("");
const overtimeReason = ref("Penambahan Headcount");
const overtimeSaving = ref(false);
const deletingOvertimeId = ref(null);

const currentMonth = todayDateLocal().slice(0, 7);
const historyStartDate = ref(`${currentMonth}-01`);
const historyEndDate = ref(todayDateLocal());
const headcountHistory = ref([]);
const historyLoading = ref(false);
const historyError = ref("");
const historyTruncated = ref(false);
const loadedHistoryRange = ref({ start: "", end: "" });
const exportMonth = ref(currentMonth);
const exportingExcel = ref(false);
const userDisplayMap = ref({});
let userDisplayMapLoaded = false;

const overtimeSummary = computed(() => summarizeOvertimeByStaff(headcountHistory.value));

const loadedPeriodLabel = computed(() => {
  const { start, end } = loadedHistoryRange.value;
  if (!start || !end) return "Belum dimuat";
  return start === end ? formatDateId(start) : `${formatDateId(start)} – ${formatDateId(end)}`;
});

const codeDate = ref(todayDateLocal());
const codeShift = ref("morning");
const codeEmployeeId = ref("");
const codeEmployeeName = ref("");
const selectedSalesStaffId = ref("");
const salesStaffOptions = ref([]);
const salesSearchQuery = ref("");
const showSalesSuggestions = ref(false);
const codeNote = ref("");
const codeDataFilter = ref("");
const codeStartDate = ref(todayDateLocal());
const codeEndDate = ref(todayDateLocal());
const codeGenerating = ref(false);
const latePermissionCodesRaw = ref([]);
const deletingCodeId = ref(null);
const copyingCodeId = ref(null);

const latePermissionCodes = computed(() => {
  const keyword = codeDataFilter.value.trim().toUpperCase();
  if (!keyword) return latePermissionCodesRaw.value;

  return latePermissionCodesRaw.value.filter((row) => {
    const codeValue = String(row.code || row.id || "").toUpperCase();
    return codeValue.includes(keyword);
  });
});

const filteredSalesSuggestions = computed(() => {
  const keyword = salesSearchQuery.value.trim().toLowerCase();
  const list = salesStaffOptions.value;

  if (!keyword) return list.slice(0, 8);

  return list
    .filter((staff) => {
      const name = String(staff.name || "").toLowerCase();
      const employeeId = String(staff.employeeId || "").toLowerCase();
      return name.includes(keyword) || employeeId.includes(keyword);
    })
    .slice(0, 8);
});

const activeTab = ref("headcount");

let unsubLatePermissionCodes = null;
let historyRequestId = 0;

function showSwal(type, message) {
  const iconMap = {
    success: "success",
    warning: "warning",
    danger: "error",
    info: "info",
  };
  const titleMap = {
    success: "Berhasil",
    warning: "Perhatian",
    danger: "Gagal",
    info: "Informasi",
  };

  return Swal.fire({
    icon: iconMap[type] || "info",
    title: titleMap[type] || "Informasi",
    text: message,
    confirmButtonText: "OK",
  });
}

function formatDateId(dateStr) {
  if (!dateStr) return "";
  if (typeof dateStr === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return new Date(dateStr + "T00:00:00").toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }
  return dateStr;
}

function formatDateTimeId(value) {
  if (!value) return "-";

  let date = null;
  if (typeof value?.toDate === "function") {
    date = value.toDate();
  } else if (Number.isFinite(value?.seconds)) {
    date = new Date(value.seconds * 1000);
  } else {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) date = parsed;
  }

  if (!date) return "-";
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatCreatedBy(value) {
  return formatCreatedByLabel(value, userDisplayMap.value);
}

async function ensureUserDisplayMap() {
  if (userDisplayMapLoaded) return;
  try {
    userDisplayMap.value = await fetchFloorUserDisplayMap();
    userDisplayMapLoaded = true;
  } catch (_) {
    // Fallback strips legacy prefix without blocking history or export.
  }
}

async function loadHeadcountHistory() {
  if (!historyStartDate.value || !historyEndDate.value) {
    showSwal("warning", "Tanggal mulai dan tanggal akhir wajib diisi.");
    return;
  }

  const start = historyStartDate.value <= historyEndDate.value ? historyStartDate.value : historyEndDate.value;
  const end = historyStartDate.value <= historyEndDate.value ? historyEndDate.value : historyStartDate.value;
  historyStartDate.value = start;
  historyEndDate.value = end;

  const requestId = ++historyRequestId;
  historyLoading.value = true;
  historyError.value = "";

  try {
    const [rows] = await Promise.all([fetchManualOvertimeByDateRange(start, end), ensureUserDisplayMap()]);
    if (requestId !== historyRequestId) return;
    headcountHistory.value = rows;
    loadedHistoryRange.value = { start, end };
    historyTruncated.value = rows.length >= MANUAL_OVERTIME_QUERY_LIMIT;
  } catch (e) {
    if (requestId !== historyRequestId) return;
    headcountHistory.value = [];
    loadedHistoryRange.value = { start: "", end: "" };
    historyTruncated.value = false;
    historyError.value = e?.message || "Gagal memuat riwayat headcount.";
  } finally {
    if (requestId === historyRequestId) {
      historyLoading.value = false;
    }
  }
}

async function exportHeadcountExcel() {
  const range = getMonthDateRange(exportMonth.value);
  if (!range) {
    showSwal("warning", "Bulan export tidak valid.");
    return;
  }

  exportingExcel.value = true;
  try {
    const [rows] = await Promise.all([
      fetchManualOvertimeByDateRange(range.startDate, range.endDate),
      ensureUserDisplayMap(),
    ]);
    if (!rows.length) {
      showSwal("warning", "Belum ada data riwayat headcount pada bulan tersebut.");
      return;
    }

    const periodLabel = new Date(`${range.startDate}T00:00:00`).toLocaleDateString("id-ID", {
      month: "long",
      year: "numeric",
    });
    const XLSX = (await import("xlsx")).default || (await import("xlsx"));
    const wsData = [
      ["Riwayat Headcount"],
      ["Melati Gold Shop"],
      [`Periode: ${periodLabel}`],
      [],
      ["No", "Tanggal Input", "Tanggal Lembur", "Nama Staf", "Alasan", "Dibuat Oleh"],
      ...rows.map((row, idx) => [
        idx + 1,
        formatDateTimeId(row.createdAt),
        formatDateId(row.date),
        row.name || "-",
        row.reason || "Penambahan Headcount",
        formatCreatedBy(row.createdBy),
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Riwayat Headcount");
    XLSX.writeFile(wb, `riwayat-headcount-${exportMonth.value}.xlsx`);

    if (rows.length >= MANUAL_OVERTIME_QUERY_LIMIT) {
      showSwal(
        "warning",
        `File berhasil diunduh, tetapi data dibatasi ${MANUAL_OVERTIME_QUERY_LIMIT} baris terbaru.`,
      );
    }
  } catch (e) {
    showSwal("danger", `Gagal mengekspor riwayat headcount: ${e?.message || e}`);
  } finally {
    exportingExcel.value = false;
  }
}

async function saveManualOvertime() {
  const name = overtimeName.value.trim();
  const date = overtimeDate.value;
  const reason = overtimeReason.value.trim() || "Penambahan Headcount";
  const createdBy = auth.user?.uid || "";

  if (!date || !name) {
    showSwal("warning", "Tanggal dan nama staf wajib diisi.");
    return;
  }

  overtimeSaving.value = true;
  try {
    const newId = await addManualOvertimeEntry({
      date,
      name,
      reason,
      createdBy,
    });
    const { start, end } = loadedHistoryRange.value;
    if (start && date >= start && date <= end) {
      headcountHistory.value = sortManualOvertimeRows([
        { id: newId, date, name, reason, employeeId: "", createdBy, createdAt: new Date() },
        ...headcountHistory.value,
      ]);
    }
    overtimeName.value = "";
    overtimeReason.value = "Penambahan Headcount";
    showSwal("success", "Data lembur manual berhasil disimpan.");
  } catch (e) {
    showSwal("danger", `Gagal menyimpan data lembur manual: ${e.message}`);
  } finally {
    overtimeSaving.value = false;
  }
}

async function deleteManualOvertime(row) {
  if (!row?.id) return;

  const result = await Swal.fire({
    icon: "warning",
    title: "Hapus Data Lembur?",
    text: `Data lembur untuk ${row.name || "staf ini"} akan dihapus permanen.`,
    showCancelButton: true,
    confirmButtonText: "Ya, Hapus",
    cancelButtonText: "Batal",
    confirmButtonColor: "#d33",
    cancelButtonColor: "#6c757d",
  });

  if (!result.isConfirmed) return;

  deletingOvertimeId.value = row.id;
  try {
    await deleteManualOvertimeEntry(row.id);
    headcountHistory.value = headcountHistory.value.filter((item) => item.id !== row.id);
    await Swal.fire({
      icon: "success",
      title: "Berhasil",
      text: "Data lembur manual berhasil dihapus.",
      confirmButtonColor: "#198754",
    });
  } catch (e) {
    await Swal.fire({
      icon: "error",
      title: "Gagal",
      text: e.message || "Gagal menghapus data lembur manual.",
      confirmButtonColor: "#dc3545",
    });
  } finally {
    deletingOvertimeId.value = null;
  }
}

function subscribeLatePermissionCodes() {
  if (!codeStartDate.value || !codeEndDate.value) return;
  if (unsubLatePermissionCodes) unsubLatePermissionCodes();

  const start = codeStartDate.value <= codeEndDate.value ? codeStartDate.value : codeEndDate.value;
  const end = codeStartDate.value <= codeEndDate.value ? codeEndDate.value : codeStartDate.value;

  unsubLatePermissionCodes = subscribeLatePermissionCodesByDateRange(start, end, (rows) => {
    latePermissionCodesRaw.value = rows;
  });
}

async function loadSalesStaffOptions() {
  try {
    const employees = await fetchEmployees();
    salesStaffOptions.value = employees
      .filter((emp) => {
        const type = String(emp.type || "").toLowerCase();
        return type === "staff" || type === "ob";
      })
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "id"));
  } catch (e) {
    salesStaffOptions.value = [];
    showSwal("danger", `Gagal memuat data staff: ${e.message || e}`);
  }
}

function salesStaffLabel(staff) {
  return `${staff?.name || "-"} (${staff?.employeeId || "-"})`;
}

function selectSalesStaff(staff) {
  selectedSalesStaffId.value = staff?.id || "";
  showSalesSuggestions.value = false;
}

function handleSalesSearchInput() {
  showSalesSuggestions.value = true;
  const keyword = salesSearchQuery.value.trim();

  if (!keyword) {
    selectedSalesStaffId.value = "";
  }
}

function handleSalesSearchBlur() {
  setTimeout(() => {
    showSalesSuggestions.value = false;
  }, 120);
}

async function generateLateCode() {
  if (!codeDate.value) {
    showSwal("warning", "Tanggal kode verifikasi wajib diisi.");
    return;
  }
  if (!codeEmployeeId.value.trim()) {
    showSwal("warning", "ID Sales wajib diisi.");
    return;
  }

  codeGenerating.value = true;
  try {
    const code = await createLatePermissionCode({
      date: codeDate.value,
      shift: codeShift.value,
      employeeId: codeEmployeeId.value.trim(),
      employeeName: codeEmployeeName.value.trim(),
      note: codeNote.value.trim(),
      createdBy: auth.user?.uid || "",
    });

    await Swal.fire({
      icon: "success",
      title: "Kode Berhasil Dibuat",
      html: `
        <div class="small text-muted mb-1">Simpan kode ini untuk staf terkait:</div>
        <div class="fw-bold fs-4" style="letter-spacing:1px;">${code}</div>
        <div class="small text-muted mt-2">Tanggal: ${formatDateId(codeDate.value)} | Shift: ${codeShift.value === "afternoon" ? "Shift Sore" : "Shift Pagi"}</div>
      `,
      confirmButtonText: "OK",
    });
  } catch (e) {
    showSwal("danger", `Gagal membuat kode verifikasi: ${e.message}`);
  } finally {
    codeGenerating.value = false;
  }
}

async function copyVerificationCode(row) {
  const codeValue = String(row?.code || row?.id || "").trim();
  if (!codeValue) {
    showSwal("warning", "Kode tidak tersedia untuk disalin.");
    return;
  }

  copyingCodeId.value = row.id;
  try {
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(codeValue);
    } else {
      const textArea = document.createElement("textarea");
      textArea.value = codeValue;
      textArea.setAttribute("readonly", "");
      textArea.style.position = "absolute";
      textArea.style.left = "-9999px";
      document.body.appendChild(textArea);
      textArea.select();
      document.execCommand("copy");
      document.body.removeChild(textArea);
    }

    showSwal("success", `Kode ${codeValue} berhasil disalin.`);
  } catch (e) {
    showSwal("danger", `Gagal menyalin kode: ${e.message || e}`);
  } finally {
    copyingCodeId.value = null;
  }
}

async function deleteLateCode(row) {
  if (!row?.id) return;

  const result = await Swal.fire({
    icon: "warning",
    title: "Hapus Kode Verifikasi?",
    text: `Kode ${row.code || row.id} akan dihapus permanen.`,
    showCancelButton: true,
    confirmButtonText: "Ya, Hapus",
    cancelButtonText: "Batal",
    confirmButtonColor: "#d33",
    cancelButtonColor: "#6c757d",
  });

  if (!result.isConfirmed) return;

  deletingCodeId.value = row.id;
  try {
    await deleteLatePermissionCode(row.id);
    await Swal.fire({
      icon: "success",
      title: "Berhasil",
      text: "Kode verifikasi berhasil dihapus.",
      confirmButtonColor: "#198754",
    });
  } catch (e) {
    await Swal.fire({
      icon: "error",
      title: "Gagal",
      text: e.message || "Gagal menghapus kode verifikasi.",
      confirmButtonColor: "#dc3545",
    });
  } finally {
    deletingCodeId.value = null;
  }
}

watch(selectedSalesStaffId, (staffId) => {
  if (!staffId) {
    codeEmployeeId.value = "";
    codeEmployeeName.value = "";
    salesSearchQuery.value = "";
    return;
  }

  const selected = salesStaffOptions.value.find((item) => item.id === staffId);
  codeEmployeeId.value = String(selected?.employeeId || "").trim();
  codeEmployeeName.value = String(selected?.name || "").trim();
  salesSearchQuery.value = salesStaffLabel(selected);
});

watch([codeStartDate, codeEndDate], () => {
  subscribeLatePermissionCodes();
});

onMounted(() => {
  subscribeLatePermissionCodes();
  loadSalesStaffOptions();
});

onUnmounted(() => {
  unsubLatePermissionCodes?.();
});
</script>

<style scoped>
.btn-xs {
  padding: 0.2rem 0.45rem;
  font-size: 0.75rem;
  line-height: 1.2;
}

.sales-suggestion-list {
  max-height: 220px;
  overflow-y: auto;
  z-index: 20;
}

.headcount-summary-card {
  position: sticky;
  top: 1rem;
  display: grid;
  gap: 0.9rem;
  padding: 1rem;
  border-radius: 12px;
  border: 1px solid #e6e8f0;
  background: #ffffff;
  box-shadow:
    0 1px 2px rgba(16, 24, 40, 0.04),
    0 8px 24px -12px rgba(16, 24, 40, 0.12);
}

.headcount-summary-header {
  display: grid;
  gap: 0.15rem;
}

.headcount-summary-title {
  font-size: 0.92rem;
  font-weight: 700;
  color: #1f2430;
  letter-spacing: -0.01em;
}

.headcount-summary-period {
  font-size: 0.74rem;
  color: #5c6475;
}

.headcount-kpis {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
}

.headcount-kpi {
  display: grid;
  padding: 0.55rem 0.7rem;
  border-radius: 9px;
  background: #f5f7fc;
  background: color-mix(in oklab, var(--theme-tampilkan-end, #4361ee) 7%, #ffffff);
}

.headcount-kpi-value {
  font-size: 1.25rem;
  font-weight: 700;
  line-height: 1.15;
  color: #1f2430;
  font-variant-numeric: tabular-nums;
}

.headcount-kpi-label {
  font-size: 0.72rem;
  color: #5c6475;
}

.headcount-summary-empty {
  font-size: 0.8rem;
  color: #5c6475;
  text-align: center;
  padding-block: 1.25rem;
}

.headcount-bars {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.7rem;
  max-block-size: 360px;
  overflow-y: auto;
  overflow-x: hidden;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.headcount-bar-item {
  display: grid;
  gap: 0.3rem;
  min-inline-size: 0;
  padding: 0.35rem 0.4rem;
  border-radius: 8px;
  transition: background-color 0.15s ease;
}

.headcount-bar-item:hover {
  background: #f5f7fc;
}

.headcount-bar-meta {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-inline-size: 0;
}

.headcount-rank {
  flex: 0 0 1.35rem;
  block-size: 1.35rem;
  display: grid;
  place-items: center;
  border-radius: 6px;
  font-size: 0.7rem;
  font-weight: 700;
  color: #495057;
  background: #eef0f5;
  font-variant-numeric: tabular-nums;
}

.headcount-rank.is-top {
  color: #ffffff;
  background: var(--theme-tampilkan-start, #3f37c9);
}

.headcount-staff-name {
  flex: 1 1 auto;
  min-inline-size: 0;
  font-size: 0.82rem;
  font-weight: 600;
  color: #1f2430;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.headcount-staff-count {
  flex: 0 0 auto;
  font-size: 0.8rem;
  font-weight: 700;
  color: #1f2430;
  font-variant-numeric: tabular-nums;
}

.headcount-staff-share {
  font-size: 0.72rem;
  font-weight: 500;
  color: #5c6475;
  margin-inline-start: 0.25rem;
}

.headcount-bar-track {
  inline-size: 100%;
  block-size: 8px;
  border-radius: 999px;
  background: #edf0f7;
  background: color-mix(in oklab, var(--theme-tampilkan-end, #4361ee) 11%, #f8f9fc);
}

.headcount-bar-fill {
  block-size: 100%;
  border-radius: 999px;
  background: #6f86f3;
  background: color-mix(in oklab, var(--theme-tampilkan-end, #4361ee) 70%, #ffffff);
  transform-origin: left center;
  animation: headcount-bar-grow 0.35s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.headcount-bar-fill.is-top {
  background: linear-gradient(90deg, var(--theme-tampilkan-start, #3f37c9), var(--theme-tampilkan-end, #4361ee));
}

@keyframes headcount-bar-grow {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .headcount-bar-fill {
    animation: none;
  }
}

@media (max-width: 767.98px) {
  .headcount-summary-card {
    position: static;
  }
}

@media (max-width: 767.98px) {
  .page-header {
    margin-bottom: 0.75rem;
  }

  .page-header h1 {
    font-size: 1.15rem;
    margin-bottom: 0.35rem;
  }

  .page-header .breadcrumb {
    margin-bottom: 0;
    font-size: 0.76rem;
  }

  .absensi-tabs {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    width: 100%;
    max-width: 100%;
    gap: 0.4rem;
    border-bottom: 0;
    margin: 0;
    padding: 0;
  }

  .absensi-tabs.card-header-tabs {
    margin-bottom: 0;
  }

  .absensi-tabs .nav-item {
    width: 100%;
  }

  .absensi-tabs .nav-link {
    width: 100%;
    border-radius: 0.45rem;
    text-align: center;
    font-size: 0.8rem;
    padding: 0.5rem 0.4rem;
    border: 1px solid var(--bs-border-color);
    margin-bottom: 0;
    white-space: normal;
    line-height: 1.2;
  }

  .card-body {
    padding: 0.85rem;
  }

  .form-label {
    font-size: 0.72rem;
  }

  .form-control-sm,
  .form-select-sm,
  .btn-sm {
    min-height: 2rem;
    font-size: 0.8rem;
  }

  .table-responsive {
    margin-left: -0.2rem;
    margin-right: -0.2rem;
  }

  .table {
    font-size: 0.78rem;
  }

  .table th,
  .table td {
    white-space: nowrap;
    vertical-align: middle;
  }

  .btn-xs {
    padding: 0.18rem 0.4rem;
    font-size: 0.72rem;
  }
}
</style>
