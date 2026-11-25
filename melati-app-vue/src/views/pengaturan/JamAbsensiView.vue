<template>
  <div class="page-content">
    <div class="page-header mb-4">
      <div class="d-flex align-items-center justify-content-between flex-wrap gap-2">
        <div>
          <h1 class="h3 fw-bold text-slate-900 mb-1">
            <i class="bi bi-alarm me-2 text-primary"></i>
            Setting Jam Absensi
          </h1>
          <p class="text-muted small mb-0">Kelola batas waktu toleransi keterlambatan dan kebijakan verifikasi biometrik wajah.</p>
        </div>
        <nav aria-label="breadcrumb">
          <ol class="breadcrumb mb-0">
            <li class="breadcrumb-item"><router-link to="/dashboard">Home</router-link></li>
            <li class="breadcrumb-item"><router-link to="/pengaturan/users">Pengaturan</router-link></li>
            <li class="breadcrumb-item active" aria-current="page">Jam Absensi</li>
          </ol>
        </nav>
      </div>
    </div>

    <div class="content-wrapper">
      <div class="card settings-surface border-0 shadow-sm">
        <div class="card-body p-4 p-lg-5">
          <div v-if="loading" class="text-center py-5">
            <div class="spinner-border text-primary" role="status"></div>
            <p class="text-muted small mt-2 mb-0">Memuat konfigurasi absensi...</p>
          </div>

          <template v-else>
            <!-- SECTION 1: BATAS TOLERANSI JAM MASUK -->
            <section class="settings-section mb-5">
              <div class="section-title-wrap mb-4">
                <div class="d-flex align-items-center gap-2 mb-1">
                  <span class="section-icon-badge">
                    <i class="fas fa-clock text-primary"></i>
                  </span>
                  <h5 class="fw-bold mb-0 text-slate-900">Batas Toleransi Keterlambatan</h5>
                </div>
                <p class="text-muted small mb-0 ps-icon-offset">
                  Tentukan batas jam maksimal scan masuk sebelum karyawan dihitung terlambat untuk masing-masing shift.
                </p>
              </div>

              <div class="row g-4">
                <!-- Card Staff -->
                <div class="col-lg-6 col-12">
                  <div class="role-schedule-card h-100">
                    <div class="role-header d-flex align-items-center justify-content-between">
                      <div class="d-flex align-items-center gap-2">
                        <span class="role-badge role-badge-staff">
                          <i class="fas fa-user-tie me-1"></i> Staff
                        </span>
                      </div>
                      <span class="badge bg-light text-secondary border">2 Shift Aktif</span>
                    </div>

                    <div class="role-body p-3 p-md-4">
                      <div class="row g-3">
                        <div class="col-sm-6 col-12">
                          <div class="shift-time-box">
                            <div class="shift-label">
                              <i class="fas fa-sun text-warning me-1"></i>
                              <span>Shift Pagi</span>
                            </div>
                            <div class="time-input-wrap">
                              <input
                                v-model="form.staff.morning"
                                type="time"
                                class="form-control time-input"
                                @keydown.enter.prevent="save"
                              />
                            </div>
                            <div class="reference-time">
                              <i class="fas fa-bullseye me-1 text-muted"></i>
                              <span>Jam Acuan: <strong>08:45</strong></span>
                            </div>
                          </div>
                        </div>

                        <div class="col-sm-6 col-12">
                          <div class="shift-time-box">
                            <div class="shift-label">
                              <i class="fas fa-moon text-info me-1"></i>
                              <span>Shift Sore</span>
                            </div>
                            <div class="time-input-wrap">
                              <input
                                v-model="form.staff.afternoon"
                                type="time"
                                class="form-control time-input"
                                @keydown.enter.prevent="save"
                              />
                            </div>
                            <div class="reference-time">
                              <i class="fas fa-bullseye me-1 text-muted"></i>
                              <span>Jam Acuan: <strong>14:20</strong></span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <!-- Card Office Boy -->
                <div class="col-lg-6 col-12">
                  <div class="role-schedule-card h-100">
                    <div class="role-header d-flex align-items-center justify-content-between">
                      <div class="d-flex align-items-center gap-2">
                        <span class="role-badge role-badge-ob">
                          <i class="fas fa-broom me-1"></i> Office Boy
                        </span>
                      </div>
                      <span class="badge bg-light text-secondary border">2 Shift Aktif</span>
                    </div>

                    <div class="role-body p-3 p-md-4">
                      <div class="row g-3">
                        <div class="col-sm-6 col-12">
                          <div class="shift-time-box">
                            <div class="shift-label">
                              <i class="fas fa-sun text-warning me-1"></i>
                              <span>Shift Pagi</span>
                            </div>
                            <div class="time-input-wrap">
                              <input
                                v-model="form.ob.morning"
                                type="time"
                                class="form-control time-input"
                                @keydown.enter.prevent="save"
                              />
                            </div>
                            <div class="reference-time">
                              <i class="fas fa-bullseye me-1 text-muted"></i>
                              <span>Jam Acuan: <strong>07:30</strong></span>
                            </div>
                          </div>
                        </div>

                        <div class="col-sm-6 col-12">
                          <div class="shift-time-box">
                            <div class="shift-label">
                              <i class="fas fa-moon text-info me-1"></i>
                              <span>Shift Sore</span>
                            </div>
                            <div class="time-input-wrap">
                              <input
                                v-model="form.ob.afternoon"
                                type="time"
                                class="form-control time-input"
                                @keydown.enter.prevent="save"
                              />
                            </div>
                            <div class="reference-time">
                              <i class="fas fa-bullseye me-1 text-muted"></i>
                              <span>Jam Acuan: <strong>13:45</strong></span>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- SECTION 2: VERIFIKASI WAJAH -->
            <section class="settings-section pt-4 border-top">
              <div class="section-title-wrap mb-4">
                <div class="d-flex align-items-center gap-2 mb-1">
                  <span class="section-icon-badge">
                    <i class="fas fa-shield-alt text-primary"></i>
                  </span>
                  <h5 class="fw-bold mb-0 text-slate-900">Kebijakan Verifikasi Wajah</h5>
                </div>
                <p class="text-muted small mb-0 ps-icon-offset">
                  Validasi biometrik wajah untuk mencegah kecurangan dan memastikan karyawan hadir secara fisik di depan scanner.
                </p>
              </div>

              <!-- 3 Kolom Biometrik Wajah -->
              <div class="row g-3 g-xl-4 mb-4">
                <!-- Kolom 1: Master Biometrik Wajah -->
                <div class="col-lg-4 col-12">
                  <div class="settings-subcard h-100 d-flex flex-column justify-content-between">
                    <div>
                      <div class="d-flex align-items-center justify-content-between mb-3">
                        <div class="d-flex align-items-center gap-2">
                          <span class="subcard-icon-badge" :class="{ active: form.faceVerification.enabled }">
                            <i class="fas fa-camera"></i>
                          </span>
                          <div>
                            <h6 class="fw-bold text-slate-900 mb-0">Master Biometrik</h6>
                            <span class="text-muted text-xs">Kontrol sistem absensi</span>
                          </div>
                        </div>
                        <div class="form-check form-switch p-0 m-0">
                          <input
                            v-model="form.faceVerification.enabled"
                            class="form-check-input custom-switch m-0"
                            type="checkbox"
                            role="switch"
                            @change="onMasterToggleChange"
                          />
                        </div>
                      </div>

                      <div class="status-summary-box p-3 rounded-2 mb-3" :class="form.faceVerification.enabled ? 'status-box-active' : 'status-box-inactive'">
                        <div class="d-flex align-items-center justify-content-between mb-2">
                          <span class="status-indicator-label text-xs fw-semibold text-slate-700">Status Sistem</span>
                          <span v-if="form.faceVerification.enabled" class="status-pill status-pill-active">
                            <span class="pulse-dot"></span> Aktif
                          </span>
                          <span v-else class="status-pill status-pill-inactive">
                            Nonaktif
                          </span>
                        </div>
                        <p class="small mb-0 text-slate-600 leading-relaxed">
                          {{ form.faceVerification.enabled 
                              ? 'Pemeriksaan biometrik wajah berjalan otomatis pada scanner toko.' 
                              : 'Verifikasi wajah dinonaktifkan. Seluruh absensi diproses langsung via barcode.' }}
                        </p>
                      </div>

                      <div class="specs-list small text-slate-600">
                        <div class="d-flex align-items-center gap-2 mb-2">
                          <i class="fas fa-check-circle text-xs" :class="form.faceVerification.enabled ? 'text-success' : 'text-slate-300'"></i>
                          <span>Sinkronisasi otomatis real-time</span>
                        </div>
                        <div class="d-flex align-items-center gap-2 mb-2">
                          <i class="fas fa-check-circle text-xs" :class="form.faceVerification.enabled ? 'text-success' : 'text-slate-300'"></i>
                          <span>Deteksi wajah & anti-titip absen</span>
                        </div>
                        <div class="d-flex align-items-center gap-2">
                          <i class="fas fa-check-circle text-xs" :class="form.faceVerification.enabled ? 'text-success' : 'text-slate-300'"></i>
                          <span>Kamera otomatis di scanner presensi</span>
                        </div>
                      </div>
                    </div>

                    <div class="subcard-footer pt-3 mt-3 border-top text-xs text-muted">
                      <i class="fas fa-info-circle me-1"></i>
                      <span>Nonaktifkan hanya jika kamera scanner mengalami kendala.</span>
                    </div>
                  </div>
                </div>

                <!-- Kolom 2: Jadwal Wajib Verifikasi Wajah -->
                <div class="col-lg-4 col-12">
                  <div class="settings-subcard h-100 d-flex flex-column justify-content-between" :class="{ 'is-disabled': !form.faceVerification.enabled }">
                    <div>
                      <div class="d-flex align-items-center justify-content-between mb-3">
                        <div class="d-flex align-items-center gap-2">
                          <span class="subcard-icon-badge">
                            <i class="fas fa-calendar-check text-primary"></i>
                          </span>
                          <div>
                            <h6 class="fw-bold text-slate-900 mb-0">Jadwal Shift Wajib</h6>
                            <span class="text-muted text-xs">Pilih shift aktivasi kamera</span>
                          </div>
                        </div>
                        <span class="badge bg-slate-100 text-slate-700 border text-xs">
                          {{ activeRulesCount }} Shift Aktif
                        </span>
                      </div>

                      <div class="rules-container">
                        <!-- Scan Masuk Group -->
                        <div class="rule-block mb-3">
                          <div class="d-flex align-items-center justify-content-between mb-1">
                            <span class="scan-type-pill scan-type-in">
                              <i class="fas fa-sign-in-alt me-1"></i> Scan Masuk
                            </span>
                            <span class="text-muted text-xs">Kedatangan</span>
                          </div>
                          <div class="row g-2 mt-1">
                            <div class="col-6">
                              <label class="toggle-card" :class="{ selected: form.faceVerification.rules.checkIn.morning && form.faceVerification.enabled }">
                                <input
                                  v-model="form.faceVerification.rules.checkIn.morning"
                                  type="checkbox"
                                  class="d-none"
                                  :disabled="!form.faceVerification.enabled"
                                />
                                <div class="toggle-card-content">
                                  <div class="d-flex align-items-center justify-content-between mb-1">
                                    <span class="fw-semibold small text-slate-800">Pagi</span>
                                    <i class="fas" :class="form.faceVerification.rules.checkIn.morning && form.faceVerification.enabled ? 'fa-check-circle text-success' : 'fa-circle text-muted'"></i>
                                  </div>
                                  <span class="toggle-status-text">{{ form.faceVerification.rules.checkIn.morning && form.faceVerification.enabled ? 'Wajib Wajah' : 'Bypass' }}</span>
                                </div>
                              </label>
                            </div>
                            <div class="col-6">
                              <label class="toggle-card" :class="{ selected: form.faceVerification.rules.checkIn.afternoon && form.faceVerification.enabled }">
                                <input
                                  v-model="form.faceVerification.rules.checkIn.afternoon"
                                  type="checkbox"
                                  class="d-none"
                                  :disabled="!form.faceVerification.enabled"
                                />
                                <div class="toggle-card-content">
                                  <div class="d-flex align-items-center justify-content-between mb-1">
                                    <span class="fw-semibold small text-slate-800">Sore</span>
                                    <i class="fas" :class="form.faceVerification.rules.checkIn.afternoon && form.faceVerification.enabled ? 'fa-check-circle text-success' : 'fa-circle text-muted'"></i>
                                  </div>
                                  <span class="toggle-status-text">{{ form.faceVerification.rules.checkIn.afternoon && form.faceVerification.enabled ? 'Wajib Wajah' : 'Bypass' }}</span>
                                </div>
                              </label>
                            </div>
                          </div>
                        </div>

                        <!-- Scan Pulang Group -->
                        <div class="rule-block">
                          <div class="d-flex align-items-center justify-content-between mb-1">
                            <span class="scan-type-pill scan-type-out">
                              <i class="fas fa-sign-out-alt me-1"></i> Scan Pulang
                            </span>
                            <span class="text-muted text-xs">Kepulangan</span>
                          </div>
                          <div class="row g-2 mt-1">
                            <div class="col-6">
                              <label class="toggle-card" :class="{ selected: form.faceVerification.rules.checkOut.morning && form.faceVerification.enabled }">
                                <input
                                  v-model="form.faceVerification.rules.checkOut.morning"
                                  type="checkbox"
                                  class="d-none"
                                  :disabled="!form.faceVerification.enabled"
                                />
                                <div class="toggle-card-content">
                                  <div class="d-flex align-items-center justify-content-between mb-1">
                                    <span class="fw-semibold small text-slate-800">Pagi</span>
                                    <i class="fas" :class="form.faceVerification.rules.checkOut.morning && form.faceVerification.enabled ? 'fa-check-circle text-success' : 'fa-circle text-muted'"></i>
                                  </div>
                                  <span class="toggle-status-text">{{ form.faceVerification.rules.checkOut.morning && form.faceVerification.enabled ? 'Wajib Wajah' : 'Bypass' }}</span>
                                </div>
                              </label>
                            </div>
                            <div class="col-6">
                              <label class="toggle-card" :class="{ selected: form.faceVerification.rules.checkOut.afternoon && form.faceVerification.enabled }">
                                <input
                                  v-model="form.faceVerification.rules.checkOut.afternoon"
                                  type="checkbox"
                                  class="d-none"
                                  :disabled="!form.faceVerification.enabled"
                                />
                                <div class="toggle-card-content">
                                  <div class="d-flex align-items-center justify-content-between mb-1">
                                    <span class="fw-semibold small text-slate-800">Sore</span>
                                    <i class="fas" :class="form.faceVerification.rules.checkOut.afternoon && form.faceVerification.enabled ? 'fa-check-circle text-success' : 'fa-circle text-muted'"></i>
                                  </div>
                                  <span class="toggle-status-text">{{ form.faceVerification.rules.checkOut.afternoon && form.faceVerification.enabled ? 'Wajib Wajah' : 'Bypass' }}</span>
                                </div>
                              </label>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div class="subcard-footer pt-3 mt-3 border-top text-xs text-muted">
                      <i class="fas fa-lightbulb text-warning me-1"></i>
                      <span>Rekomendasi toko: minimal aktif <strong>Scan Masuk Pagi</strong>.</span>
                    </div>
                  </div>
                </div>

                <!-- Kolom 3: Tingkat Kemiripan Wajah -->
                <div class="col-lg-4 col-12">
                  <div class="settings-subcard h-100 d-flex flex-column justify-content-between" :class="{ 'is-disabled': !form.faceVerification.enabled }">
                    <div>
                      <div class="d-flex align-items-center justify-content-between mb-3">
                        <div class="d-flex align-items-center gap-2">
                          <span class="subcard-icon-badge">
                            <i class="fas fa-bullseye text-primary"></i>
                          </span>
                          <div>
                            <h6 class="fw-bold text-slate-900 mb-0">Tingkat Kemiripan</h6>
                            <span class="text-muted text-xs">Ambang batas biometrik</span>
                          </div>
                        </div>
                        <span class="threshold-pill" :class="form.faceVerification.enabled ? thresholdBadgeClass : 'pill-disabled'">
                          {{ form.faceVerification.similarityThreshold }}%
                        </span>
                      </div>

                      <div class="slider-wrapper my-3">
                        <input
                          v-model.number="form.faceVerification.similarityThreshold"
                          type="range"
                          class="form-range custom-range"
                          min="40"
                          max="80"
                          step="1"
                          :disabled="!form.faceVerification.enabled"
                        />
                        <div class="slider-labels d-flex justify-content-between mt-1">
                          <span class="slider-mark">40% <small>(Longgar)</small></span>
                          <span class="slider-mark slider-mark-rec">55% - 60% <small>(Ideal)</small></span>
                          <span class="slider-mark">80% <small>(Ketat)</small></span>
                        </div>
                      </div>

                      <div class="threshold-desc-box p-3 rounded-2 mt-3">
                        <div class="d-flex align-items-start gap-2">
                          <i :class="form.faceVerification.enabled ? thresholdIconClass : 'fas fa-info-circle text-muted'" class="mt-1"></i>
                          <p class="small mb-0 text-slate-700 leading-relaxed">
                            {{ form.faceVerification.enabled ? thresholdDescription : 'Aktifkan Master Biometrik untuk mengatur toleransi kemiripan wajah.' }}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div class="subcard-footer pt-3 mt-3 border-top text-xs text-muted">
                      <i class="fas fa-shield-alt text-primary me-1"></i>
                      <span>Standar akurasi 1:1 mencegah salah verifikasi antar staf.</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <!-- ACTION FOOTER -->
            <div class="action-footer mt-5 pt-4 border-top d-flex align-items-center justify-content-between flex-wrap gap-3">
              <button
                type="button"
                class="btn btn-secondary-subtle px-3 py-2"
                :disabled="saving"
                @click="resetToDefault"
              >
                <i class="fas fa-undo-alt me-2"></i>
                Reset ke Default
              </button>

              <button
                type="button"
                class="btn btn-primary-dark px-4 py-2 shadow-sm"
                :disabled="saving"
                @click="save"
              >
                <span v-if="saving" class="spinner-border spinner-border-sm me-2"></span>
                <i v-else class="fas fa-check-circle me-2"></i>
                Simpan Pengaturan
              </button>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- SAVING OVERLAY -->
    <div class="loading-overlay" :class="{ active: saving }">
      <div class="text-center">
        <div class="spinner-border text-primary" role="status" style="width: 2.5rem; height: 2.5rem">
          <span class="visually-hidden">Loading...</span>
        </div>
        <p class="mt-3 text-slate-800 fw-medium mb-0">Menyimpan konfigurasi...</p>
      </div>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref, computed, onMounted, onBeforeUnmount } from "vue";
