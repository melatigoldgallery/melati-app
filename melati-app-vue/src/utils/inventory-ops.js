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
