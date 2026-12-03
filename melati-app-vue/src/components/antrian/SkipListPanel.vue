<template>
  <div v-if="skipList.length === 0" class="skip-empty-display">-</div>
  <div v-else class="d-flex flex-column h-100">
    <div class="skip-list-box" role="group" aria-label="Daftar nomor antrian yang di-skip">
      <div
        v-for="q in skipList"
        :key="q"
        :class="['skip-chip', { 'is-selected': selected.includes(q) }]"
      >
        <input
          type="checkbox"
          class="form-check-input skip-chip-check"
          :id="`${instanceId}-item-${q}`"
          :value="q"
          v-model="selected"
          :disabled="busy"
          :aria-label="`Pilih nomor ${q}`"
        />
        <label class="skip-chip-label" :for="`${instanceId}-item-${q}`">{{ q }}</label>
        <button
          type="button"
          class="skip-chip-remove"
          @click="$emit('removeSingle', q)"
          :disabled="busy"
          :aria-label="`Hapus ${q} dari skip list`"
          title="Hapus satuan"
        >
          <i class="fas fa-times" aria-hidden="true"></i>
        </button>
      </div>
    </div>

    <div class="d-flex flex-wrap align-items-center justify-content-between gap-2 mt-2 pt-2 border-top">
      <div class="form-check mb-0">
        <input
          type="checkbox"
          class="form-check-input"
          :id="`${instanceId}-select-all`"
          :checked="allSelected"
          @change="toggleSelectAll"
          :disabled="busy"
        />
        <label class="form-check-label small fw-semibold" :for="`${instanceId}-select-all`">
          Pilih Semua ({{ skipList.length }})
        </label>
      </div>
      <button
        type="button"
        class="btn btn-sm btn-outline-danger"
        @click="$emit('removeSelected', [...selected])"
        :disabled="busy || selected.length === 0"
      >
        <i class="fas fa-trash-alt me-1" aria-hidden="true"></i>
        Hapus Terpilih ({{ selected.length }})
      </button>
    </div>
  </div>
</template>

<script setup>
import { ref, computed, watch, useId } from "vue";

const props = defineProps({
  skipList: {
    type: Array,
    default: () => [],
  },
  busy: {
    type: Boolean,
    default: false,
  },
});

defineEmits(["removeSingle", "removeSelected"]);

const instanceId = useId();
const selected = ref([]);

const allSelected = computed(
  () => props.skipList.length > 0 && selected.value.length === props.skipList.length
);

function toggleSelectAll() {
  selected.value = allSelected.value ? [] : [...props.skipList];
}

watch(
  () => props.skipList,
  (list) => {
    selected.value = selected.value.filter((q) => list.includes(q));
  },
  { deep: true }
);
</script>

<style scoped>
.skip-empty-display {
  font-size: 3.5rem;
  font-weight: 700;
  color: #4361ee;
  text-align: center;
  padding: 1.5rem 0;
  background-color: rgba(67, 97, 238, 0.05);
  border-radius: 8px;
}

.skip-list-box {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  align-content: flex-start;
  max-height: 195px;
  overflow-y: auto;
  padding: 0.65rem;
  background-color: rgba(67, 97, 238, 0.05);
  border-radius: 8px;
}

.skip-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.4rem 0.25rem 0.55rem;
  background-color: #ffffff;
  border: 1px solid rgba(67, 97, 238, 0.25);
  border-radius: 999px;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.skip-chip.is-selected {
  background-color: #fff3cd;
  border-color: #f59e0b;
}

.skip-chip-check {
  margin-top: 0;
  cursor: pointer;
}

.skip-chip-label {
  font-weight: 700;
  font-size: 0.88rem;
  color: #1e293b;
  cursor: pointer;
  user-select: none;
}

.skip-chip-remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: #dc3545;
  cursor: pointer;
  line-height: 1;
}

.skip-chip-remove:hover:not(:disabled) {
  background-color: rgba(220, 53, 69, 0.12);
}

.skip-chip-remove:focus-visible,
.skip-chip-check:focus-visible {
  outline: 2px solid #0b57d0;
  outline-offset: 2px;
}

.skip-chip-remove:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
</style>
