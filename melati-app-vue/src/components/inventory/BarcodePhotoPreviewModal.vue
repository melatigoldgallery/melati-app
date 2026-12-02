<template>
  <dialog
    ref="dialogRef"
    class="melati-photo-dialog"
    closedby="any"
    :aria-labelledby="renderedItem ? titleId : undefined"
    @keydown.escape.stop
    @cancel.prevent="requestClose"
    @close="handleNativeClose"
  >
    <div v-if="renderedItem" class="preview-shell">
      <!-- Top Header -->
      <header class="preview-header">
        <div class="preview-header-main">
          <span class="preview-brand-badge" aria-hidden="true">
            <i class="bi bi-gem"></i>
          </span>
          <div class="preview-barcode-cluster">
            <span class="preview-barcode-code font-monospace">{{ renderedItem.barcode }}</span>
            <span v-if="renderedItem.locationLabel" class="preview-loc-chip">
              <span class="preview-loc-dot" aria-hidden="true"></span>
              {{ renderedItem.locationLabel }}
            </span>
          </div>
        </div>

        <button
          type="button"
          class="preview-close-icon-btn"
          aria-label="Tutup pratinjau barang"
          @click="requestClose"
        >
          <i class="bi bi-x-lg" aria-hidden="true"></i>
        </button>
      </header>

      <!-- Main Split Layout -->
      <div class="preview-body">
        <!-- Left: Studio Photo Stage -->
        <div class="preview-stage">
          <div class="preview-stage-scroll" :class="{ 'is-zoomed': isZoomed && canShowPhoto }">
            <template v-if="canShowPhoto">
              <div v-if="!imgLoaded" class="preview-skeleton" aria-hidden="true">
                <div class="preview-skeleton-shimmer"></div>
                <i class="bi bi-gem preview-skeleton-icon"></i>
              </div>

              <img
                ref="photoImgRef"
                :src="renderedItem.photoUrl"
                :alt="renderedItem.n ? `Foto ${renderedItem.n}` : `Foto barang ${renderedItem.barcode}`"
                class="preview-photo"
                :class="{ 'is-loaded': imgLoaded, 'is-zoomed': isZoomed }"
                decoding="async"
                @load="imgLoaded = true"
                @error="handleImgError"
                @click="toggleZoom"
              />
            </template>

            <div v-else class="preview-empty-photo">
              <div class="preview-empty-icon-ring" aria-hidden="true">
                <i class="bi bi-image"></i>
              </div>
              <p class="preview-empty-title">
                {{
                  renderedItem.isArchived
                    ? "Foto Diarsipkan"
                    : renderedItem.isInactive
                      ? "Foto Disembunyikan"
                      : "Belum Ada Foto"
                }}
              </p>
              <p class="preview-empty-sub">
                {{
                  renderedItem.isArchived
                    ? "Data arsip — foto dihapus untuk efisiensi."
                    : renderedItem.isInactive
                      ? "Barang berstatus terjual atau mutasi keluar."
                      : "Foto belum tersedia untuk barcode ini."
                }}
              </p>
            </div>
          </div>
        </div>

        <!-- Right: Jewelry Spec Sheet -->
        <div class="preview-details">
          <div class="preview-details-content">
            <div class="preview-meta-top">
              <span class="preview-category-pill">
                {{ renderedItem.category || "UMUM" }}
              </span>

              <button
                type="button"
                class="preview-copy-btn"
                :class="{ 'is-copied': copied }"
                :aria-label="copied ? `Barcode ${renderedItem.barcode} tersalin` : `Salin barcode ${renderedItem.barcode}`"
                @click="copyCode"
              >
                <i :class="copied ? 'bi bi-check2' : 'bi bi-clipboard'" aria-hidden="true"></i>
                <span>{{ copied ? "Tersalin" : "Salin Barcode" }}</span>
              </button>
            </div>

            <h1 :id="titleId" class="preview-item-title">
              {{ renderedItem.n || "Nama barang belum tersedia" }}
            </h1>

            <div v-if="renderedItem.hasDetail === false" class="preview-sync-notice" role="status">
              <i class="bi bi-clock-history" aria-hidden="true"></i>
              <span>Menunggu sinkronisasi detail dari aplikasi desktop.</span>
            </div>

            <!-- Key Jewelry Metrics -->
            <div class="preview-metrics-grid">
              <div class="preview-metric-tile is-primary-metric">
                <span class="preview-metric-label">Berat EK</span>
                <span class="preview-metric-value">{{ formatWeight(renderedItem.b) }}</span>
              </div>

              <div v-if="hasBeratEp" class="preview-metric-tile">
                <span class="preview-metric-label">Berat EP</span>
                <span class="preview-metric-value">{{ formatWeight(renderedItem.ep) }}</span>
              </div>

              <div class="preview-metric-tile">
                <span class="preview-metric-label">Kadar</span>
                <span class="preview-metric-value">{{ formatKadar(renderedItem.k) }}</span>
              </div>

              <div class="preview-metric-tile">
                <span class="preview-metric-label">Size</span>
                <span class="preview-metric-value">{{ renderedItem.s || "-" }}</span>
              </div>
            </div>

            <!-- Secondary Metadata -->
            <dl class="preview-spec-list">
              <div class="preview-spec-row">
                <dt>Pabrik</dt>
                <dd>{{ renderedItem.p || "-" }}</dd>
              </div>
              <div class="preview-spec-row">
                <dt>No Nota Reg</dt>
                <dd class="font-monospace">{{ renderedItem.nr || "-" }}</dd>
              </div>
            </dl>
          </div>

          <footer class="preview-footer">
            <span class="preview-esc-hint">
              Tekan <kbd>Esc</kbd> untuk menutup
            </span>
            <button
              ref="closeBtnRef"
              type="button"
              class="preview-close-btn"
              autofocus
              @click="requestClose"
            >
              Tutup
            </button>
          </footer>
        </div>
      </div>

      <span class="visually-hidden" aria-live="polite">{{ liveAnnouncement }}</span>
    </div>
  </dialog>