import Swal from "sweetalert2";
import { useAlert } from "@/composables/useAlert";
import {
  ensureAttendanceSettings,
  fetchAttendanceSettings,
  saveAttendanceSettings,
  subscribeAttendanceSettings,
} from "@/services/absensi-service";

const { error: showError } = useAlert();

const DEFAULT_SETTINGS = {
  staff: { morning: "09:00", afternoon: "14:21" },
  ob: { morning: "07:31", afternoon: "13:46" },
  faceVerification: {
    enabled: true,
    similarityThreshold: 55,
    rules: {
      checkIn: { morning: true, afternoon: false },
      checkOut: { morning: false, afternoon: false },
    },
  },
};

const loading = ref(true);
const saving = ref(false);
const form = reactive(structuredClone(DEFAULT_SETTINGS));

const thresholdBadgeClass = computed(() => {
  const val = Number(form.faceVerification?.similarityThreshold) || 55;
  if (val < 50) return "pill-warning";
  if (val <= 65) return "pill-success";
  return "pill-info";
});

const thresholdIconClass = computed(() => {
  const val = Number(form.faceVerification?.similarityThreshold) || 55;
  if (val < 50) return "fas fa-exclamation-triangle text-warning";
  if (val <= 65) return "fas fa-check-circle text-success";
  return "fas fa-shield-alt text-primary";
});

