import {
  canonicalizeLocation,
  reconcileCategoryDetailsCounts,
} from "./catalog-search.js";

export function chunkArray(items = [], size = 30) {
  const safeSize = Math.max(1, parseInt(size, 10) || 1);
  const out = [];
  for (let i = 0; i < items.length; i += safeSize) {
    out.push(items.slice(i, i + safeSize));
  }
  return out;
}

/**
 * Determine whether live discrepancy listener guarantees zero unresolved docs on floorId.
 */
export function canSkipDiscrepancyAutoResolve(storeState, floorId = "") {
  if (!storeState || !floorId) return false;
  if (!storeState.isSubscribed || storeState.loading) return false;
  if (storeState.currentFloorId !== floorId) return false;
  const subscribedCount = Number(storeState.subscribedCount) || 0;
  const unresolvedCount = Number(storeState.unresolvedCount) || 0;
  // Listener caps at limit(50); only skip query when the snapshot isn't truncated
  return subscribedCount < 50 && unresolvedCount === 0;
}

/**
 * Auto-resolve open discrepancies using bounded `in` chunks (<=30) and `writeBatch` chunks (<=400).
 */
export async function runAutoResolveDiscrepancies({
  floorId = "",
  barcodeIds = [],
  pemindah = "System (Auto)",
  nowValue = null,
  shouldSkip = null,
  fetchUnresolvedRefsByChunk,
  commitRefChunk,
}) {
  const uniqueIds = [
    ...new Set((barcodeIds || []).map((b) => String(b || "").trim().toUpperCase()).filter(Boolean)),
  ];
  if (uniqueIds.length === 0) {
    return { resolvedCount: 0, skipped: true, queriedChunks: 0, committedBatches: 0 };
  }

  if (typeof shouldSkip === "function" && shouldSkip(floorId)) {
    return { resolvedCount: 0, skipped: true, queriedChunks: 0, committedBatches: 0 };
  }

  const queryChunks = chunkArray(uniqueIds, 30);
  const matchedPerChunk = await Promise.all(
    queryChunks.map((chunk) => fetchUnresolvedRefsByChunk(chunk))
  );

  const uniqueRefs = [];
  const seenKeys = new Set();
  matchedPerChunk.forEach((refs) => {
    (refs || []).forEach((ref, idx) => {
      const key = ref?.path || ref?.id || `${idx}_${uniqueRefs.length}`;
      if (seenKeys.has(key)) return;
      seenKeys.add(key);
      uniqueRefs.push(ref);
    });
  });

  if (uniqueRefs.length === 0) {
    return { resolvedCount: 0, skipped: false, queriedChunks: queryChunks.length, committedBatches: 0 };
  }

  const updatePayload = {
    resolved: true,
    resolvedAt: nowValue,
    resolvedBy: pemindah || "System (Auto)",
    resolutionNote: "sudah dipindah",
  };

  const writeChunks = chunkArray(uniqueRefs, 400);
  for (const refChunk of writeChunks) {
    await commitRefChunk(refChunk, updatePayload);
  }

  return {
    resolvedCount: uniqueRefs.length,
    skipped: false,
    queriedChunks: queryChunks.length,
    committedBatches: writeChunks.length,
  };
}

/**
 * Core stock counter sync workflow supporting scalar + per-subtype `details` reconciliation.
 */
