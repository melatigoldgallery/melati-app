import test from "node:test";
import assert from "node:assert/strict";
import { canonicalizeLocation } from "../src/utils/catalog-search.js";
import {
  buildPostSaleStockMap,
  canSkipDiscrepancyAutoResolve,
  chunkArray,
  extractSaleStockLines,
  filterStaffOptions,
  getScopedStockCacheKey,
  getStockScopeCollections,
  hasMatchingMutasiBarcodeData,
  isCautionDestinationLocation,
  isPrimaryDestinationLocation,
  loadCategoryBarcodesWithCountGuard,
  normalizeExternalStockConfig,
  partitionDestinationLocations,
  planDiscrepancyLakuMoves,
  resolveDefaultDestinationNote,
  resolveScopedCards,
  resolveScopedTableRows,
  runAutoResolveDiscrepancies,
  runSyncStockCounter,
  shouldSyncMutasiBarcodeDoc,
  summarizeBarcodeOrigins,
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

test("loadCategoryBarcodesWithCountGuard skips full fetch when serverCount matches local index and caches session marker", async () => {
  let fullFetches = 0;
  let countChecks = 0;
  let reconciled = 0;
  const memoryMap = new Map();
  const sessStore = new Map();
  const mockStorage = {
    getItem: (k) => sessStore.get(k) || null,
    setItem: (k, v) => sessStore.set(k, v),
  };

  const localItems = [{ barcode: "C-1" }, { barcode: "C-2" }];
  const forceMatched = await loadCategoryBarcodesWithCountGuard({
    force: true,
    hasLocalIndex: true,
    canonicalLoc: "brankas",
    stockQty: 2,
    rawStamp: "ts1",
    mismatchKey: "L1:brankas:CINCIN",
    memoryMap,
    storage: mockStorage,
    getLocalItems: () => localItems,
    fetchServerCount: async () => {
      countChecks++;
      return 2;
    },
    fetchServerItems: async () => {
      fullFetches++;
      return [];
    },
    reconcileLocal: async () => {
      reconciled++;
    },
  });
  assert.equal(forceMatched.length, 2);
  assert.equal(countChecks, 1);
  assert.equal(fullFetches, 0);
  assert.equal(reconciled, 0);

  // Mismatch with stockQty=3 while serverCount matches local index (counter drift) should check once and cache in sessionStorage.
  countChecks = 0;
  await loadCategoryBarcodesWithCountGuard({
    force: false,
    hasLocalIndex: true,
    canonicalLoc: "brankas",
    stockQty: 3,
    rawStamp: "ts2",
    mismatchKey: "L1:brankas:CINCIN",
    memoryMap: new Map(),
    storage: mockStorage,
    getLocalItems: () => localItems,
    fetchServerCount: async () => {
      countChecks++;
      return 2;
    },
    fetchServerItems: async () => {
      fullFetches++;
      return [];
    },
    reconcileLocal: async () => {
      reconciled++;
    },
  });
  assert.equal(countChecks, 1);
  assert.equal(fullFetches, 0);

  // Repeat open with empty memoryMap still respects sessionStorage marker -> 0 server calls.
  await loadCategoryBarcodesWithCountGuard({
    force: false,
    hasLocalIndex: true,
    canonicalLoc: "brankas",
    stockQty: 3,
    rawStamp: "ts2",
    mismatchKey: "L1:brankas:CINCIN",
    memoryMap: new Map(),
    storage: mockStorage,
    getLocalItems: () => localItems,
    fetchServerCount: async () => {
      countChecks++;
      return 2;
    },
    fetchServerItems: async () => {
      fullFetches++;
      return [];
    },
  });
  assert.equal(countChecks, 1);
});

test("mutasi barcode no-op guards and kotak sale extraction helpers behave accurately", () => {
  assert.equal(shouldSyncMutasiBarcodeDoc(["manual", "CINCIN", null, 123], { mainCat: "CINCIN", detailType: null }), false);
  assert.equal(shouldSyncMutasiBarcodeDoc(["brankas", "CINCIN", null, 123], { mainCat: "CINCIN", detailType: null }), true);
  assert.equal(shouldSyncMutasiBarcodeDoc(null, { mainCat: "CINCIN", detailType: null }), true);

  assert.equal(
    hasMatchingMutasiBarcodeData(
      { location: "manual", category: "KALUNG", detailType: "PUTIH", in_display: false, in_mutasi: false },
      { mainCat: "KALUNG", detailType: "PUTIH" },
    ),
    true,
  );
  assert.equal(
    hasMatchingMutasiBarcodeData(
      { location: "manual", category: "KALUNG", detailType: "PUTIH", in_display: true, in_mutasi: false },
      { mainCat: "KALUNG", detailType: "PUTIH" },
    ),
    false,
  );

  // Kotak-only and plain manual without lock require zero stock lines
  assert.deepEqual(
    extractSaleStockLines([{ tipe: "manual", kode: "K1" }], { jenisPenjualan: "manual" }),
    [],
  );

  const lines = extractSaleStockLines(
    [{ tipe: "aksesoris", kode: "AK-01", qty: 2 }],
    { jenisPenjualan: "aksesoris" },
  );
  assert.equal(lines.length, 1);
  const running = new Map([["ak-01::aksesoris", 8]]);
  const postMap = buildPostSaleStockMap(
    [{ kode: "AK-01", stokAkhir: 10 }, { kode: "AK-02", stokAkhir: 5 }],
    [{ ...lines[0], stockKey: "ak-01::aksesoris" }],
    running,
  );
  assert.equal(postMap.get("AK-01"), 8);
  assert.equal(postMap.get("AK-02"), 5);
});

test("external event stock helpers normalize dynamic label, restrict rows to brankas & display, and isolate collections/cache", () => {
  assert.deepEqual(normalizeExternalStockConfig(), { enabled: false, label: "Ayu Gold" });
  assert.deepEqual(
    normalizeExternalStockConfig({ enabled: true, label: "  UBS Event  " }),
    { enabled: true, label: "UBS Event" },
  );

  const allRows = [
    { key: "brankas", label: "Brankas Utama", enabled: true, order: 1 },
    { key: "posting", label: "Belum Posting", enabled: true, order: 2 },
    { key: "barang-display", label: "Etalase Display", enabled: false, order: 3 },
    { key: "admin", label: "Admin WA1", enabled: true, order: 4 },
    { key: "manual", label: "Manual", enabled: true, order: 5 },
  ];
  assert.deepEqual(
    resolveScopedTableRows(allRows, "toko").map((r) => r.key),
    ["brankas", "posting", "admin", "manual"],
  );
  assert.deepEqual(resolveScopedTableRows(allRows, "external"), [
    { key: "brankas", label: "Brankas Utama", enabled: true, order: 1 },
    { key: "barang-display", label: "Etalase Display", enabled: true, order: 2 },
    { key: "admin", label: "Admin", enabled: true, order: 3 },
  ]);

  assert.deepEqual(getStockScopeCollections("toko"), {
    scope: "toko",
    stocksCollection: "stocks",
    logsCollection: "dailyStockLogs",
    reportsCollection: "daily_stock_reports",
  });
  assert.deepEqual(getStockScopeCollections("external"), {
    scope: "external",
    stocksCollection: "externalStocks",
    logsCollection: "externalDailyStockLogs",
    reportsCollection: "externalDailyStockReports",
  });

  assert.equal(getScopedStockCacheKey("melati-stock-cache-v2", "l1", "toko"), "melati-stock-cache-v2:L1");
  assert.equal(getScopedStockCacheKey("melati-stock-cache-v2", "L1", "external"), "melati-stock-cache-v2:L1:external");
  assert.equal(getScopedStockCacheKey("melati-stock-cache-v2", "", "external"), "");

  const storeCards = [
    { id: "KALUNG", label: "Kalung", type: "color", detailMode: "color", enabled: true, showInSummary: true, colorStart: "#111111", colorEnd: "#222222" },
    { id: "LIONTIN", label: "Liontin", type: "color", detailMode: "color", enabled: false, showInSummary: true },
    { id: "HALA & SDW", label: "HALA & SDW", type: "hala", detailMode: "hala", enabled: true, showInSummary: true },
    { id: "STOK KOMPUTER", label: "STOK KOMPUTER", type: "computer", detailMode: "default", enabled: true, showInSummary: false },
  ];
  assert.deepEqual(resolveScopedCards(storeCards, "toko").map((c) => c.id), ["KALUNG", "HALA & SDW", "STOK KOMPUTER"]);
  const eventCards = resolveScopedCards(storeCards, "external", "Ayu Gold");
  assert.deepEqual(
    eventCards.map((c) => c.id),
    ["KALUNG", "LIONTIN", "ANTING", "CINCIN", "GELANG", "GIWANG", "STOK KOMPUTER"],
  );
  assert.deepEqual(
    eventCards.slice(0, 6).map((c) => c.label),
    ["Kalung", "Liontin", "ANTING", "CINCIN", "GELANG", "GIWANG"],
  );
  assert.deepEqual(
    eventCards.slice(0, 6).map((c) => c.summaryLabel),
    [
      "Kalung Ayu Gold",
      "Liontin Ayu Gold",
      "ANTING AYU GOLD",
      "CINCIN AYU GOLD",
      "GELANG AYU GOLD",
      "GIWANG AYU GOLD",
    ],
  );
  assert.equal(eventCards.slice(0, 6).every((c) => c.type === "simple" && c.detailMode === "default" && c.enabled && c.showInSummary), true);
  assert.equal(eventCards[0].colorStart, "#111111");
  assert.equal(eventCards[6].type, "computer");
});

test("partitionDestinationLocations separates primary vs other locations and flags caution targets", () => {
  const rows = [
    { key: "barang-display", label: "Display", enabled: true },
    { key: "brankas", label: "Stok Brankas", enabled: true },
    { key: "posting", label: "Belum Posting", enabled: true },
    { key: "sudah-posting", label: "Sudah Posting", enabled: true },
    { key: "barang-rusak", label: "Rusak / Batu Lepas", enabled: true },
    { key: "manual", label: "Manual", enabled: true },
    { key: "keep-staf", label: "Keep Staf", enabled: true },
    { key: "jenis-9", label: "Owner", enabled: true },
    { key: "kode-bermasalah", label: "Kode Bermasalah", enabled: true },
    { key: "disabled-loc", label: "Nonaktif", enabled: false },
  ];

  const { primary, other } = partitionDestinationLocations(rows, true);
  assert.deepEqual(
    primary.map((r) => r.key),
    ["brankas", "posting", "sudah-posting", "barang-display"],
  );
  assert.deepEqual(
    other.map((r) => r.key),
    ["keep-staf", "jenis-9", "barang-rusak", "kode-bermasalah", "mutasi"],
  );
  assert.equal(other.some((r) => r.key === "manual"), false);
  assert.equal(other.find((r) => r.key === "barang-rusak")?.caution, true);
  assert.equal(other.find((r) => r.key === "kode-bermasalah")?.caution, true);
  assert.equal(other.find((r) => r.key === "mutasi")?.caution, true);
  assert.equal(other.find((r) => r.key === "keep-staf")?.caution, false);

  assert.equal(resolveDefaultDestinationNote("brankas", "Stok Brankas"), "Restok");
  assert.equal(resolveDefaultDestinationNote("posting", "Belum Posting"), "Restok");
  assert.equal(resolveDefaultDestinationNote("sudah-posting", "Sudah Posting"), "Sudah Posting");
  assert.equal(resolveDefaultDestinationNote("barang-display", "Display"), "Dipajang");
  assert.equal(resolveDefaultDestinationNote("barang-rusak", "Rusak / Batu Lepas"), "Rusak / Batu Lepas");
  assert.equal(resolveDefaultDestinationNote("admin", "Admin"), "Wishlist Customer");
  assert.equal(resolveDefaultDestinationNote("dp", "DP"), "Wishlist Customer");
  assert.equal(resolveDefaultDestinationNote("keep-staf", "Keep Staf"), "Keep Staf");
  assert.equal(resolveDefaultDestinationNote("jenis-9", "Owner"), "Owner / Contoh Custom");
  assert.equal(resolveDefaultDestinationNote("kode-bermasalah", "Kode Bermasalah"), "Kode Bermasalah");
  assert.equal(resolveDefaultDestinationNote("mutasi", "Mutasi"), "Mutasi");
  assert.equal(resolveDefaultDestinationNote("lainnya", "Lainnya"), "Lainnya");

  assert.equal(isPrimaryDestinationLocation("display"), true);
  assert.equal(isPrimaryDestinationLocation("belum-posting"), true);
  assert.equal(isPrimaryDestinationLocation("rusak"), false);
  assert.equal(isCautionDestinationLocation("barang-rusak", "Rusak / Batu Lepas"), true);
  assert.equal(isCautionDestinationLocation("dp", "DP"), false);

  assert.deepEqual(
    summarizeBarcodeOrigins(
      [
        { exists: true, location: "belum-posting" },
        { exists: true, location: "posting" },
        { exists: true, location: "brankas" },
        { exists: false },
      ],
      true,
    ),
    [
      { key: "posting", count: 2 },
      { key: "brankas", count: 1 },
      { key: "sistem_baru", count: 1 },
    ],
  );

  assert.deepEqual(
    filterStaffOptions(["Halimah", "Alim", "Salim", "Budi"], "alim"),
    ["Alim", "Halimah", "Salim"],
  );
  assert.deepEqual(
    filterStaffOptions(["Alimuddin", "Halimah"], "ALIM"),
    ["Alimuddin", "Halimah"],
  );
  assert.deepEqual(filterStaffOptions(["Budi", "Ani"], ""), ["Budi", "Ani"]);
});