const thresholdDescription = computed(() => {
  const val = Number(form.faceVerification?.similarityThreshold) || 55;
  if (val < 50) {
    return "Toleransi tinggi (longgar): Deteksi cepat, tetapi berisiko meloloskan orang lain jika ada kemiripan struktur wajah.";
  }
  if (val <= 65) {
    return "Toleransi ideal (seimbang): Akurasi optimal untuk toko. Efektif mencegah salah verifikasi dan tetap nyaman bagi staf.";
  }
  return "Sangat ketat: Keamanan biometrik maksimal, namun memerlukan pencahayaan stabil dan posisi wajah tegak tepat di depan kamera.";
});

const activeRulesCount = computed(() => {
  if (!form.faceVerification?.enabled) return 0;
  let count = 0;
  if (form.faceVerification?.rules?.checkIn?.morning) count++;
  if (form.faceVerification?.rules?.checkIn?.afternoon) count++;
  if (form.faceVerification?.rules?.checkOut?.morning) count++;
  if (form.faceVerification?.rules?.checkOut?.afternoon) count++;
  return count;
});

let unsubscribeSettings = null;

function applySettings(payload = {}) {
  const s = {
    ...DEFAULT_SETTINGS,
    ...payload,
    staff: { ...DEFAULT_SETTINGS.staff, ...(payload.staff || {}) },
    ob: { ...DEFAULT_SETTINGS.ob, ...(payload.ob || {}) },
    faceVerification: {
      ...DEFAULT_SETTINGS.faceVerification,
      ...(payload.faceVerification || {}),
      rules: {
        ...DEFAULT_SETTINGS.faceVerification.rules,
        ...(payload.faceVerification?.rules || {}),
        checkIn: {
          ...DEFAULT_SETTINGS.faceVerification.rules.checkIn,
          ...(payload.faceVerification?.rules?.checkIn || {}),
        },
        checkOut: {
          ...DEFAULT_SETTINGS.faceVerification.rules.checkOut,
          ...(payload.faceVerification?.rules?.checkOut || {}),
        },
      },
    },
  };

  form.staff.morning = s.staff.morning;
  form.staff.afternoon = s.staff.afternoon;
  form.ob.morning = s.ob.morning;
  form.ob.afternoon = s.ob.afternoon;
  form.faceVerification.enabled = !!s.faceVerification.enabled;
  form.faceVerification.similarityThreshold = Number(s.faceVerification.similarityThreshold) || 55;
  form.faceVerification.rules.checkIn.morning = !!s.faceVerification.rules.checkIn.morning;
  form.faceVerification.rules.checkIn.afternoon = !!s.faceVerification.rules.checkIn.afternoon;
  form.faceVerification.rules.checkOut.morning = !!s.faceVerification.rules.checkOut.morning;
  form.faceVerification.rules.checkOut.afternoon = !!s.faceVerification.rules.checkOut.afternoon;
}