export async function runSyncStockCounter({
  mainCat,
  canonicalLoc,
  petugas = "Supervisor",
  detailTypes = null,
  countTotal,
  countDetailType,
  readStockDoc,
  writeStockDoc,
  deleteFieldSentinel,
  onAfterSync,
  nowIso = new Date().toISOString(),
}) {
  const totalCount = await countTotal();
  const catUpper = String(mainCat || "").trim().toUpperCase();

  let reconciledDetails = null;
  if (Array.isArray(detailTypes) && detailTypes.length > 0) {
    const entries = await Promise.all(
      detailTypes.map(async (dt) => [dt, await countDetailType(dt)])
    );
    reconciledDetails = reconcileCategoryDetailsCounts(totalCount, Object.fromEntries(entries));
  }

  const existingData = (await readStockDoc()) || {};
  const existingCat = existingData[mainCat] || {};
  const previousQty = parseInt(existingCat.quantity, 10) || 0;

  const history = Array.isArray(existingCat.history) ? [...existingCat.history] : [];
  history.unshift({
    quantity: totalCount,
    diff: totalCount - previousQty,
    origin: canonicalLoc,
    destination: canonicalLoc,
    timestamp: nowIso,
    petugas,
    notes: "Sinkronisasi fisik barcode supervisor (Count Aggregation)",
  });

  const updatedCat = {
    ...existingCat,
    quantity: totalCount,
    lastUpdated: nowIso,
    history: history.slice(0, 50),
  };

  if (reconciledDetails) {
    const nextDetails = { ...reconciledDetails };
    if (existingCat.details && typeof existingCat.details === "object") {
      Object.keys(existingCat.details).forEach((k) => {
        if (nextDetails[k] === undefined && typeof deleteFieldSentinel === "function") {
          nextDetails[k] = deleteFieldSentinel();
        }
      });
    }
    updatedCat.details = nextDetails;
  } else if (existingCat.details !== undefined && typeof deleteFieldSentinel === "function") {
    updatedCat.details = deleteFieldSentinel();
  }

  await writeStockDoc(updatedCat);
  onAfterSync?.(catUpper);

  return { totalCount, previousQty, details: reconciledDetails };
}

/**
 * Deduplicate unresolved discrepancy items per barcode and aggregate stock decrements per origin -> category.
 */
export function planDiscrepancyLakuMoves({
  unresolvedDiscs = [],
  barcodeStatesByCode = {},
  canonicalizeLoc,
  resolveFallbackCategory,
}) {
  const discByBarcode = new Map();
  for (const disc of unresolvedDiscs) {
    const bc = String(disc?.barcode || "").trim().toUpperCase();
    if (bc && !discByBarcode.has(bc)) {
      discByBarcode.set(bc, disc);
    }
  }

  const moves = [];
  const stockDeltas = {};

  for (const [bc, disc] of discByBarcode.entries()) {
    const state = barcodeStatesByCode[bc] || {};
    const data = state.data || {};
    const rawLoc = String(data.location || disc.webLocation || "posting").trim();
    const origin = canonicalizeLoc(rawLoc);

    if (origin === "laku") continue;

    const category = String(
      data.category || disc.category || resolveFallbackCategory(bc) || "CINCIN"
    ).toUpperCase();
    const detailType = data.detailType || null;

    moves.push({
      barcode: bc,
      category,
      detailType,
      origin,
      isHistory: Boolean(state.isHistory),
      originalData: data,
    });

    if (!stockDeltas[origin]) stockDeltas[origin] = {};
    if (!stockDeltas[origin][category]) {
      stockDeltas[origin][category] = { count: 0, details: {} };
    }
    stockDeltas[origin][category].count += 1;
    if (detailType) {
      stockDeltas[origin][category].details[detailType] =
        (stockDeltas[origin][category].details[detailType] || 0) + 1;
    }
  }

  return { uniqueBarcodes: Array.from(discByBarcode.keys()), moves, stockDeltas };
}

function readVerifiedMarker(memoryMap, storage, mismatchKey) {
  const memVal = memoryMap?.get(mismatchKey);
  if (memVal) return memVal;
  try {
    const stored = storage?.getItem?.(`melati_mismatch_${mismatchKey}`) || "";
    if (stored && memoryMap) memoryMap.set(mismatchKey, stored);
    return stored;
  } catch {
    return "";
  }
}

function writeVerifiedMarker(memoryMap, storage, mismatchKey, marker) {
  if (memoryMap) memoryMap.set(mismatchKey, marker);
  try {
    storage?.setItem?.(`melati_mismatch_${mismatchKey}`, marker);
  } catch {
    // ignore storage quota errors
  }
}

/**
 * Gate full Firestore barcode fetches behind getCountFromServer() + session mismatch cache.
 */