</template>

<script setup>
import { computed, nextTick, onMounted, onUnmounted, ref, useId, watch } from "vue";
import { formatKadar, formatWeight, isActiveLocation } from "@/utils/catalog-search";

const props = defineProps({
  item: { type: Object, default: null },
});

const emit = defineEmits(["close"]);

const uid = useId();
const titleId = `${uid}-preview-title`;

const dialogRef = ref(null);
const closeBtnRef = ref(null);
const photoImgRef = ref(null);
const renderedItem = ref(null);
const imgFailed = ref(false);
const imgLoaded = ref(false);
const copied = ref(false);
const isZoomed = ref(false);
const liveAnnouncement = ref("");

let copyTimer = null;
let clearRenderedTimer = null;
let isClosing = false;
let supportsDisplayTransitionCache;

function canTransitionDisplay() {
  if (supportsDisplayTransitionCache !== undefined) return supportsDisplayTransitionCache;
  if (typeof window === "undefined" || typeof document === "undefined") return false;
  if (!window.CSS?.supports?.("transition-behavior", "allow-discrete") || !document.body) {
    supportsDisplayTransitionCache = false;
    return false;
  }
  const probe = document.createElement("div");
  probe.style.cssText = "transition: display 1s allow-discrete !important; display: block;";
  document.body.appendChild(probe);
  getComputedStyle(probe).display;
  probe.style.display = "none";
  supportsDisplayTransitionCache = getComputedStyle(probe).display === "block";
  probe.remove();
  return supportsDisplayTransitionCache;
}

function supportsTopLayerExit() {
  if (typeof window === "undefined") return false;
  return Boolean(window.CSS?.supports?.("overlay", "auto") && canTransitionDisplay());
}

async function closeTopLayer(dialog) {
  if (!dialog || !dialog.open || isClosing) return;
  isClosing = true;

  if (!supportsTopLayerExit()) {
    dialog.setAttribute("data-closing", "");
    const animations = dialog.getAnimations ? dialog.getAnimations({ subtree: true }) : [];
    if (animations.length > 0) {
      await Promise.race([
        Promise.allSettled(animations.map((a) => a.finished)),
        new Promise((resolve) => setTimeout(resolve, 600)),
      ]);
    }
    if (!dialog.hasAttribute("data-closing")) {
      isClosing = false;
      return;
    }
    dialog.removeAttribute("data-closing");
  }

  if (dialog.open) {
    dialog.close();
  }
}

function requestClose() {
  if (!dialogRef.value) return;
  closeTopLayer(dialogRef.value);
}

