<template>
  <div ref="pickerRef" class="position-relative staff-combobox" :class="`tone-${tone}`">
    <div class="d-flex align-items-center justify-content-between mb-2">
      <label :for="inputId" class="staff-label mb-0">
        {{ label }} <span v-if="required" class="text-danger" aria-hidden="true">*</span>
      </label>
      <span v-if="modelValue" class="staff-selected-chip">
        <i class="bi bi-person-check" aria-hidden="true"></i>
        <span>{{ modelValue }}</span>
      </span>
    </div>

    <div v-if="isOpen" :id="listboxId" role="listbox" class="staff-picker-menu">
      <div v-if="filteredOptions.length === 0" class="staff-empty-state">
        <i class="bi bi-search me-1" aria-hidden="true"></i>Nama "{{ query }}" tidak ditemukan
      </div>
      <button
        v-for="(staff, idx) in filteredOptions"
        :id="`${optPrefix}-${idx}`"
        :key="`staff-${staff}`"
        type="button"
        role="option"
        :aria-selected="modelValue === staff"
        class="staff-option-btn"
        :class="{ 'is-highlighted': idx === highlightIdx, 'is-selected': modelValue === staff }"
        @mousedown.prevent="selectStaff(staff)"
        @mouseenter="highlightIdx = idx"
      >
        <span>{{ staff }}</span>
        <span v-if="idx === highlightIdx && query" class="staff-enter-hint">Enter ↵</span>
        <i v-else-if="modelValue === staff" class="bi bi-check-lg staff-check-icon" aria-hidden="true"></i>
      </button>
    </div>

    <div class="staff-bezel-shell">
      <div class="staff-select-core" :class="{ 'is-filled': Boolean(modelValue), 'is-open': isOpen }">
        <span class="staff-icon-ring" aria-hidden="true">
          <i :class="modelValue ? 'bi bi-person-check-fill' : 'bi bi-person'"></i>
        </span>
        <input
          :id="inputId"
          type="text"
          name="petugas"
          role="combobox"
          class="staff-combo-input"
          :value="isOpen ? query : modelValue"
          :placeholder="modelValue ? `Ketik nama untuk ganti (${modelValue})...` : 'Klik atau ketik nama staff...'"
          :aria-expanded="isOpen"
          aria-autocomplete="list"
          :aria-controls="listboxId"
          :aria-activedescendant="isOpen && filteredOptions[highlightIdx] ? `${optPrefix}-${highlightIdx}` : undefined"
          autocomplete="off"
          autocorrect="off"
          autocapitalize="none"
          spellcheck="false"
          :required="required && !modelValue"
          @focus="openMenu"
          @click="openMenu"
          @input="onInput($event.target.value)"
          @keydown.down.prevent="moveHighlight(1)"
          @keydown.up.prevent="moveHighlight(-1)"
          @keydown.enter.prevent.stop="confirmOnEnter($event)"
          @keydown.esc.stop.prevent="closeMenu"
          @keydown.tab="closeMenu"
        />
        <button
          v-if="modelValue || (isOpen && query)"
          type="button"
          class="staff-action-btn"
          aria-label="Hapus pilihan staff"
          @mousedown.prevent="clearStaff"
        >
          <i class="bi bi-x" aria-hidden="true"></i>
        </button>
        <button
          type="button"
          class="staff-action-btn"
          aria-label="Buka atau tutup daftar staff"
          @mousedown.prevent="toggleMenu"
        >
          <i class="bi bi-chevron-down staff-chevron" :class="{ 'is-rotated': isOpen }" aria-hidden="true"></i>
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { filterStaffOptions } from "@/utils/inventory-ops";

const props = defineProps({
  modelValue: { type: String, default: "" },
  staffOptions: { type: Array, default: () => [] },
  label: { type: String, default: "Staff" },
  required: { type: Boolean, default: true },
  tone: { type: String, default: "primary" },
});

const emit = defineEmits(["update:modelValue"]);

const uid = useId();
const inputId = `staff-combo-${uid}`;
const listboxId = `staff-listbox-${uid}`;
const optPrefix = `staff-opt-${uid}`;

const pickerRef = ref(null);
const isOpen = ref(false);
const query = ref("");
const highlightIdx = ref(0);
let modalEl = null;

const filteredOptions = computed(() => filterStaffOptions(props.staffOptions, query.value));

function openMenu() {
  if (isOpen.value) return;
  isOpen.value = true;
  query.value = "";
  const idx = props.modelValue ? filteredOptions.value.indexOf(props.modelValue) : 0;
  highlightIdx.value = idx >= 0 ? idx : 0;
}

function closeMenu() {
  isOpen.value = false;
  query.value = "";
}

function toggleMenu() {
  if (isOpen.value) closeMenu();
  else {
    openMenu();
    pickerRef.value?.querySelector("input")?.focus();
  }
}

function onInput(val) {
  if (!isOpen.value) isOpen.value = true;
  query.value = val;
  highlightIdx.value = 0;
}

function selectStaff(name) {
  emit("update:modelValue", name);
  closeMenu();
}

function clearStaff() {
  emit("update:modelValue", "");
  query.value = "";
  highlightIdx.value = 0;
}

function moveHighlight(delta) {
  if (!isOpen.value) return openMenu();
  const len = filteredOptions.value.length;
  if (!len) return;
  highlightIdx.value = (highlightIdx.value + delta + len) % len;
  document.getElementById(`${optPrefix}-${highlightIdx.value}`)?.scrollIntoView({ block: "nearest" });
}

function confirmOnEnter(event) {
  if (event?.isComposing) return;
  if (!isOpen.value) return openMenu();
  const pick = filteredOptions.value[highlightIdx.value] || filteredOptions.value[0];
  if (pick) selectStaff(pick);
}