function timeToMinutes(timeValue) {
  const [h, m] = String(timeValue || "")
    .split(":")
    .map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return null;
  return h * 60 + m;
}

function validateInputs() {
  const required = [form.staff.morning, form.staff.afternoon, form.ob.morning, form.ob.afternoon];
  if (required.some((v) => !v)) {
    Swal.fire({
      icon: "warning",
      title: "Input Tidak Lengkap",
      text: "Semua field waktu harus diisi!",
    });
    return false;
  }

  const staffMorning = timeToMinutes(form.staff.morning);
  const staffAfternoon = timeToMinutes(form.staff.afternoon);
  const obMorning = timeToMinutes(form.ob.morning);
  const obAfternoon = timeToMinutes(form.ob.afternoon);

  if (staffAfternoon <= staffMorning) {
    Swal.fire({
      icon: "warning",
      title: "Waktu Tidak Valid",
      text: "Jam shift sore Staff harus lebih besar dari shift pagi!",
    });
    return false;
  }

  if (obAfternoon <= obMorning) {
    Swal.fire({
      icon: "warning",
      title: "Waktu Tidak Valid",
      text: "Jam shift sore OB harus lebih besar dari shift pagi!",
    });
    return false;
  }

  return true;
}

function buildFaceVerificationSummary(faceVerification) {
  if (!faceVerification.enabled) {
    return '<p class="text-danger"><i class="fas fa-times-circle"></i> <strong>NONAKTIF</strong> - Semua absensi tanpa verifikasi wajah</p>';
  }

  const activeRules = [];
  if (faceVerification.rules.checkIn.morning)
    activeRules.push('<li><i class="fas fa-check text-success"></i> Scan Masuk - Shift Pagi</li>');
  if (faceVerification.rules.checkIn.afternoon)
    activeRules.push('<li><i class="fas fa-check text-success"></i> Scan Masuk - Shift Sore</li>');
  if (faceVerification.rules.checkOut.morning)
    activeRules.push('<li><i class="fas fa-check text-success"></i> Scan Pulang - Shift Pagi</li>');
  if (faceVerification.rules.checkOut.afternoon)
    activeRules.push('<li><i class="fas fa-check text-success"></i> Scan Pulang - Shift Sore</li>');

  activeRules.push(
    `<li><i class="fas fa-bullseye text-primary"></i> Standar Kemiripan: <strong>${faceVerification.similarityThreshold || 55}%</strong></li>`
  );

  if (!activeRules.length) {
    return '<p class="text-warning"><i class="fas fa-exclamation-circle"></i> <strong>AKTIF</strong> tapi tidak ada rule yang dicentang</p>';
  }

  return `
    <p class="text-success mb-2"><i class="fas fa-check-circle"></i> <strong>AKTIF</strong> untuk:</p>
    <ul class="mb-0">${activeRules.join("")}</ul>
  `;
}