export async function loadCategoryBarcodesWithCountGuard({
  force = false,
  hasLocalIndex = false,
  canonicalLoc = "",
  stockQty = null,
  rawStamp = "",
  mismatchKey = "",
  memoryMap = null,
  storage = null,
  getLocalItems,
  fetchServerCount,
  fetchServerItems,
  reconcileLocal,
}) {
  if (force) {
    if (hasLocalIndex) {
      const localItems = getLocalItems();
      const serverCount = await fetchServerCount();
      if (serverCount === localItems.length) {
        writeVerifiedMarker(memoryMap, storage, mismatchKey, `${rawStamp}:${stockQty}:${localItems.length}`);
        return localItems;
      }
      const serverItems = await fetchServerItems();
      if (typeof reconcileLocal === "function") await reconcileLocal(serverItems);
      writeVerifiedMarker(memoryMap, storage, mismatchKey, `${rawStamp}:${stockQty}:${serverItems.length}`);
      return serverItems;
    }

    const items = await fetchServerItems();
    writeVerifiedMarker(memoryMap, storage, mismatchKey, `${rawStamp}:${stockQty}:${items.length}`);
    return items;
  }

  if (!hasLocalIndex) {
    return fetchServerItems();
  }

  let items = getLocalItems();
  if (canonicalLoc !== "barang-display" && stockQty !== null && items.length !== stockQty) {
    const mismatchMarker = `${rawStamp}:${stockQty}:${items.length}`;
    if (readVerifiedMarker(memoryMap, storage, mismatchKey) !== mismatchMarker) {
      const serverCount = await fetchServerCount();
      if (serverCount === items.length) {
        writeVerifiedMarker(memoryMap, storage, mismatchKey, mismatchMarker);
      } else {
        const serverItems = await fetchServerItems();
        if (typeof reconcileLocal === "function") await reconcileLocal(serverItems);
        writeVerifiedMarker(memoryMap, storage, mismatchKey, `${rawStamp}:${stockQty}:${serverItems.length}`);
        items = serverItems;
      }
    }
  }

  return items;
}

/**
 * Skip redundant writes to floors/{floorId}/barcodes when catalog index already shows identical manual state.
 */
export function shouldSyncMutasiBarcodeDoc(existingEntry, resolved = {}) {
  if (!Array.isArray(existingEntry)) return true;
  const loc = String(existingEntry[0] || "").trim().toLowerCase();
  const cat = String(existingEntry[1] || "").trim().toUpperCase();
  const dt = existingEntry[2] || null;
  const targetCat = String(resolved.mainCat || "").trim().toUpperCase();
  const targetDt = resolved.detailType || null;
  return loc !== "manual" || cat !== targetCat || dt !== targetDt;
}

export function hasMatchingMutasiBarcodeData(docData, resolved = {}) {
  if (!docData || typeof docData !== "object") return false;
  const targetCat = String(resolved.mainCat || "").trim().toUpperCase();
  const targetDt = resolved.detailType || null;
  return (
    String(docData.location || "").trim().toLowerCase() === "manual" &&
    String(docData.category || "").trim().toUpperCase() === targetCat &&
    (docData.detailType || null) === targetDt &&
    docData.in_display === false &&
    docData.in_mutasi === false
  );
}

/**
 * Extract only cart lines that require stokAksesoris validation & deduction (skips kotak-only / plain manual).
 */
export function extractSaleStockLines(cartItems = [], transactionData = {}) {
  const stockLines = [];
  const transaksiManual =
    String(transactionData?.jenisPenjualan || "")
      .trim()
      .toLowerCase() === "manual";

  for (const item of cartItems || []) {
    const tipe = String(item?.tipe || "").trim().toLowerCase();
    const kode = String(item?.kode || "").trim();
    const kodeLock = String(item?.kodeLock || "").trim();
    const qty = Number(item?.qty ?? 1) || 1;

    if (tipe !== "manual" && kode && kode !== "-") {
      stockLines.push({ source: "sale", kode, qty, kategori: tipe || null, item });
      continue;
    }

    if ((tipe === "manual" || transaksiManual) && kodeLock && kodeLock !== "-") {
      stockLines.push({ source: "lock", kode: kodeLock, qty, kategori: null, item });
    }
  }

  return stockLines;
}