function handleNativeClose() {
  const dialog = dialogRef.value;
  if (dialog) {
    dialog.returnValue = "";
    dialog.removeAttribute("data-closing");
  }
  isClosing = false;
  isZoomed.value = false;

  if (props.item) {
    emit("close");
  }

  clearTimeout(clearRenderedTimer);
  const delay = supportsTopLayerExit() ? 260 : 0;
  clearRenderedTimer = setTimeout(() => {
    if (!props.item) {
      renderedItem.value = null;
    }
  }, delay);
}

watch(
  () => props.item,
  async (nextItem) => {
    clearTimeout(clearRenderedTimer);

    if (nextItem) {
      renderedItem.value = nextItem;
      imgFailed.value = false;
      imgLoaded.value = false;
      copied.value = false;
      isZoomed.value = false;
      liveAnnouncement.value = "";
      isClosing = false;

      await nextTick();
      if (photoImgRef.value?.complete && photoImgRef.value?.naturalWidth > 0) {
        imgLoaded.value = true;
      }
      const dialog = dialogRef.value;
      if (dialog && props.item) {
        dialog.removeAttribute("data-closing");
        if (!dialog.open) {
          dialog.showModal();
        }
      }
    } else {
      const dialog = dialogRef.value;
      if (dialog?.open) {
        closeTopLayer(dialog);
      } else {
        renderedItem.value = null;
      }
    }
  },
  { immediate: true }
);

const canShowPhoto = computed(() => {
  const target = renderedItem.value;
  if (!target || target.isInactive || target.isArchived) return false;
  if (target.location && !isActiveLocation(target.location)) return false;
  return Boolean(target.photoUrl) && !imgFailed.value;
});

const hasBeratEp = computed(
  () => typeof renderedItem.value?.ep === "number" && renderedItem.value.ep > 0
);

function handleImgError() {
  imgFailed.value = true;
  imgLoaded.value = true;
  isZoomed.value = false;
}

function toggleZoom() {
  if (!canShowPhoto.value || !imgLoaded.value) return;
  isZoomed.value = !isZoomed.value;
}

function copyCode() {
  const code = renderedItem.value?.barcode;
  if (!code) return;
  navigator.clipboard?.writeText(code);
  copied.value = true;
  liveAnnouncement.value = `Barcode ${code} disalin ke papan klip.`;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copied.value = false;
  }, 1600);
}

// Fallback light-dismiss for browsers without <dialog closedby="any">
let pressedOutside = false;
function isOutsideDialog(event, dialog) {
  const rect = dialog.getBoundingClientRect();
  return (
    event.clientX < rect.left ||
    event.clientX > rect.right ||
    event.clientY < rect.top ||
    event.clientY > rect.bottom
  );
}

function onPointerDown(event) {
  const dialog = dialogRef.value;
  if (!dialog || !dialog.open) return;
  pressedOutside = isOutsideDialog(event, dialog);
}

function onPointerUp(event) {
  const dialog = dialogRef.value;
  if (!dialog || !dialog.open) return;
  if (pressedOutside && isOutsideDialog(event, dialog)) {
    requestClose();
  }
  pressedOutside = false;
}

onMounted(() => {
  const dialog = dialogRef.value;
  if (dialog && typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("pointerdown", onPointerDown);
    dialog.addEventListener("pointerup", onPointerUp);
  }
});

onUnmounted(() => {
  clearTimeout(copyTimer);
  clearTimeout(clearRenderedTimer);
  const dialog = dialogRef.value;
  if (dialog) {
    dialog.removeEventListener("pointerdown", onPointerDown);
    dialog.removeEventListener("pointerup", onPointerUp);
  }
});
</script>

<style>
/* Unscoped rules required for top-layer ::backdrop and @starting-style */
.melati-photo-dialog {
  margin: auto;
  padding: 0;
  border: 1px solid rgba(15, 23, 42, 0.12);
  border-radius: 1.25rem;
  background: #ffffff;
  color: #0f172a;
  inline-size: min(860px, calc(100dvw - 1.5rem));
  max-inline-size: 100%;
  max-block-size: calc(100dvh - 1.5rem);
  overflow: auto;
  box-shadow:
    0 24px 48px -12px rgba(15, 23, 42, 0.28),
    0 8px 20px -6px rgba(15, 23, 42, 0.14);
  opacity: 0;
  transition-property: opacity, transform, display, overlay;
  transition-duration: 0.24s;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  transition-behavior: allow-discrete;
}