function buildPayload(updatedBy = "Admin") {
  const now = new Date().toISOString();
  return {
    staff: {
      morning: form.staff.morning,
      afternoon: form.staff.afternoon,
    },
    ob: {
      morning: form.ob.morning,
      afternoon: form.ob.afternoon,
    },
    faceVerification: {
      enabled: form.faceVerification.enabled,
      similarityThreshold: Number(form.faceVerification.similarityThreshold) || 55,
      rules: {
        checkIn: {
          morning: form.faceVerification.rules.checkIn.morning,
          afternoon: form.faceVerification.rules.checkIn.afternoon,
        },
        checkOut: {
          morning: form.faceVerification.rules.checkOut.morning,
          afternoon: form.faceVerification.rules.checkOut.afternoon,
        },
      },
      lastUpdated: now,
      updatedBy,
    },
    lastUpdated: now,
    updatedBy,
  };
}

async function onMasterToggleChange(event) {
  if (event.target.checked) return;
  const result = await Swal.fire({
    icon: "warning",
    title: "Nonaktifkan Verifikasi Wajah?",
    text: "Semua absensi akan diproses TANPA verifikasi wajah. Anda yakin?",
    showCancelButton: true,
    confirmButtonText: "Ya, Nonaktifkan",
    cancelButtonText: "Batal",
    confirmButtonColor: "#dc3545",
  });
  if (!result.isConfirmed) {
    form.faceVerification.enabled = true;
  }
}

