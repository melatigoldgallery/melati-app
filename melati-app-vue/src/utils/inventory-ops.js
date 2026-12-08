import {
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