.melati-photo-dialog:modal {
  overscroll-behavior: contain;
}

.melati-photo-dialog[open] {
  display: flex;
  flex-direction: column;
}

.melati-photo-dialog[open]:where(:not([data-closing])) {
  opacity: 1;

  @starting-style {
    opacity: 0;
  }

  @media (prefers-reduced-motion: no-preference) {
    transform: translateY(0) scale(1);

    @starting-style {
      transform: translateY(10px) scale(0.96);
    }
  }
}

@media (prefers-reduced-motion: no-preference) {
  .melati-photo-dialog {
    transform: translateY(10px) scale(0.96);
  }
}

.melati-photo-dialog::backdrop {
  overflow: hidden;
  overscroll-behavior: contain;
  background-color: rgba(15, 23, 42, 0);
  backdrop-filter: blur(0px);
  transition-property: background-color, backdrop-filter, display, overlay;
  transition-duration: 0.24s;
  transition-timing-function: cubic-bezier(0.22, 1, 0.36, 1);
  transition-behavior: allow-discrete;
}

.melati-photo-dialog[open]:where(:not([data-closing]))::backdrop {
  background-color: rgba(15, 23, 42, 0.62);
  backdrop-filter: blur(4px);

  @starting-style {
    background-color: rgba(15, 23, 42, 0);
    backdrop-filter: blur(0px);
  }
}

@media (prefers-reduced-motion: reduce) {
  .melati-photo-dialog,
  .melati-photo-dialog::backdrop {
    transition-duration: 0.1s;
  }
}

@media (forced-colors: active) {
  .melati-photo-dialog {
    border: 2px solid CanvasText;
  }
}
</style>

<style scoped>
.preview-shell {
  --target-size: 32px;
  display: flex;
  flex-direction: column;
  inline-size: 100%;
  container: preview-modal / inline-size;
}

@media (pointer: coarse) {
  .preview-shell {
    --target-size: 44px;
  }
}

.preview-header {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.875rem 1.25rem;
  background: linear-gradient(135deg, #1e293b 0%, #312e81 55%, #3f37c9 100%);
  color: #ffffff;
  border-bottom: 2px solid rgba(200, 169, 110, 0.65);
}

.preview-header-main {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-inline-size: 0;
}

.preview-brand-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 2.125rem;
  block-size: 2.125rem;
  border-radius: 0.625rem;
  background: rgba(200, 169, 110, 0.2);
  border: 1px solid rgba(200, 169, 110, 0.45);
  color: #f3dfb6;
  font-size: 1rem;
  flex-shrink: 0;
}

.preview-barcode-cluster {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.5rem;
  min-inline-size: 0;
}

.preview-barcode-code {
  font-size: 1rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #ffffff;
  font-variant-numeric: tabular-nums;
}

.preview-loc-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  padding: 0.2rem 0.625rem;
  border-radius: 9999px;
  background: rgba(255, 255, 255, 0.14);
  border: 1px solid rgba(255, 255, 255, 0.26);
  color: #f8fafc;
  font-size: 0.75rem;
  font-weight: 600;
  line-height: 1.2;
}

.preview-loc-dot {
  inline-size: 0.42rem;
  block-size: 0.42rem;
  border-radius: 9999px;
  background: #e9c987;
  flex-shrink: 0;
}

.preview-close-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-inline-size: var(--target-size);
  min-block-size: var(--target-size);
  padding: 0.375rem;
  border-radius: 9999px;
  border: 1px solid rgba(255, 255, 255, 0.24);
  background: rgba(255, 255, 255, 0.1);
  color: #ffffff;
  font-size: 0.875rem;
  cursor: pointer;
  flex-shrink: 0;
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.preview-close-icon-btn:hover {
  background: rgba(255, 255, 255, 0.22);
  border-color: rgba(255, 255, 255, 0.45);
}

.preview-close-icon-btn:focus-visible {
  outline: 2px solid #f3dfb6;
  outline-offset: 2px;
}

.preview-body {
  display: grid;
  grid-template-columns: 1fr;
}

@container preview-modal (inline-size >= 640px) {
  .preview-body {
    grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
  }
}