async function save() {
  if (saving.value || !validateInputs()) return;
  saving.value = true;
  const payload = buildPayload("Admin");

  try {
    await saveAttendanceSettings(payload);
    // Stop overlay before showing success modal to avoid blocking SweetAlert.
    saving.value = false;
    const fvSummary = buildFaceVerificationSummary(payload.faceVerification);
    await Swal.fire({
      icon: "success",
      title: "Berhasil!",
      html: `
        <div class="text-start">
          <p><strong>Pengaturan telah disimpan:</strong></p>
          <h6 class="mt-3 mb-2">Jam Absensi:</h6>
          <ul style="list-style: none; padding-left: 0;">
            <li><i class="fas fa-user text-primary"></i> Staff Pagi: <strong>${payload.staff.morning}</strong></li>
            <li><i class="fas fa-user text-primary"></i> Staff Sore: <strong>${payload.staff.afternoon}</strong></li>
            <li><i class="fas fa-broom text-info"></i> OB Pagi: <strong>${payload.ob.morning}</strong></li>
            <li><i class="fas fa-broom text-info"></i> OB Sore: <strong>${payload.ob.afternoon}</strong></li>
          </ul>
          <h6 class="mt-3 mb-2">Verifikasi Wajah:</h6>
          ${fvSummary}
          <p class="text-muted mt-3 mb-0">
            <small><i class="fas fa-sync-alt"></i> Perubahan berlaku real-time di semua perangkat</small>
          </p>
        </div>
      `,
      showConfirmButton: true,
      confirmButtonText: "OK",
    });
  } catch (e) {
    showError("Gagal menyimpan", e.message);
  } finally {
    saving.value = false;
  }
}