function handleOutsidePointer(event) {
  if (isOpen.value && pickerRef.value && !pickerRef.value.contains(event.target)) {
    closeMenu();
  }
}

watch(
  () => props.modelValue,
  (val) => {
    if (!val && !isOpen.value) {
      query.value = "";
      highlightIdx.value = 0;
    }
  }
);

onMounted(() => {
  document.addEventListener("pointerdown", handleOutsidePointer);
  modalEl = pickerRef.value?.closest(".modal") || null;
  modalEl?.addEventListener("hidden.bs.modal", closeMenu);
});

onUnmounted(() => {
  document.removeEventListener("pointerdown", handleOutsidePointer);
  modalEl?.removeEventListener("hidden.bs.modal", closeMenu);
});
</script>

<style scoped>
.staff-combobox {
  --ease: cubic-bezier(0.32, 0.72, 0, 1);
  --sc: #4361ee;
  --sc-ink: #3f37c9;
  --sc-bg: rgba(67, 97, 238, 0.08);
  --sc-bg-strong: rgba(67, 97, 238, 0.12);
  --sc-bd: rgba(67, 97, 238, 0.55);
  --sc-menu-bd: rgba(67, 97, 238, 0.18);
  --sc-ring: rgba(67, 97, 238, 0.1);
}
.staff-combobox.tone-success {
  --sc: #059669;
  --sc-ink: #047857;
  --sc-bg: rgba(16, 185, 129, 0.09);
  --sc-bg-strong: rgba(16, 185, 129, 0.14);
  --sc-bd: rgba(5, 150, 105, 0.55);
  --sc-menu-bd: rgba(5, 150, 105, 0.2);
  --sc-ring: rgba(5, 150, 105, 0.12);
}

.staff-label { display: block; font-size: 0.78rem; font-weight: 700; color: #334155; }
.staff-selected-chip {
  display: inline-flex; align-items: center; gap: 5px; padding: 3px 10px;
  border-radius: 999px; font-size: 0.72rem; font-weight: 700;
  background: var(--sc-bg); color: var(--sc-ink);
}
.staff-bezel-shell { background: rgba(15, 23, 42, 0.02); border: 1px solid rgba(15, 23, 42, 0.045); border-radius: 0.95rem; padding: 2px; }
.staff-select-core {
  display: flex; align-items: center; gap: 6px; padding: 4px 8px;
  background: #fff; border: 1px solid rgba(15, 23, 42, 0.08); border-radius: calc(0.95rem - 2px);
  box-shadow: 0 2px 8px -4px rgba(15, 23, 42, 0.06);
  transition: border-color 0.35s var(--ease), box-shadow 0.35s var(--ease);
}
.staff-select-core:focus-within, .staff-select-core.is-open { border-color: var(--sc-bd); box-shadow: 0 0 0 2px var(--sc-ring); }
.staff-icon-ring {
  width: 32px; height: 32px; border-radius: 10px; flex-shrink: 0; font-size: 0.92rem;
  background: rgba(15, 23, 42, 0.05); color: #475569;
  display: inline-flex; align-items: center; justify-content: center;
  transition: background-color 0.35s var(--ease), color 0.35s var(--ease);
}
.staff-select-core.is-filled .staff-icon-ring { background: var(--sc-bg-strong); color: var(--sc-ink); }
.staff-combo-input {
  flex: 1; min-width: 0; border: 0; background: transparent; box-shadow: none;
  font-size: 0.84rem; font-weight: 600; color: #0f172a; padding: 6px 4px; min-height: 36px;
}
.staff-combo-input:focus { box-shadow: none; outline: none; }
.staff-action-btn {
  width: 28px; height: 28px; border: 0; border-radius: 999px; background: transparent; color: #64748b;
  display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; cursor: pointer;
  transition: background-color 0.25s var(--ease), color 0.25s var(--ease);
}
.staff-action-btn:hover { background: rgba(15, 23, 42, 0.06); color: #0f172a; }
.staff-chevron { font-size: 0.8rem; color: #64748b; transition: transform 0.35s var(--ease); }
.staff-chevron.is-rotated { transform: rotate(180deg); }

.staff-picker-menu {
  position: absolute; bottom: calc(100% + 8px); left: 0; right: 0; z-index: 25;
  max-height: min(320px, 48vh); overflow-y: auto; padding: 6px;
  background: linear-gradient(180deg, #ffffff 0%, #f8fafc 100%);
  border: 1px solid var(--sc-menu-bd); border-radius: 1rem;
  box-shadow: 0 16px 38px -6px rgba(15, 23, 42, 0.2), 0 4px 14px -2px rgba(15, 23, 42, 0.09);
  animation: staffMenuReveal 0.24s var(--ease);
}
@keyframes staffMenuReveal { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }
.staff-option-btn {
  width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  border: 0; border-radius: 0.65rem; padding: 8px 10px; background: transparent;
  font-size: 0.84rem; font-weight: 600; color: #1e293b; text-align: left; cursor: pointer;
  transition: background-color 0.2s var(--ease), color 0.2s var(--ease);
}
.staff-option-btn.is-highlighted { background: var(--sc-bg); color: var(--sc-ink); }
.staff-option-btn.is-selected { background: var(--sc-bg-strong); color: var(--sc-ink); font-weight: 700; }
.staff-enter-hint { font-size: 0.7rem; font-weight: 700; color: var(--sc); opacity: 0.85; }
.staff-check-icon { color: var(--sc); }
.staff-empty-state { padding: 12px; text-align: center; font-size: 0.8rem; color: #64748b; }
</style>