/**
 * Build post-sale kode -> stokAkhir Map directly from pre-fetched report rows + running deductions.
 */
export function buildPostSaleStockMap(stockRows = [], resolvedLines = [], runningStock = new Map()) {
  if (!Array.isArray(resolvedLines) || resolvedLines.length === 0) return null;
  const updated = new Map((stockRows || []).map((row) => [row.kode, row.stokAkhir]));
  for (const line of resolvedLines) {
    if (runningStock?.has(line.stockKey)) {
      updated.set(line.kode, runningStock.get(line.stockKey));
    }
  }
  return updated;
}

const PRIMARY_DESTINATION_ORDER = ["brankas", "posting", "sudah-posting", "barang-display"];
const PRIMARY_DESTINATION_SET = new Set(PRIMARY_DESTINATION_ORDER);
const CAUTION_DESTINATION_RE = /(?:rusak|batu[-_\s]?lepas|bermasalah|mutasi)/i;

export function normalizeDestinationCanonicalKey(locKey = "") {
  const canon = canonicalizeLocation(locKey).toLowerCase();
  if (canon === "stok-brankas" || canon === "stok_brankas" || canon === "stok brankas") return "brankas";
  if (canon === "rusak") return "barang-rusak";
  return canon;
}

export function isPrimaryDestinationLocation(destKey = "") {
  return PRIMARY_DESTINATION_SET.has(normalizeDestinationCanonicalKey(destKey));
}

export function isCautionDestinationLocation(destKey = "", label = "") {
  const canon = normalizeDestinationCanonicalKey(destKey);
  if (canon === "barang-rusak" || canon === "batu-lepas" || canon === "mutasi") return true;
  return CAUTION_DESTINATION_RE.test(`${destKey} ${label}`);
}

/**
 * Split destination options into primary daily locations and secondary/non-routine locations.
 */
export function partitionDestinationLocations(tableRows = [], includeMutasi = true) {
  const seen = new Set();
  const primary = [];
  const other = [];

  const pushRow = (rawRow) => {
    const key = String(rawRow?.key || "").trim();
    if (!key) return;
    const canon = normalizeDestinationCanonicalKey(key);
    // Manual stock location syncs automatically from Mutasi Kode, so exclude it as a scan destination.
    if (!canon || canon === "manual" || seen.has(canon)) return;
    seen.add(canon);

    const label = String(rawRow?.label || key).trim() || key;
    const item = {
      key,
      canonicalKey: canon,
      label,
      isPrimary: PRIMARY_DESTINATION_SET.has(canon),
      caution: isCautionDestinationLocation(key, label),
    };

    if (item.isPrimary) {
      primary.push(item);
    } else {
      other.push(item);
    }
  };

  for (const row of tableRows || []) {
    if (row?.enabled === false) continue;
    pushRow(row);
  }

  if (includeMutasi) {
    pushRow({ key: "mutasi", label: "Mutasi" });
  }

  primary.sort(
    (a, b) => PRIMARY_DESTINATION_ORDER.indexOf(a.canonicalKey) - PRIMARY_DESTINATION_ORDER.indexOf(b.canonicalKey)
  );

  const isRusakItem = (it) =>
    it.canonicalKey === "barang-rusak" ||
    it.canonicalKey === "batu-lepas" ||
    /rusak|batu[-_\s]?lepas/i.test(it.label);
  const isOwnerItem = (it) =>
    it.canonicalKey === "owner" || /\bowner\b/i.test(it.label);

  const rusakItems = other.filter(isRusakItem);
  const orderedOther = other.filter((it) => !isRusakItem(it));
  const ownerIndex = orderedOther.findIndex(isOwnerItem);
  if (rusakItems.length > 0 && ownerIndex !== -1) {
    orderedOther.splice(ownerIndex + 1, 0, ...rusakItems);
    return { primary, other: orderedOther };
  }

  return { primary, other };
}

/**
 * Summarize scanned barcodes by current origin location for pre-submit route preview.
 */