async function resetToDefault() {
  if (saving.value) return;
  const result = await Swal.fire({
    icon: "question",
    title: "Reset ke Default?",
    html: `
      <p>Anda akan mereset pengaturan ke nilai default:</p>
      <ul style="list-style: none; padding-left: 0;">
        <li><i class="fas fa-user text-primary"></i> Staff Pagi: <strong>${DEFAULT_SETTINGS.staff.morning}</strong></li>
        <li><i class="fas fa-user text-primary"></i> Staff Sore: <strong>${DEFAULT_SETTINGS.staff.afternoon}</strong></li>
        <li><i class="fas fa-broom text-info"></i> OB Pagi: <strong>${DEFAULT_SETTINGS.ob.morning}</strong></li>
        <li><i class="fas fa-broom text-info"></i> OB Sore: <strong>${DEFAULT_SETTINGS.ob.afternoon}</strong></li>
        <li><i class="fas fa-bullseye text-primary"></i> Kemiripan Wajah: <strong>${DEFAULT_SETTINGS.faceVerification.similarityThreshold}%</strong></li>
      </ul>
    `,
    showCancelButton: true,
    confirmButtonText: "Ya, Reset",
    cancelButtonText: "Batal",
    confirmButtonColor: "#dc3545",
  });

  if (!result.isConfirmed) return;

  saving.value = true;
  try {
    const payload = {
      ...DEFAULT_SETTINGS,
      faceVerification: {
        ...DEFAULT_SETTINGS.faceVerification,
        lastUpdated: new Date().toISOString(),
        updatedBy: "Admin (Reset)",
      },
      lastUpdated: new Date().toISOString(),
      updatedBy: "Admin (Reset)",
    };
    await saveAttendanceSettings(payload);
    // Stop overlay before showing success modal to avoid blocking SweetAlert.
    saving.value = false;
    await Swal.fire({
      icon: "success",
      title: "Reset Berhasil!",
      text: "Pengaturan telah dikembalikan ke nilai default",
      timer: 2000,
      showConfirmButton: false,
    });
  } catch (e) {
    showError("Gagal reset", e.message);
  } finally {
    saving.value = false;
  }
}

onMounted(async () => {
  try {
    await ensureAttendanceSettings();
    const initial = await fetchAttendanceSettings();
    applySettings(initial);
    unsubscribeSettings = subscribeAttendanceSettings((settings) => {
      applySettings(settings);
      loading.value = false;
    });
  } catch (e) {
    showError("Gagal memuat pengaturan", e.message);
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  if (unsubscribeSettings) unsubscribeSettings();
});
</script>

<style scoped>
/* ─── Surface & Base Layout ────────────────────────────────────────── */
.settings-surface {
  background: #ffffff;
  border-radius: 16px;
  border: 1px solid #e2e8f0;
  box-shadow: 0 4px 20px -4px rgba(15, 23, 42, 0.05);
}

.text-slate-900 {
  color: #0f172a;
}
.text-slate-800 {
  color: #1e293b;
}
.text-slate-700 {
  color: #334155;
}
.text-slate-600 {
  color: #475569;
}

.section-icon-badge {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: #f1f5f9;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.95rem;
}

.ps-icon-offset {
  padding-left: 40px;
}

/* ─── Role Schedule Cards ─────────────────────────────────────────── */
.role-schedule-card {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  overflow: hidden;
  transition: border-color 0.2s ease, box-shadow 0.2s ease;
}

.role-schedule-card:hover {
  border-color: #cbd5e1;
  box-shadow: 0 4px 12px -2px rgba(15, 23, 42, 0.06);
}

.role-header {
  padding: 1rem 1.25rem;
  background: #fafbfc;
  border-bottom: 1px solid #f1f5f9;
}

.role-badge {
  display: inline-flex;
  align-items: center;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  padding: 0.25rem 0.65rem;
  border-radius: 6px;
  text-transform: uppercase;
}

.role-badge-staff {
  background: #eff6ff;
  color: #1d4ed8;
  border: 1px solid #dbeafe;
}

.role-badge-ob {
  background: #f1f5f9;
  color: #334155;
  border: 1px solid #e2e8f0;
}

.shift-time-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-radius: 10px;
  padding: 0.85rem 1rem;
}

.shift-label {
  font-size: 0.8rem;
  font-weight: 600;
  color: #475569;
  margin-bottom: 0.5rem;
  display: flex;
  align-items: center;
}

.time-input {
  font-size: 1.2rem;
  font-weight: 700;
  text-align: center;
  font-variant-numeric: tabular-nums;
  color: #0f172a;
  background: #ffffff;
  border: 1.5px solid #cbd5e1;
  border-radius: 8px;
  padding: 0.45rem 0.5rem;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

.time-input:focus {
  border-color: #0f172a;
  box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.08);
  outline: none;
}

.reference-time {
  font-size: 0.75rem;
  color: #64748b;
  margin-top: 0.45rem;
  text-align: center;
}

/* ─── Master & Subcard Elements ───────────────────────────────────── */
.text-xs {
  font-size: 0.75rem;
}

.subcard-icon-badge {
  width: 34px;
  height: 34px;
  border-radius: 8px;
  background: #f1f5f9;
  color: #475569;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 0.95rem;
  transition: all 0.2s ease;
}

.subcard-icon-badge.active {
  background: #0f172a;
  color: #ffffff;
}

.status-summary-box {
  border: 1px solid #e2e8f0;
  transition: all 0.2s ease;
}

.status-box-active {
  border-color: #a7f3d0;
  background: #f0fdf4;
}

.status-box-inactive {
  border-color: #e2e8f0;
  background: #f8fafc;
}

.subcard-footer {
  border-color: #f1f5f9 !important;
}

.settings-subcard.is-disabled {
  opacity: 0.6;
  background-color: #fafbfc;
}

.settings-subcard.is-disabled .toggle-card {
  pointer-events: none;
  cursor: not-allowed;
  background-color: #f8fafc;
  border-color: #e2e8f0;
}

