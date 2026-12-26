<template>
  <div class="modal fade" id="stockUpdateModal" tabindex="-1" aria-labelledby="stockUpdateModalTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" :class="detailMode === 'default' ? 'inv-dialog-sm' : 'inv-dialog-md'">
      <div class="modal-content inv-modal inv-modal-emerald border-0 overflow-hidden">
        <form @submit.prevent="submitForm">
          <div class="modal-header text-white border-0 d-flex align-items-center justify-content-between gap-2">
            <div class="d-flex align-items-center gap-2">
              <span class="inv-header-badge" aria-hidden="true"><i class="bi bi-pencil-square"></i></span>
              <h6 id="stockUpdateModalTitle" class="modal-title fw-bold mb-0">
                Update Display: {{ mainCat }}
              </h6>
            </div>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Tutup"></button>
          </div>
          <div class="modal-body inv-modal-body">
            <div class="mb-2">
              <span class="inv-field-label">Jenis &amp; Lokasi</span>
              <div class="inv-context-card">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="inv-context-icon" aria-hidden="true"><i class="bi bi-shop-window"></i></span>
                  <div class="min-w-0">
                    <div class="fw-bold text-dark text-truncate" style="font-size: 0.85rem;">{{ mainCat }} — {{ subLabel }}</div>
                    <div class="text-secondary" style="font-size: 0.7rem;">Update manual stok fisik</div>
                  </div>
                </div>
                <span class="inv-context-pill">Restok</span>
              </div>
            </div>

            <div v-if="detailMode === 'default'" class="mb-2">
              <label for="stock-update-qty" class="inv-field-label">Jumlah Stok Fisik</label>
              <div class="inv-qty-wrap">
                <input
                  id="stock-update-qty"
                  v-model.number="quantity"
                  type="number"
                  min="0"
                  class="form-control inv-control inv-qty-input inv-tabular-num"
                  required
                />
                <span class="inv-qty-unit">pcs</span>
              </div>
            </div>

            <div v-else class="mb-2">
              <span class="inv-field-label">Rincian {{ detailMode === 'color' ? 'Warna' : 'Jenis Perhiasan' }}</span>
              <div
                tabindex="0"
                role="region"
                aria-label="Tabel rincian stok fisik"
                class="table-responsive inv-table-card inv-scrollbar"
                style="max-height: 340px; overflow-y: auto;"
              >
                <table class="table inv-table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th scope="col" class="ps-3">{{ detailMode === 'color' ? 'Warna' : 'Jenis Perhiasan' }}</th>
                      <th scope="col" class="text-center" style="width: 115px;">Stok Kini</th>
                      <th scope="col" class="pe-3 text-center" style="width: 120px;">Update</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="ct in Object.keys(details)" :key="ct">
                      <td class="ps-3 fw-semibold text-dark small">
                        {{ (detailMode === 'color' ? colorLabels[ct] : halaLabels[ct]) || `${ct} (Lainnya)` }}
                      </td>
                      <td class="text-center">
                        <span class="current-qty-pill inv-tabular-num">{{ originalDetails[ct] ?? 0 }}</span>
                      </td>
                      <td class="pe-3">
                        <input
                          v-model.number="details[ct]"
                          type="number"
                          min="0"
                          class="form-control form-control-sm inv-control text-center fw-bold inv-tabular-num"
                          :aria-label="`Jumlah ${ct}`"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <StaffCombobox v-model="petugas" :staff-options="staffOptions" tone="success" />
            </div>
          </div>
          <div class="modal-footer inv-modal-footer bg-white border-0 d-flex align-items-center justify-content-end gap-2">
            <button type="button" class="inv-cancel-btn" data-bs-dismiss="modal" :disabled="saving">Batal</button>
            <button type="submit" class="inv-cta-btn" :disabled="saving">
              <span>{{ saving ? 'Menyimpan...' : 'Simpan Perubahan' }}</span>
              <span class="inv-cta-orb" aria-hidden="true">
                <span v-if="saving" class="spinner-border spinner-border-sm" role="status" style="width: 0.85rem; height: 0.85rem;"></span>
                <i v-else class="bi bi-check2"></i>
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, watch } from "vue";
import { useAlert } from "@/composables/useAlert";
import StaffCombobox from "@/components/inventory/StaffCombobox.vue";
import "@/assets/css/inventory-modals.css";

const props = defineProps({
  mainCat: { type: String, default: "" },
  subDoc: { type: String, default: "" },
  subLabel: { type: String, default: "" },
  quantity: { type: Number, default: 0 },
  originalDetails: { type: Object, default: () => ({}) },
  detailMode: { type: String, default: "default" },
  colorLabels: { type: Object, default: () => ({}) },
  halaLabels: { type: Object, default: () => ({}) },
  staffOptions: { type: Array, default: () => [] },
  saving: { type: Boolean, default: false },
});

const emit = defineEmits(["submit"]);
const { toast } = useAlert();

const quantity = ref(0);
const details = ref({});
const petugas = ref("");

watch(
  () => [props.subDoc, props.mainCat, props.quantity, props.originalDetails],
  () => {
    quantity.value = props.quantity;
    details.value = props.originalDetails ? { ...props.originalDetails } : {};
    petugas.value = "";
  },
  { deep: true, immediate: true }
);

function hasChanges() {
  if (props.detailMode === "default") {
    return true;
  }
  return Object.keys(details.value).some((key) => {
    return (parseInt(details.value[key], 10) || 0) !== (parseInt(props.originalDetails?.[key], 10) || 0);
  });
}

function submitForm() {
  if (!petugas.value.trim()) {
    return toast("Petugas wajib diisi", "warning");
  }
  if (!hasChanges()) {
    return toast("Tidak ada perubahan data", "warning");
  }

  emit("submit", {
    quantity: quantity.value,
    details: details.value,
    petugas: petugas.value.trim(),
    keterangan: "Restok",
  });
}
</script>

<style scoped>
.current-qty-pill {
  display: inline-flex;
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 0.78rem;
  font-weight: 700;
  background: #f1f5f9;
  color: #475569;
}
</style>
