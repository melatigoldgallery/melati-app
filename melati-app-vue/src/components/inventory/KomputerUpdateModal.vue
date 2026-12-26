<template>
  <div class="modal fade" id="komputerUpdateModal" tabindex="-1" aria-labelledby="komputerUpdateModalTitle" aria-hidden="true">
    <div class="modal-dialog modal-dialog-centered" :class="detailMode === 'default' ? 'inv-dialog-sm' : 'inv-dialog-md'">
      <div class="modal-content inv-modal border-0 overflow-hidden">
        <form @submit.prevent="submitForm">
          <div class="modal-header text-white border-0 d-flex align-items-center justify-content-between gap-2">
            <div class="d-flex align-items-center gap-2">
              <span class="inv-header-badge" aria-hidden="true"><i class="bi bi-laptop"></i></span>
              <h6 id="komputerUpdateModalTitle" class="modal-title fw-bold mb-0">
                Update Stok Komputer: {{ mainCat }}
              </h6>
            </div>
            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Tutup"></button>
          </div>
          <div class="modal-body inv-modal-body">
            <div class="mb-2">
              <span class="inv-field-label">Jenis Barang</span>
              <div class="inv-context-card">
                <div class="d-flex align-items-center gap-2 min-w-0">
                  <span class="inv-context-icon" aria-hidden="true"><i class="bi bi-laptop"></i></span>
                  <div class="min-w-0">
                    <div class="fw-bold text-dark text-truncate" style="font-size: 0.85rem;">{{ mainCat }}</div>
                    <div class="text-secondary" style="font-size: 0.7rem;">Stok Desktop / Sistem</div>
                  </div>
                </div>
                <span class="inv-context-pill">Tanpa Riwayat</span>
              </div>
            </div>

            <div v-if="detailMode === 'default'" class="mb-1">
              <label for="komputer-update-qty" class="inv-field-label">Jumlah</label>
              <div class="inv-qty-wrap">
                <input
                  id="komputer-update-qty"
                  v-model.number="quantity"
                  type="number"
                  min="0"
                  class="form-control inv-control inv-qty-input inv-tabular-num"
                  required
                />
                <span class="inv-qty-unit">pcs</span>
              </div>
            </div>

            <div v-else class="mb-1">
              <span class="inv-field-label">Rincian {{ detailLabel }}</span>
              <div
                tabindex="0"
                role="region"
                aria-label="Tabel rincian stok komputer"
                class="table-responsive inv-table-card inv-scrollbar"
                style="max-height: 340px; overflow-y: auto;"
              >
                <table class="table inv-table table-hover align-middle mb-0">
                  <thead>
                    <tr>
                      <th scope="col" class="ps-3">{{ detailLabel }}</th>
                      <th scope="col" class="pe-3 text-center" style="width: 140px;">Jumlah</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="ct in detailTypes" :key="ct">
                      <td class="ps-3 fw-semibold text-dark small">{{ detailLabels[ct] || ct }}</td>
                      <td class="pe-3">
                        <input
                          v-model.number="details[ct]"
                          type="number"
                          min="0"
                          class="form-control form-control-sm inv-control text-center fw-bold inv-tabular-num"
                          :aria-label="`Jumlah ${detailLabels[ct] || ct}`"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <div class="komputer-hint mt-2">
              <i class="bi bi-info-circle me-1" aria-hidden="true"></i>
              <span>Update stok komputer tidak mencatat riwayat.</span>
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
import { ref, watch, computed } from "vue";
import "@/assets/css/inventory-modals.css";

const props = defineProps({
  mainCat: { type: String, default: "" },
  detailMode: { type: String, default: "default" },
  quantity: { type: Number, default: 0 },
  initialDetails: { type: Object, default: () => ({}) },
  detailTypes: { type: Array, default: () => [] },
  detailLabels: { type: Object, default: () => ({}) },
  saving: { type: Boolean, default: false },
});

const emit = defineEmits(["submit"]);

const quantity = ref(0);
const details = ref({});

const detailLabel = computed(() => (props.detailMode === "hala" ? "Jenis" : "Warna"));

watch(
  () => [props.mainCat, props.detailMode, props.quantity, props.initialDetails],
  () => {
    quantity.value = props.quantity;
    details.value = props.initialDetails ? { ...props.initialDetails } : {};
  },
  { deep: true, immediate: true }
);

function submitForm() {
  emit("submit", {
    quantity: quantity.value,
    details: details.value,
  });
}
</script>

<style scoped>
.komputer-hint { display: flex; align-items: center; font-size: 0.74rem; color: #64748b; }
</style>