export function summarizeBarcodeOrigins(checkedItems = [], isInputBaruMode = false) {
  const counts = new Map();
  let newCount = 0;

  for (const item of checkedItems || []) {
    if (!item?.exists) {
      if (isInputBaruMode) newCount += 1;
      continue;
    }
    const loc = normalizeDestinationCanonicalKey(item.location) || String(item.location || "").trim();
    if (!loc) continue;
    counts.set(loc, (counts.get(loc) || 0) + 1);
  }

  const groups = Array.from(counts.entries()).map(([key, count]) => ({ key, count }));
  if (newCount > 0) {
    groups.push({ key: "sistem_baru", count: newCount });
  }
  return groups;
}

const DEFAULT_DESTINATION_NOTES = {
  brankas: "Restok",
  posting: "Restok",
  "sudah-posting": "Sudah Posting",
  "barang-display": "Dipajang",
  "barang-rusak": "Rusak / Batu Lepas",
  "batu-lepas": "Rusak / Batu Lepas",
  admin: "Wishlist Customer",
  dp: "Wishlist Customer",
  "keep-staf": "Keep Staf",
  "keep-staff": "Keep Staf",
  owner: "Owner / Contoh Custom",
  "kode-bermasalah": "Kode Bermasalah",
  mutasi: "Mutasi",
};

/**
 * Resolve automatic mutation note from the selected destination key/label.
 */
export function resolveDefaultDestinationNote(destKey = "", destLabel = "") {
  const canon = normalizeDestinationCanonicalKey(destKey);
  if (DEFAULT_DESTINATION_NOTES[canon]) return DEFAULT_DESTINATION_NOTES[canon];
  const normalizedText = `${destKey} ${destLabel}`.toLowerCase();
  if (/keep\s*staff?/.test(normalizedText)) return "Keep Staf";
  if (/\bowner\b/.test(normalizedText)) return "Owner / Contoh Custom";
  if (/kode\s*bermasalah/.test(normalizedText)) return "Kode Bermasalah";
  if (/rusak|batu\s*lepas/.test(normalizedText)) return "Rusak / Batu Lepas";
  return String(destLabel || destKey || "").trim() || "Mutasi Barcode";
}

/**
 * Filter and rank staff names (exact -> prefix -> substring) for quick Enter selection.
 */
export function filterStaffOptions(staffOptions = [], query = "") {
  const q = String(query || "").trim().toLowerCase();
  const list = (staffOptions || []).map((s) => String(s || "").trim()).filter(Boolean);
  if (!q) return list;
  const score = (name) => {
    const low = name.toLowerCase();
    if (low === q) return 0;
    return low.startsWith(q) ? 1 : 2;
  };
  return list
    .filter((name) => name.toLowerCase().includes(q))
    .sort((a, b) => score(a) - score(b) || a.localeCompare(b, "id"));
}

export const EXTERNAL_STOCK_KEYS = Object.freeze(["brankas", "barang-display", "admin"]);

export const EXTERNAL_CARD_IDS = Object.freeze([
  "KALUNG",
  "LIONTIN",
  "ANTING",
  "CINCIN",
  "GELANG",
  "GIWANG",
]);

const EXTERNAL_CARD_COLOR_PRESETS = Object.freeze({
  KALUNG: { colorStart: "#eef7ff", colorEnd: "#8cc8ff" },
  LIONTIN: { colorStart: "#f1f8e9", colorEnd: "#b7ea72" },
  ANTING: { colorStart: "#fff3e0", colorEnd: "#ffd06d" },
  CINCIN: { colorStart: "#eef7ff", colorEnd: "#8cc8ff" },
  GELANG: { colorStart: "#f1f8e9", colorEnd: "#b7ea72" },
  GIWANG: { colorStart: "#fff3e0", colorEnd: "#ffd06d" },
});

export const DEFAULT_EXTERNAL_STOCK = Object.freeze({
  enabled: false,
  label: "Ayu Gold",
});

const EXTERNAL_ROW_LABELS = Object.freeze({
  brankas: "Stok Brankas",
  "barang-display": "Display",
  admin: "Admin",
});

