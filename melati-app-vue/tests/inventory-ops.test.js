import test from "node:test";
import assert from "node:assert/strict";
import { canonicalizeLocation } from "../src/utils/catalog-search.js";
import {
  canSkipDiscrepancyAutoResolve,
  chunkArray,
  planDiscrepancyLakuMoves,
  runAutoResolveDiscrepancies,
  runSyncStockCounter,
} from "../src/utils/inventory-ops.js";

const DELETE_MARKER = Symbol("DELETE_FIELD");

test("runSyncStockCounter syncs typed category details, cleans stale keys, and clears details on default mode", async () => {
  let written = null;
  let invalidated = false;

  // Color/Hala category: updates both quantity and subtype details, including LAINNYA remainder & stale key deletion
  const resTyped = await runSyncStockCounter({
    mainCat: "KALUNG",
    canonicalLoc: "barang-display",
    petugas: "Admin",
    detailTypes: ["HIJAU", "BIRU", "PUTIH", "PINK", "KUNING"],
    countTotal: async () => 12,
    countDetailType: async (dt) => ({ HIJAU: 2, BIRU: 3, PUTIH: 5, PINK: 0, KUNING: 1 }[dt] || 0),
    readStockDoc: async () => ({
      KALUNG: {
        quantity: 16,
        details: { PUTIH: 12, LEGACY_COLOR: 4 },
        history: [],
      },
    }),
    writeStockDoc: async (catObj) => {
      written = catObj;
    },
    deleteFieldSentinel: () => DELETE_MARKER,
    onAfterSync: () => {
      invalidated = true;
    },
    nowIso: "2026-12-03T00:00:00.000Z",
  });

  assert.equal(resTyped.totalCount, 12);
  assert.equal(resTyped.previousQty, 16);
  assert.equal(written.quantity, 12);
  assert.deepEqual(written.details, {
    HIJAU: 2,
    BIRU: 3,
    PUTIH: 5,
    PINK: 0,
    KUNING: 1,
    LAINNYA: 1,
    LEGACY_COLOR: DELETE_MARKER,
  });
  assert.equal(written.history[0].diff, -4);
  assert.equal(invalidated, true);

  // Default category: clears leftover details map cleanly
  let writtenDefault = null;
  await runSyncStockCounter({
    mainCat: "CINCIN",
    canonicalLoc: "posting",
    detailTypes: null,
    countTotal: async () => 5,
    countDetailType: async () => 0,
    readStockDoc: async () => ({ CINCIN: { quantity: 7, details: { PUTIH: 7 }, history: [] } }),
    writeStockDoc: async (catObj) => {
      writtenDefault = catObj;
    },
    deleteFieldSentinel: () => DELETE_MARKER,
    nowIso: "2026-12-03T00:00:00.000Z",
  });
  assert.equal(writtenDefault.quantity, 5);
  assert.equal(writtenDefault.details, DELETE_MARKER);
});

test("planDiscrepancyLakuMoves deduplicates barcodes, canonicalizes locations, and skips already-sold items", () => {
  const { uniqueBarcodes, moves, stockDeltas } = planDiscrepancyLakuMoves({
    unresolvedDiscs: [
      { id: "d1", barcode: "k-001", webLocation: "display" },
      { id: "d2", barcode: "K-001", webLocation: "display" },
      { id: "d3", barcode: "C-002", webLocation: "posting" },
      { id: "d4", barcode: "C-003", webLocation: "brankas" },
    ],
    barcodeStatesByCode: {
      "K-001": { isHistory: true, data: { category: "KALUNG", detailType: "PUTIH", location: "display" } },
      "C-002": { isHistory: false, data: { location: "laku", category: "CINCIN" } },
      "C-003": { isHistory: false, data: { location: "belum-posting" } },
    },
    canonicalizeLoc: canonicalizeLocation,
    resolveFallbackCategory: (bc) => (bc.startsWith("C") ? "CINCIN" : "KALUNG"),
  });

  assert.deepEqual(uniqueBarcodes, ["K-001", "C-002", "C-003"]);
  assert.equal(moves.length, 2);
  assert.equal(moves[0].origin, "barang-display");
  assert.equal(moves[0].isHistory, true);
  assert.equal(moves[1].origin, "posting");
  assert.equal(moves[1].category, "CINCIN");
  assert.deepEqual(stockDeltas, {
    "barang-display": { KALUNG: { count: 1, details: { PUTIH: 1 } } },
    posting: { CINCIN: { count: 1, details: {} } },
  });
});

test("runAutoResolveDiscrepancies skips when listener guarantees zero unresolved, else chunks queries (<=30) and batches (<=400)", async () => {
  // 1. Live listener with <50 docs and 0 unresolved skips queries
  assert.equal(
    canSkipDiscrepancyAutoResolve(
      { isSubscribed: true, loading: false, currentFloorId: "L1", subscribedCount: 12, unresolvedCount: 0 },
      "L1"
    ),
    true
  );
  // Listener truncated at 50 docs must NOT skip
  assert.equal(
    canSkipDiscrepancyAutoResolve(
      { isSubscribed: true, loading: false, currentFloorId: "L1", subscribedCount: 50, unresolvedCount: 0 },
      "L1"
    ),
    false
  );

  const skipped = await runAutoResolveDiscrepancies({
    floorId: "L1",
    barcodeIds: ["C-1"],
    shouldSkip: () => true,
    fetchUnresolvedRefsByChunk: async () => {
      throw new Error("Should not query Firestore when skipped");
    },
    commitRefChunk: async () => {
      throw new Error("Should not commit when skipped");
    },
  });
  assert.deepEqual(skipped, { resolvedCount: 0, skipped: true, queriedChunks: 0, committedBatches: 0 });

  // 2. 65 unique barcodes -> 3 query chunks (30, 30, 5), returning 450 refs -> 2 write batches (400, 50)
  const ids = [];
  for (let i = 1; i <= 65; i++) {
    ids.push(`C-${i}`, `c-${i}`);
  }
  const queriedSizes = [];
  const committedSizes = [];

  const result = await runAutoResolveDiscrepancies({
    floorId: "L2",
    barcodeIds: ids,
    pemindah: "Kasir",
    nowValue: "NOW_TS",
    shouldSkip: () => false,
    fetchUnresolvedRefsByChunk: async (chunk) => {
      queriedSizes.push(chunk.length);
      if (chunk[0] === "C-1") {
        return Array.from({ length: 450 }, (_, idx) => ({ path: `disc/d_${idx}` }));
      }
      return [{ path: "disc/d_0" }]; // duplicate across chunks gets deduped
    },
    commitRefChunk: async (refs, payload) => {
      committedSizes.push(refs.length);
      assert.equal(payload.resolved, true);
      assert.equal(payload.resolvedBy, "Kasir");
      assert.equal(payload.nowValue, undefined);
      assert.equal(payload.resolvedAt, "NOW_TS");
    },
  });

  assert.deepEqual(queriedSizes, [30, 30, 5]);
  assert.deepEqual(committedSizes, [400, 50]);
  assert.deepEqual(result, { resolvedCount: 450, skipped: false, queriedChunks: 3, committedBatches: 2 });
  assert.equal(chunkArray([1, 2, 3, 4, 5], 2).length, 3);
});