.preview-stage {
  position: relative;
  display: grid;
  grid-template-rows: minmax(0, 1fr);
  min-block-size: 280px;
  max-block-size: 460px;
  background:
    radial-gradient(circle at 50% 42%, #ffffff 0%, #f1f5f9 68%, #e2e8f0 100%);
  border-bottom: 1px solid #e2e8f0;
  overflow: hidden;
}

@container preview-modal (inline-size >= 640px) {
  .preview-stage {
    min-block-size: 380px;
    border-bottom: 0;
    border-inline-end: 1px solid #e2e8f0;
  }
}

.preview-stage-scroll {
  display: grid;
  place-items: center;
  inline-size: 100%;
  min-block-size: 0;
  max-block-size: 100%;
  padding: 1.25rem;
  overflow: hidden;
}

.preview-stage-scroll.is-zoomed {
  overflow: auto;
  place-items: start;
  scrollbar-gutter: stable;
  overscroll-behavior: contain;
}

.preview-skeleton {
  position: relative;
  display: grid;
  place-items: center;
  inline-size: 100%;
  aspect-ratio: 4 / 3;
  max-block-size: 340px;
  border-radius: 0.875rem;
  background: #e2e8f0;
  overflow: hidden;
}

.preview-skeleton-icon {
  font-size: 2rem;
  color: #64748b;
  opacity: 0.55;
  z-index: 1;
}

.preview-skeleton-shimmer {
  position: absolute;
  inset: 0;
  background: linear-gradient(
    105deg,
    transparent 20%,
    rgba(255, 255, 255, 0.65) 50%,
    transparent 80%
  );
  transform: translateX(-100%);
}

@media (prefers-reduced-motion: no-preference) {
  .preview-skeleton-shimmer {
    animation: preview-shimmer 1.3s ease-in-out infinite;
  }
}

@keyframes preview-shimmer {
  to {
    transform: translateX(100%);
  }
}

.preview-photo {
  display: block;
  max-inline-size: 100%;
  max-block-size: 380px;
  object-fit: contain;
  border-radius: 0.875rem;
  box-shadow: 0 10px 28px -8px rgba(15, 23, 42, 0.22);
  border: 1px solid rgba(15, 23, 42, 0.08);
  opacity: 0;
  cursor: zoom-in;
  transition: opacity 0.2s ease;
}

.preview-photo.is-loaded {
  opacity: 1;
}

.preview-photo:not(.is-loaded) {
  position: absolute;
  pointer-events: none;
}

.preview-photo.is-zoomed {
  inline-size: 165%;
  max-inline-size: none;
  max-block-size: none;
  cursor: zoom-out;
}

.preview-zoom-btn {
  position: absolute;
  inset-block-end: 0.75rem;
  inset-inline-end: 0.75rem;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-block-size: var(--target-size);
  padding: 0.3rem 0.75rem;
  border-radius: 9999px;
  border: 1px solid rgba(15, 23, 42, 0.2);
  background: rgba(255, 255, 255, 0.92);
  backdrop-filter: blur(6px);
  color: #0f172a;
  font-size: 0.75rem;
  font-weight: 600;
  cursor: pointer;
  box-shadow: 0 4px 12px rgba(15, 23, 42, 0.14);
  transition: background-color 0.15s ease, border-color 0.15s ease;
}

.preview-zoom-btn:hover {
  background: #ffffff;
  border-color: #3f37c9;
  color: #3f37c9;
}

.preview-zoom-btn:focus-visible {
  outline: 2px solid #3f37c9;
  outline-offset: 2px;
}

.preview-empty-photo {
  text-align: center;
  padding: 2rem 1rem;
  max-inline-size: 26ch;
}

.preview-empty-icon-ring {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 3.5rem;
  block-size: 3.5rem;
  border-radius: 9999px;
  background: rgba(100, 116, 139, 0.12);
  border: 1px solid rgba(100, 116, 139, 0.22);
  color: #475569;
  font-size: 1.5rem;
  margin-block-end: 0.75rem;
}

.preview-empty-title {
  margin: 0 0 0.25rem;
  font-size: 0.9375rem;
  font-weight: 700;
  color: #334155;
}

.preview-empty-sub {
  margin: 0;
  font-size: 0.8125rem;
  line-height: 1.45;
  color: #475569;
  text-wrap: pretty;
}

.preview-details {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 1.25rem;
  padding: 1.375rem 1.5rem;
  background: #ffffff;
}

.preview-details-content {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.preview-meta-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.preview-category-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.25rem 0.75rem;
  border-radius: 9999px;
  background: #eef2ff;
  border: 1px solid rgba(63, 55, 201, 0.22);
  color: #312e81;
  font-size: 0.75rem;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.preview-copy-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-block-size: var(--target-size);
  padding: 0.3rem 0.85rem;
  border-radius: 9999px;
  border: 1px solid #738298;
  background: #ffffff;
  color: #1e293b;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
}

.preview-copy-btn:hover {
  background: #f8fafc;
  border-color: #3f37c9;
  color: #3f37c9;
}

.preview-copy-btn.is-copied {
  background: #ecfdf5;
  border-color: #059669;
  color: #047857;
}

.preview-copy-btn:focus-visible {
  outline: 2px solid #3f37c9;
  outline-offset: 2px;
}

.preview-item-title {
  margin: 0;
  font-size: 1.15rem;
  font-weight: 700;
  line-height: 1.35;
  color: #0f172a;
  text-wrap: balance;
  overflow-wrap: break-word;
}

.preview-sync-notice {
  display: flex;
  align-items: flex-start;
  gap: 0.5rem;
  padding: 0.625rem 0.75rem;
  border-radius: 0.625rem;
  background: #fffbeb;
  border: 1px solid rgba(217, 119, 6, 0.35);
  color: #92400e;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.preview-metrics-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(105px, 1fr));
  gap: 0.625rem;
}

.preview-metric-tile {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.65rem 0.75rem;
  border-radius: 0.75rem;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.preview-metric-tile.is-primary-metric {
  background: linear-gradient(180deg, rgba(200, 169, 110, 0.14) 0%, rgba(200, 169, 110, 0.05) 100%);
  border-color: rgba(168, 137, 78, 0.35);
}

.preview-metric-label {
  font-size: 0.7rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: #475569;
}

.preview-metric-value {
  font-size: 1.02rem;
  font-weight: 700;
  line-height: 1.25;
  color: #0f172a;
  font-variant-numeric: tabular-nums;
}

.preview-spec-list {
  margin: 0;
  border-radius: 0.75rem;
  border: 1px solid #e2e8f0;
  background: #ffffff;
  overflow: hidden;
}

.preview-spec-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.6rem 0.85rem;
  font-size: 0.85rem;
}

.preview-spec-row + .preview-spec-row {
  border-top: 1px solid #f1f5f9;
}

.preview-spec-row dt {
  margin: 0;
  font-weight: 600;
  color: #475569;
  flex-shrink: 0;
}

.preview-spec-row dd {
  margin: 0;
  font-weight: 600;
  color: #0f172a;
  text-align: end;
  overflow-wrap: break-word;
}

.preview-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding-top: 0.875rem;
  border-top: 1px solid #f1f5f9;
}