const STOCK_SCOPE_COLLECTIONS = Object.freeze({
  toko: {
    scope: "toko",
    stocksCollection: "stocks",
    logsCollection: "dailyStockLogs",
    reportsCollection: "daily_stock_reports",
  },
  external: {
    scope: "external",
    stocksCollection: "externalStocks",
    logsCollection: "externalDailyStockLogs",
    reportsCollection: "externalDailyStockReports",
  },
});

export function normalizeExternalStockConfig(input = {}) {
  const raw = input && typeof input === "object" ? input : {};
  const label = String(raw.label || "").trim() || DEFAULT_EXTERNAL_STOCK.label;
  return {
    enabled: !!raw.enabled,
    label,
  };
}

export function resolveScopedCards(cards = [], scope = "toko", externalLabel = "") {
  const list = Array.isArray(cards) ? cards : [];
  if (scope !== "external") {
    return list.filter((card) => card && card.enabled);
  }

  const byId = new Map(
    list
      .filter((card) => card && card.id)
      .map((card) => [String(card.id).trim().toUpperCase(), card]),
  );
  const cleanExternalLabel = String(externalLabel || "").trim();

  const scoped = EXTERNAL_CARD_IDS.map((id, index) => {
    const existing = byId.get(id);
    const colors = EXTERNAL_CARD_COLOR_PRESETS[id] || { colorStart: "#eef7ff", colorEnd: "#8cc8ff" };
    const baseLabel = String(existing?.label || "").trim() || id;
    const isAllUpper = baseLabel === baseLabel.toUpperCase() && baseLabel !== baseLabel.toLowerCase();
    const suffix = isAllUpper ? cleanExternalLabel.toUpperCase() : cleanExternalLabel;
    const summaryLabel =
      cleanExternalLabel && !baseLabel.toLowerCase().includes(cleanExternalLabel.toLowerCase())
        ? `${baseLabel} ${suffix}`
        : baseLabel;

    return {
      id,
      label: baseLabel,
      summaryLabel,
      type: "simple",
      detailMode: "default",
      prefixes: [],
      enabled: true,
      showInSummary: true,
      order: index + 1,
      colorStart: existing?.colorStart || colors.colorStart,
      colorEnd: existing?.colorEnd || colors.colorEnd,
    };
  });

  const existingComputer = list.find((card) => card && card.type === "computer");
  scoped.push({
    id: String(existingComputer?.id || "STOK KOMPUTER").trim().toUpperCase(),
    label: String(existingComputer?.label || "STOK KOMPUTER").trim(),
    type: "computer",
    detailMode: "default",
    prefixes: [],
    enabled: true,
    showInSummary: false,
    order: scoped.length + 1,
    colorStart: existingComputer?.colorStart || "#e3f2fd",
    colorEnd: existingComputer?.colorEnd || "#90caf9",
  });

  return scoped;
}

export function resolveScopedTableRows(tableRows = [], scope = "toko", fallbackLabels = EXTERNAL_ROW_LABELS) {
  const rows = Array.isArray(tableRows) ? tableRows : [];
  if (scope !== "external") {
    return rows.filter((row) => row && row.enabled);
  }

  const byKey = new Map(rows.map((row) => [String(row?.key || "").trim(), row]));
  return EXTERNAL_STOCK_KEYS.map((key, index) => {
    const configured = byKey.get(key);
    const label =
      key === "admin"
        ? fallbackLabels[key] || "Admin"
        : String(configured?.label || "").trim() || fallbackLabels[key] || key;
    return {
      key,
      label,
      enabled: true,
      order: index + 1,
    };
  });
}

export function getStockScopeCollections(scope = "toko") {
  return scope === "external" ? STOCK_SCOPE_COLLECTIONS.external : STOCK_SCOPE_COLLECTIONS.toko;
}

export function getScopedStockCacheKey(prefix, floorId = "", scope = "toko") {
  const normFloor = String(floorId || "").trim().toUpperCase();
  if (!normFloor) return "";
  return scope === "external" ? `${prefix}:${normFloor}:external` : `${prefix}:${normFloor}`;
}