.pill-disabled {
  background: #f1f5f9;
  color: #94a3b8;
  border: 1px solid #e2e8f0;
}

.bg-slate-100 {
  background-color: #f1f5f9 !important;
}

.text-slate-700 {
  color: #334155 !important;
}

.status-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  padding: 0.2rem 0.65rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 600;
}

.status-pill-active {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}

.status-pill-inactive {
  background: #f1f5f9;
  color: #64748b;
  border: 1px solid #e2e8f0;
}

.pulse-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #10b981;
  animation: pulse-ring 2s infinite ease-in-out;
}

@keyframes pulse-ring {
  0% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.35;
    transform: scale(0.85);
  }
  100% {
    opacity: 1;
    transform: scale(1);
  }
}

.custom-switch {
  width: 2.75rem;
  height: 1.5rem;
  cursor: pointer;
  background-color: #cbd5e1;
  border-color: #cbd5e1;
}

.custom-switch:checked {
  background-color: #0f172a;
  border-color: #0f172a;
}

.custom-switch:focus {
  border-color: #0f172a;
  box-shadow: 0 0 0 3px rgba(15, 23, 42, 0.1);
}

/* ─── Verification Subcards & Rule Toggles ────────────────────────── */
.settings-subcard {
  background: #ffffff;
  border: 1px solid #e2e8f0;
  border-radius: 12px;
  padding: 1.25rem;
}

.scan-type-pill {
  display: inline-flex;
  align-items: center;
  font-size: 0.8rem;
  font-weight: 600;
  padding: 0.25rem 0.6rem;
  border-radius: 6px;
}

.scan-type-in {
  background: #ecfdf5;
  color: #047857;
  border: 1px solid #a7f3d0;
}

.scan-type-out {
  background: #fef2f2;
  color: #b91c1c;
  border: 1px solid #fecaca;
}

.toggle-card {
  display: block;
  cursor: pointer;
  border: 1.5px solid #e2e8f0;
  border-radius: 9px;
  padding: 0.75rem;
  background: #ffffff;
  transition: all 0.15s ease;
  user-select: none;
}

.toggle-card:hover {
  border-color: #cbd5e1;
  background: #f8fafc;
}

.toggle-card.selected {
  border-color: #0f172a;
  background: #f8fafc;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05);
}

.toggle-status-text {
  font-size: 0.75rem;
  color: #64748b;
  display: block;
}

.toggle-card.selected .toggle-status-text {
  color: #0f172a;
  font-weight: 600;
}

/* ─── Similarity Slider ───────────────────────────────────────────── */
.threshold-pill {
  display: inline-flex;
  align-items: center;
  font-size: 0.95rem;
  font-weight: 700;
  padding: 0.35rem 0.85rem;
  border-radius: 999px;
  font-variant-numeric: tabular-nums;
}

.pill-success {
  background: #ecfdf5;
  color: #065f46;
  border: 1px solid #a7f3d0;
}

.pill-warning {
  background: #fffbeb;
  color: #92400e;
  border: 1px solid #fde68a;
}

.pill-info {
  background: #eff6ff;
  color: #1e40af;
  border: 1px solid #bfdbfe;
}

.custom-range {
  height: 6px;
  cursor: pointer;
}

.custom-range::-webkit-slider-thumb {
  background: #0f172a;
  border: 2px solid #ffffff;
  box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2);
}

.slider-labels {
  font-size: 0.75rem;
  color: #64748b;
  padding: 0 2px;
}

.slider-mark-rec {
  color: #0f172a;
  font-weight: 600;
}

.threshold-desc-box {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

/* ─── Guidance & Notice ───────────────────────────────────────────── */
.guidance-callout {
  background: #f8fafc;
  border: 1px solid #e2e8f0;
  border-left: 3px solid #3b82f6;
}

.master-disabled-notice {
  border-color: #e2e8f0;
}

/* ─── Action Buttons ──────────────────────────────────────────────── */
.btn-primary-dark {
  background: #0f172a;
  color: #ffffff;
  border: none;
  font-weight: 600;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.btn-primary-dark:hover {
  background: #1e293b;
  color: #ffffff;
}

.btn-primary-dark:active {
  transform: scale(0.98);
}

.btn-secondary-subtle {
  background: #ffffff;
  color: #475569;
  border: 1.5px solid #e2e8f0;
  font-weight: 600;
  border-radius: 8px;
  transition: all 0.15s ease;
}

.btn-secondary-subtle:hover {
  background: #f8fafc;
  color: #0f172a;
  border-color: #cbd5e1;
}

.btn-secondary-subtle:active {
  transform: scale(0.98);
}

/* ─── Loading Overlay ─────────────────────────────────────────────── */
.loading-overlay {
  position: fixed;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  background: rgba(255, 255, 255, 0.85);
  display: none;
  justify-content: center;
  align-items: center;
  z-index: 9999;
  backdrop-filter: blur(4px);
}

.loading-overlay.active {
  display: flex;
}

@media (max-width: 768px) {
  .ps-icon-offset {
    padding-left: 0;
  }
}
</style>