.preview-esc-hint {
  font-size: 0.75rem;
  color: #475569;
}

.preview-esc-hint kbd {
  padding: 0.1rem 0.375rem;
  border-radius: 0.3rem;
  border: 1px solid #cbd5e1;
  background: #f8fafc;
  color: #334155;
  font-size: 0.72rem;
  font-family: inherit;
}

.preview-close-btn {
  min-inline-size: 5.5rem;
  min-block-size: max(2.35rem, var(--target-size));
  padding: 0.45rem 1.25rem;
  border-radius: 9999px;
  border: 1px solid #334155;
  background: #1e293b;
  color: #ffffff;
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  margin-inline-start: auto;
  transition: background-color 0.15s ease, transform 0.15s ease;
}

.preview-close-btn:hover {
  background: #0f172a;
}

.preview-close-btn:focus-visible {
  outline: 2px solid #3f37c9;
  outline-offset: 2px;
}

@media (max-width: 575.98px) {
  .preview-esc-hint {
    display: none;
  }
}

@media (forced-colors: active) {
  .preview-header {
    background: Canvas;
    color: CanvasText;
    border-bottom: 1px solid CanvasText;
  }
  .preview-metric-tile,
  .preview-spec-list,
  .preview-copy-btn,
  .preview-close-btn,
  .preview-close-icon-btn {
    border: 1px solid ButtonText;
  }
}
</style>
