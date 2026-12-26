import test from "node:test";
import assert from "node:assert/strict";
import {
  applyRecentDeletedToMaps,
  buildCatalogItems,
  collectArchiveCandidateMonths,
  countBarcodesByLocAndCat,
  countBarcodeDetailsByLocAndCat,
  buildSummaryDetailBreakdown,
  filterBarcodesFromLocsMap,
  formatKadar,
  formatWeight,
  getBarcodePhotoUrl,
  getCatalogFilterOptions,
  hasFeatureUserAccess,
  isDisplayBarcodeRestricted,
  kadarPercentToKarat,
  matchesRincianSearch,
  resolveCatalogSyncPlan,
  resolveSyncedLastCheckedAt,
  resolveTupleLastUpdatedMs,
  reconcileCategoryDetailsCounts,
  applyDetailsDeltas,
  applyCategoryDecrementUpdate,
  extractLatestPhysicalStockStamp,
  isStockStampSynced,
  validateCatalogSearchFilters,
  resolveCatalogLengthLabel,
  extractCatalogModelLabel,
  matchesCatalogBreakdownFilter,
  buildCatalogBreakdown,
  searchCatalogItems,
  summarizeCatalogResults,
} from "../src/utils/catalog-search.js";

const SAMPLE_DETAILS = {
  "CM-007116": {
    n: "CINCIN CHUBBY LOVE GOLD",
    b: 1.01,
    ep: 0,
    k: 33.33,
    s: "15",
    sm: 15,
    sx: 15,
    p: "LG 15",
    nr: "10072023",
    pv: 2,
    pt: "a9f3c1e2",
  },
  "KM-001000": {
    n: "KALUNG FLOWER ROSE",
    b: 3.45,
    ep: 0,
    k: 37.5,
    s: "16-17cm",
    sm: 16,
    sx: 17,
    p: "MJJ 16-17CM",
    nr: "20082024",
    pv: 0,
    pt: "",
  },
  "C-NOATTR": {
    n: "CINCIN POLOS TANPA PABRIK",
    b: null,
    ep: 0,
    k: null,
    s: "",
    sm: null,
    sx: null,
    p: "",
    nr: "",
    pv: 0,
    pt: "",
  },
  "CM-SOLD": {
    n: "CINCIN TERJUAL",
    b: 2.0,
    ep: 0,
    k: 37.5,
    s: "12",
    sm: 12,
    sx: 12,
    p: "SIZE 12",
    nr: "",
    pv: 1,
    pt: "deadbeef",
  },
};

const SAMPLE_LOCS = {
  "CM-007116": ["brankas", "CINCIN", null],
  "KM-001000": ["display", "KALUNG", "PUTIH"],
  "C-NOATTR": ["posting", "CINCIN", null],
  "C-WAITINGSYNC": ["brankas", "CINCIN", null],
  "CM-SOLD": ["laku", "CINCIN", null],
};

test("buildCatalogItems excludes inactive locations and guards photo URLs", () => {
  const items = buildCatalogItems(SAMPLE_DETAILS, SAMPLE_LOCS, "L2", {
    bucket: "sistem-antrian-76aa8.firebasestorage.app",
  });

  const barcodes = items.map((i) => i.barcode);
  assert.equal(barcodes.includes("CM-SOLD"), false);
  assert.equal(barcodes.includes("C-WAITINGSYNC"), true);

  const ring = items.find((i) => i.barcode === "CM-007116");
  assert.equal(ring.location, "brankas");
  assert.ok(ring.photoUrl.includes("CM-007116.webp"));
  assert.ok(ring.photoUrl.includes("token=a9f3c1e2"));
  assert.ok(ring.photoUrl.includes("v=2"));

  const necklace = items.find((i) => i.barcode === "KM-001000");
  assert.equal(necklace.location, "barang-display");
  assert.equal(necklace.photoUrl, "");

  assert.equal(
    getBarcodePhotoUrl("L2", "CM-SOLD", SAMPLE_DETAILS["CM-SOLD"], "laku", {
      bucket: "sistem-antrian-76aa8.firebasestorage.app",
    }),
    ""
  );
});

test("searchCatalogItems filters accurately and rejects null values on numeric filters", () => {
  const items = buildCatalogItems(SAMPLE_DETAILS, SAMPLE_LOCS, "L2", {
    bucket: "sistem-antrian-76aa8.firebasestorage.app",
  });

  // Unfiltered shows all 4 active items (including C-NOATTR and C-WAITINGSYNC)
  assert.equal(searchCatalogItems(items, { location: "all_active" }).length, 4);

  // Numeric weight trap check: null <= 5 must NOT match C-NOATTR or C-WAITINGSYNC
  const maxWeightMatches = searchCatalogItems(items, { beratMax: 5 });
  assert.deepEqual(
    maxWeightMatches.map((i) => i.barcode),
    ["CM-007116", "KM-001000"]
  );

  // Combined multi-attribute search + size range matching ("17" matches "16-17cm")
  const combo = searchCatalogItems(items, {
    query: "FLOWER",
    location: "barang-display",
    category: "KALUNG",
    kadar: 9,
    beratMin: 3,
    beratMax: 4,
    sizeQuery: "17",
  });
  assert.deepEqual(
    combo.map((i) => i.barcode),
    ["KM-001000"]
  );
  assert.equal(searchCatalogItems(items, { kadar: "8K" }).map((i) => i.barcode).join(","), "CM-007116");

  // Filter options strip empty/null values and convert % to rounded integer karats
  const opts = getCatalogFilterOptions(items);
  assert.deepEqual(opts.kadars, [8, 9]);
  assert.deepEqual(opts.sizes, ["15", "16-17cm"]);
});

test("searchCatalogItems and normalizeDetailRecord match bracelet diameters across Pabrik/Keterangan formats and query styles", () => {
  const details = {
    "GM-PLAIN": { n: "GELANG CARTIER GOLD", b: 4.5, ep: 0, k: 37.5, s: "", sm: null, sx: null, p: "UBS 5.4", nr: "" },
    "GM-D": { n: "GELANG BANGLE GOLD", b: 5.1, ep: 0, k: 37.5, s: "", sm: null, sx: null, p: "KH D 5.4", nr: "" },
    "GM-D2": { n: "GELANG OVAL GOLD", b: 5.0, ep: 0, k: 37.5, s: "", sm: null, sx: null, p: "UBS D5.4", nr: "" },
    "GM-CM": { n: "GELANG SIEM GOLD", b: 4.8, ep: 0, k: 37.5, s: "5.4cm", sm: 5.4, sx: 5.4, p: "BTG 5.4 CM", nr: "" },
    "GM-KET": { n: "GELANG POLOS D5.4", b: 4.2, ep: 0, k: 37.5, s: "", sm: null, sx: null, p: "UBS", nr: "" },
    "GM-OTHER": { n: "GELANG BANGLE GOLD", b: 5.2, ep: 0, k: 37.5, s: "", sm: null, sx: null, p: "UBS D5.6", nr: "" },
    "GM-RANGE": { n: "GELANG RANTAI", b: 3.1, ep: 0, k: 37.5, s: "", sm: null, sx: null, p: "CP 14-17", nr: "" },
  };
  const locs = {
    "GM-PLAIN": ["barang-display", "GELANG", null],
    "GM-D": ["barang-display", "GELANG", null],
    "GM-D2": ["brankas", "GELANG", null],
    "GM-CM": ["posting", "GELANG", null],
    "GM-KET": ["barang-display", "GELANG", null],
    "GM-OTHER": ["barang-display", "GELANG", null],
    "GM-RANGE": ["barang-display", "GELANG", null],
  };
  const items = buildCatalogItems(details, locs, "L2");
  const expected54 = ["GM-CM", "GM-D", "GM-D2", "GM-KET", "GM-PLAIN"];

  for (const sizeQuery of ["5.4", "5,4", "5.4cm", "5.4 cm", "5.4 CM", "5,4 cm", "D5.4", "d 5.4", "D5,4", "D5.4cm", "D 5.4 cm", "diameter 5.4"]) {
    const hits = searchCatalogItems(items, { category: "GELANG", sizeQuery }).map((i) => i.barcode);
    assert.deepEqual(hits, expected54, `Failed for sizeQuery="${sizeQuery}"`);
  }

  // Substring "cm" only matches items formatted with "cm"
  assert.deepEqual(
    searchCatalogItems(items, { category: "GELANG", sizeQuery: "cm" }).map((i) => i.barcode),
    ["GM-CM", "GM-D", "GM-D2", "GM-KET", "GM-OTHER"]
  );

  // Raw un-normalized objects passed directly to searchCatalogItems also fall back cleanly
  const rawHit = searchCatalogItems(
    [{ barcode: "GM-RAW", location: "brankas", category: "GELANG", n: "GELANG", p: "KH D 5.4", s: "" }],
    { sizeQuery: "5.4" }
  );
  assert.deepEqual(rawHit.map((i) => i.barcode), ["GM-RAW"]);

  // Range query (with or without cm) matches overlapping ranges
  for (const rangeQuery of ["15 - 16", "15-16cm", "16cm-17cm", "16 - 17 cm"]) {
    assert.deepEqual(
      searchCatalogItems(items, { category: "GELANG", sizeQuery: rangeQuery }).map((i) => i.barcode),
      ["GM-RANGE"],
      `Failed for rangeQuery="${rangeQuery}"`
    );
  }
  assert.equal(resolveCatalogLengthLabel(items.find((i) => i.barcode === "GM-D")), "D5.4cm");
  assert.equal(resolveCatalogLengthLabel(items.find((i) => i.barcode === "GM-PLAIN")), "5.4cm");
});

test("matchesRincianSearch and display formatters handle missing values and karat conversion cleanly", () => {
  assert.equal(formatWeight(null), "-");
  assert.equal(formatWeight(0), "-");
  assert.equal(formatWeight(1.01), "1.01 gr");
  assert.equal(formatKadar(null), "-");
  assert.equal(formatKadar(33.33), "8K");
  assert.equal(formatKadar(37.5), "9K");
  assert.equal(kadarPercentToKarat(41.67), 10);
  assert.equal(kadarPercentToKarat(41.7), 10);
  assert.equal(kadarPercentToKarat(71.83), 17);
  assert.equal(kadarPercentToKarat(91.67), 22);
  assert.equal(kadarPercentToKarat(0), null);

  const row = { barcode: "CM-007116" };
  assert.equal(matchesRincianSearch(row, SAMPLE_DETAILS["CM-007116"], "CHUBBY 15"), true);
  assert.equal(matchesRincianSearch(row, SAMPLE_DETAILS["CM-007116"], "8K"), true);
  assert.equal(matchesRincianSearch(row, SAMPLE_DETAILS["CM-007116"], "33.33"), true);
  assert.equal(matchesRincianSearch(row, null, "CM-007"), true);
  assert.equal(matchesRincianSearch(row, null, "FLOWER"), false);
});

test("summarizeCatalogResults aggregates pcs count and handles missing weights safely", () => {
  const items = buildCatalogItems(SAMPLE_DETAILS, SAMPLE_LOCS, "L2", {
    bucket: "sistem-antrian-76aa8.firebasestorage.app",
  });

  // 4 active items total: CM-007116 (1.01g), KM-001000 (3.45g), C-NOATTR (null), C-WAITINGSYNC (null)
  assert.deepEqual(summarizeCatalogResults(items), {
    totalCount: 4,
    totalWeightGrams: 4.46,
    weighedCount: 2,
    hasPartialWeight: true,
  });

  // Fully weighed subset
  const weighedOnly = items.filter((i) => typeof i.b === "number" && i.b > 0);
  assert.deepEqual(summarizeCatalogResults(weighedOnly), {
    totalCount: 2,
    totalWeightGrams: 4.46,
    weighedCount: 2,
    hasPartialWeight: false,
  });

  // Unweighed / empty edge cases
  assert.deepEqual(summarizeCatalogResults([]), {
    totalCount: 0,
    totalWeightGrams: 0,
    weighedCount: 0,
    hasPartialWeight: false,
  });
  assert.deepEqual(summarizeCatalogResults([{ barcode: "X", b: null }, { barcode: "Y", b: 0 }]), {
    totalCount: 2,
    totalWeightGrams: 0,
    weighedCount: 0,
    hasPartialWeight: false,
  });
});

test("resolveSyncedLastCheckedAt honors newer stored check only when IDB base exists", () => {
  assert.equal(resolveSyncedLastCheckedAt(null, 5000), 0);
  assert.equal(resolveSyncedLastCheckedAt({ lastCheckedAt: 1000 }, 5000), 1000);
  assert.equal(
    resolveSyncedLastCheckedAt({ lastCheckedAt: 1000, locVersion: "v1" }, 5000),
    5000
  );
  assert.equal(
    resolveSyncedLastCheckedAt({ lastCheckedAt: 8000, detailsVersion: "d1" }, 5000),
    8000
  );
  assert.equal(resolveSyncedLastCheckedAt({ lastCheckedAt: -1, locVersion: "v1" }, "bad"), 0);
});

test("filterBarcodesFromLocsMap supports 3/4-element tuples, location aliases, and updatedSec timestamps", () => {
  const locs = {
    "KM-2": ["display", "KALUNG", "BIRU", 1796000100],
    "KM-1": ["barang-display", "KALUNG", "PUTIH"],
    "CM-1": ["barang-display", "CINCIN", null, 1796000200],
  };

  const rows = filterBarcodesFromLocsMap(locs, "KALUNG", ["barang-display", "display"], 1796000000000);
  assert.deepEqual(
    rows.map((r) => [r.barcode, r.location, r.detailType, r.lastUpdated]),
    [
      ["KM-1", "barang-display", "PUTIH", 1796000000000],
      ["KM-2", "barang-display", "BIRU", 1796000100000],
    ]
  );
  assert.equal(resolveTupleLastUpdatedMs(["brankas", "CINCIN", null, 1234], 9999), 1234000);
  assert.equal(resolveTupleLastUpdatedMs(["brankas", "CINCIN", null], 9999), 9999);
});

test("applyRecentDeletedToMaps removes deleted keys newer than sinceMs and tracks maxDeletedMs", () => {
  const locs = { "C-1": ["barang-display", "CINCIN", null], "C-2": ["brankas", "CINCIN", null] };
  const details = { "C-1": { n: "A" }, "C-2": { n: "B" } };

  const res = applyRecentDeletedToMaps(
    locs,
    details,
    { "C-1": 2000, "C-2": 900 },
    1000
  );
  assert.equal(res.removedCount, 2);
  assert.equal(res.maxDeletedMs, 2000);
  assert.equal(locs["C-1"], undefined);
  assert.equal(details["C-1"], undefined);
  assert.ok(locs["C-2"]);
});

test("collectArchiveCandidateMonths resolves WITA months and month boundaries", () => {
  // Dec 1, 2026 02:30 WITA = Nov 30, 2026 18:30 UTC -> boundary day <= 3 includes 2026-11
  const boundaryMs = Date.UTC(2026, 10, 30, 18, 30, 0);
  const candidates = collectArchiveCandidateMonths([boundaryMs], ["2026-12", "2026-11", "2026-10"]);
  assert.deepEqual(candidates, ["2026-12", "2026-11"]);

  // Empty hints fallback
  const fallback = collectArchiveCandidateMonths([], ["2026-11", "2026-10"], Date.UTC(2026, 10, 15, 5, 0, 0));
  assert.deepEqual(fallback, ["2026-11"]);
});

test("hasFeatureUserAccess allows supervisor by default and checks allowlist case-insensitively", () => {
  assert.equal(hasFeatureUserAccess([], "supervisor", { username: "budi" }), true);
  assert.equal(hasFeatureUserAccess([], "staff", { username: "supervisor" }), true);
  assert.equal(hasFeatureUserAccess([], "admin", { username: "kasir1" }), false);
  assert.equal(hasFeatureUserAccess(["Kasir1"], "staff", { username: "kasir1" }), true);
  assert.equal(hasFeatureUserAccess(["admin@melati.id"], "admin", { username: "other", email: "Admin@Melati.id" }), true);
  assert.equal(hasFeatureUserAccess(["kasir1"], "staff", null), false);
});

test("isDisplayBarcodeRestricted limits display barcode rincian to username supervisor only", () => {
  assert.equal(isDisplayBarcodeRestricted("barang-display", { username: "supervisor" }), false);
  assert.equal(isDisplayBarcodeRestricted("display", { username: "Supervisor" }), false);
  assert.equal(isDisplayBarcodeRestricted("barang-display", { uid: "legacy_supervisor", username: "" }), false);
  assert.equal(
    isDisplayBarcodeRestricted("barang-display", { username: "spv2", displayName: "Supervisor", role: "supervisor" }),
    true
  );
  assert.equal(isDisplayBarcodeRestricted("barang-display", { username: "admin", role: "admin" }), true);
  assert.equal(isDisplayBarcodeRestricted("barang-display", null), true);
  assert.equal(isDisplayBarcodeRestricted("brankas", { username: "admin" }), false);
  assert.equal(isDisplayBarcodeRestricted("posting", null), false);
});

test("resolveCatalogSyncPlan skips details when disallowed and catches up when permitted", () => {
  const nowMs = 1_000_000;
  const cooldownMs = 5 * 60 * 1000;

  // Unauthorized first sync runs location sync only without detail payload
  assert.deepEqual(
    resolveCatalogSyncPlan({ lastCheckedAt: 0, lastDetailsCheckedAt: 0 }, { syncDetails: false, nowMs, cooldownMs }),
    { shouldSync: true, effectiveSyncDetails: false }
  );

  // Subsequent unauthorized call within cooldown skips everything
  assert.deepEqual(
    resolveCatalogSyncPlan({ lastCheckedAt: nowMs - 60_000, lastDetailsCheckedAt: 0 }, { syncDetails: false, nowMs, cooldownMs }),
    { shouldSync: false, effectiveSyncDetails: false }
  );

  // Authorized user on same browser triggers immediate details catchup
  assert.deepEqual(
    resolveCatalogSyncPlan({ lastCheckedAt: nowMs - 60_000, lastDetailsCheckedAt: 0 }, { syncDetails: true, nowMs, cooldownMs }),
    { shouldSync: true, effectiveSyncDetails: true }
  );

  // Event-driven barcode delta within cooldown syncs locations without re-querying catalogDeltas
  assert.deepEqual(
    resolveCatalogSyncPlan(
      { lastCheckedAt: nowMs - 60_000, lastDetailsCheckedAt: nowMs - 60_000 },
      { needsEventSync: true, syncDetails: true, nowMs, cooldownMs }
    ),
    { shouldSync: true, effectiveSyncDetails: false }
  );
});

test("reconcileCategoryDetailsCounts reconciles subtype counts and preserves exact totalCount", () => {
  assert.deepEqual(
    reconcileCategoryDetailsCounts(10, { HIJAU: 3, BIRU: 2, PUTIH: 5, PINK: 0, KUNING: 0 }),
    { HIJAU: 3, BIRU: 2, PUTIH: 5, PINK: 0, KUNING: 0 }
  );

  assert.deepEqual(
    reconcileCategoryDetailsCounts(7, { KA: 2, LA: 3, AN: 0 }),
    { KA: 2, LA: 3, AN: 0, LAINNYA: 2 }
  );
});

test("applyCategoryDecrementUpdate decrements quantity, details, and prepends capped history", () => {
  const { currentQty, newQty, updatedCategory } = applyCategoryDecrementUpdate(
    { quantity: 10, details: { PUTIH: 6, KUNING: 4 }, history: [] },
    {
      count: 2,
      detailCounts: { PUTIH: 2 },
      petugas: "Supervisor",
      keterangan: "Resolusi Selisih",
      origin: "posting",
      destination: "laku",
      timestampIso: "2026-12-03T00:00:00.000Z",
    }
  );
  assert.equal(currentQty, 10);
  assert.equal(newQty, 8);
  assert.deepEqual(updatedCategory.details, { PUTIH: 4, KUNING: 4 });
  assert.equal(updatedCategory.history[0].quantity, 2);
  assert.equal(updatedCategory.history[0].origin, "posting");
});

test("extractLatestPhysicalStockStamp skips stok-komputer and detects any physical timestamp change", () => {
  assert.deepEqual(
    extractLatestPhysicalStockStamp({
      "stok-komputer": { ANTING: { quantity: 50, lastUpdated: "2026-12-03T12:00:00.000Z" } },
    }),
    { expectedMinAtMs: 0, stampValue: "" }
  );

  const stampA = extractLatestPhysicalStockStamp({
    "stok-komputer": { ANTING: { quantity: 50, lastUpdated: "2026-12-03T15:00:00.000Z" } },
    brankas: { ANTING: { quantity: 30, lastUpdated: "2026-12-03T10:00:00.000Z" } },
    posting: { CINCIN: { quantity: 10, lastUpdated: "2026-12-03T09:00:00.000Z" } },
  });
  const stampB = extractLatestPhysicalStockStamp({
    "stok-komputer": { ANTING: { quantity: 55, lastUpdated: "2026-12-03T16:00:00.000Z" } },
    brankas: { ANTING: { quantity: 29, lastUpdated: "2026-12-03T10:00:30.000Z" } },
    posting: { CINCIN: { quantity: 10, lastUpdated: "2026-12-03T09:00:00.000Z" } },
  });
  const stampEarlierLocUpdated = extractLatestPhysicalStockStamp({
    brankas: { ANTING: { quantity: 29, lastUpdated: "2026-12-03T10:00:30.000Z" } },
    posting: { CINCIN: { quantity: 9, lastUpdated: "2026-12-03T09:05:00.000Z" } },
  });

  assert.equal(stampA.expectedMinAtMs, Date.parse("2026-12-03T10:00:00.000Z"));
  assert.equal(stampB.expectedMinAtMs, Date.parse("2026-12-03T10:00:30.000Z"));
  assert.notEqual(stampA.stampValue, stampB.stampValue);
  assert.notEqual(stampB.stampValue, stampEarlierLocUpdated.stampValue);
});

test("isStockStampSynced prevents clock-skew false positives and flags newer stock changes", () => {
  const stampMs = 1_796_277_630_900;
  // Acknowledged stamp stays synced even if server barcode commit timestamp is 200ms earlier
  assert.equal(
    isStockStampSynced({
      stampValue: `${stampMs}:123`,
      expectedMinAtMs: stampMs,
      hasAckedKey: true,
      ackedStampValue: `${stampMs}:123`,
      lastBarcodesAtMs: stampMs - 200,
    }),
    true
  );

  // Newer background sale updates stampValue -> immediately marked pending
  assert.equal(
    isStockStampSynced({
      stampValue: `${stampMs + 30000}:456`,
      expectedMinAtMs: stampMs + 30000,
      hasAckedKey: true,
      ackedStampValue: `${stampMs}:123`,
      lastBarcodesAtMs: stampMs + 30000,
    }),
    false
  );

  // Cold state not yet acked with older index
  assert.equal(
    isStockStampSynced({
      stampValue: `${stampMs}:123`,
      expectedMinAtMs: stampMs,
      hasAckedKey: false,
      lastBarcodesAtMs: stampMs - 60000,
    }),
    false
  );
});

test("validateCatalogSearchFilters requires category and location unless name or barcode query is filled", () => {
  assert.equal(validateCatalogSearchFilters({ category: "", location: "all_active", query: "" }).valid, false);
  assert.equal(validateCatalogSearchFilters({ category: "CINCIN", location: "all_active", query: "" }).valid, false);
  assert.equal(validateCatalogSearchFilters({ category: "", location: "brankas", kadar: "37.5", query: "" }).valid, false);
  assert.equal(validateCatalogSearchFilters({ category: "CINCIN", location: "brankas", query: "" }).valid, true);
  assert.equal(validateCatalogSearchFilters({ category: "", location: "all_active", query: "cartier" }).valid, true);
  assert.equal(validateCatalogSearchFilters({ category: "", location: "all_active", query: "CM-007116" }).valid, true);
});

test("resolveCatalogLengthLabel and extractCatalogModelLabel normalize real jewelry patterns", () => {
  assert.equal(resolveCatalogLengthLabel({ category: "KALUNG", s: "", p: "UBS 50" }), "50cm");
  assert.equal(resolveCatalogLengthLabel({ category: "KALUNG", s: "", p: "AYU 37-43" }), "37-43cm");
  assert.equal(resolveCatalogLengthLabel({ category: "GELANG", s: "17", p: "P 17" }), "17cm");
  assert.equal(resolveCatalogLengthLabel({ category: "GELANG", s: "", p: "UBS D5.2" }), "D5.2cm");
  assert.equal(resolveCatalogLengthLabel({ category: "GELANG", s: "", p: "CP 14-17" }), "14-17cm");
  assert.equal(resolveCatalogLengthLabel({ category: "CINCIN", s: "10", p: "SIZE 10" }), "10");

  assert.equal(extractCatalogModelLabel({ n: "KALUNG RANTAI LILIT KOREA GOLD" }), "LILIT KOREA");
  assert.equal(extractCatalogModelLabel({ n: "KALUNG ANAK LILIT KOREA GOLD" }), "LILIT KOREA");
  assert.equal(extractCatalogModelLabel({ n: "KALUNG RANTAI HOLOW KOS" }), "RANTAI KOSONGAN");
  assert.equal(extractCatalogModelLabel({ n: "LIONTIN HURUF H BT AD" }), "HURUF");
  assert.equal(extractCatalogModelLabel({ n: "LIONTIN LOGAM MULIA ANTAM" }), "LOGAM MULIA");
  assert.equal(extractCatalogModelLabel({ n: "ANTING SOLITARE 6PRONG KWTN PTH" }), "SOLITAIRE");
  assert.equal(extractCatalogModelLabel({ n: "GELANG VANCLEEF WHITE GOLD" }), "VAN CLEEF");
});

test("buildCatalogBreakdown and matchesCatalogBreakdownFilter handle CINCIN, KALUNG (top 10 + otherModels), LIONTIN, and HALA", () => {
  const ringItems = [
    { barcode: "C1", category: "CINCIN", s: "12" },
    { barcode: "C2", category: "CINCIN", s: "10" },
    { barcode: "C3", category: "CINCIN", s: "10" },
    { barcode: "C4", category: "CINCIN", s: "" },
    { barcode: "C5", category: "CINCIN", s: "1" },
    { barcode: "C6", category: "CINCIN", s: "6" },
    { barcode: "C7", category: "CINCIN", s: "4.5" },
    { barcode: "C8", category: "CINCIN", s: "7" },
  ];
  const ringSummary = buildCatalogBreakdown(ringItems, "CINCIN");
  assert.equal(ringSummary.mode, "ring_size");
  assert.deepEqual(
    ringSummary.rows.map((r) => [r.label, r.count]),
    [
      ["Uk 7", 1],
      ["Uk 10", 2],
      ["Uk 12", 1],
      ["Cincin Bayi / Anak", 4],
    ]
  );
  assert.equal(ringItems.filter((it) => matchesCatalogBreakdownFilter(it, ringSummary.rows[3].filter)).length, 4);
  assert.equal(ringItems.filter((it) => matchesCatalogBreakdownFilter(it, ringSummary.rows[0].filter)).length, 1);

  const kalungItems = [
    ...Array.from({ length: 6 }, (_, i) => ({
      barcode: `K42-${i}`,
      category: "KALUNG",
      n: "KALUNG RANTAI LILIT KOREA GOLD",
      s: "42cm",
      p: "HWT 42CM",
    })),
    ...Array.from({ length: 2 }, (_, i) => ({
      barcode: `K55-${i}`,
      category: "KALUNG",
      n: "KALUNG ANAK LILIT KOREA GOLD",
      s: "",
      p: "UBS 55",
    })),
    ...Array.from({ length: 11 }, (_, idx) => ({
      barcode: `KM-${idx}`,
      category: "KALUNG",
      n: `KALUNG MODEL_${String(idx + 1).padStart(2, "0")} GOLD`,
      s: "45cm",
      p: "UBS 45CM",
    })),
  ];
  const kalungSummary = buildCatalogBreakdown(kalungItems, "KALUNG");
  assert.equal(kalungSummary.mode, "model_length");
  assert.equal(kalungSummary.rows.length, 10);
  assert.equal(kalungSummary.rows[0].label, "LILIT KOREA");
  assert.equal(kalungSummary.rows[0].count, 8);
  assert.deepEqual(
    kalungSummary.rows[0].lengths.map((l) => [l.label, l.count]),
    [
      ["42cm", 6],
      ["55cm", 2],
    ]
  );
  assert.equal(kalungSummary.otherModelsCount, 2);
  assert.equal(kalungSummary.otherItemsCount, 2);
  assert.equal(kalungSummary.otherFilter?.kind, "otherModels");
  assert.equal(
    kalungItems.filter((it) => matchesCatalogBreakdownFilter(it, kalungSummary.rows[0].lengths[1].filter)).length,
    2
  );
  assert.equal(
    kalungItems.filter((it) => matchesCatalogBreakdownFilter(it, kalungSummary.otherFilter)).length,
    2
  );

  // HALA fallback by detailType when details are absent
  const halaItems = [
    { barcode: "HL1", category: "HALA & SDW", detailType: "KA", hasDetail: false },
    { barcode: "HL2", category: "HALA & SDW", detailType: "KA", hasDetail: false },
    { barcode: "HL3", category: "HALA & SDW", detailType: "CA", hasDetail: false },
  ];
  const halaSummary = buildCatalogBreakdown(halaItems, "HALA & SDW", {
    detailTypeLabels: { KA: "Kalung", CA: "Cincin" },
  });
  assert.equal(halaSummary.mode, "detail_type");
  assert.equal(halaSummary.missingDetailsOnly, true);
  assert.deepEqual(
    halaSummary.rows.map((r) => [r.label, r.count]),
    [
      ["Kalung", 2],
      ["Cincin", 1],
    ]
  );

  assert.equal(buildCatalogBreakdown([{ barcode: "B1", category: "BERLIAN" }], "BERLIAN"), null);
});

test("countBarcodesByLocAndCat matches filterBarcodesFromLocsMap across location aliases and detailType variants", () => {
  const locs = {
    "K-1": ["display", "kalung", "putih", 100],
    "K-2": ["barang-display", "KALUNG", null, 101],
    "K-3": ["barang-display", "kalung", "Biru", 102],
    "C-1": ["belum-posting", "CINCIN", null, 103],
    "C-2": ["posting", "cincin", null, 104],
    "G-1": ["dp", "GELANG", null, 105],
    "G-2": ["DP", "gelang", null, 106],
    "A-1": ["rusak", "ANTING", null, 107],
    "BAD-1": "not-an-array",
    "BAD-2": ["", "KALUNG", null, 108],
    "BAD-3": ["brankas", "", null, 109],
    "  ": ["brankas", "CINCIN", null, 110],
  };

  const counts = countBarcodesByLocAndCat(locs);
  assert.deepEqual(counts, {
    "barang-display": { KALUNG: 3 },
    posting: { CINCIN: 2 },
    dp: { GELANG: 2 },
    "barang-rusak": { ANTING: 1 },
  });

  assert.equal(counts["barang-display"].KALUNG, filterBarcodesFromLocsMap(locs, "KALUNG", ["barang-display", "display"]).length);
  assert.equal(counts.posting.CINCIN, filterBarcodesFromLocsMap(locs, "CINCIN", ["posting", "belum-posting", "belum_posting"]).length);
  assert.equal(counts.dp.GELANG, filterBarcodesFromLocsMap(locs, "GELANG", ["DP"]).length);
  assert.equal(counts["barang-rusak"].ANTING, filterBarcodesFromLocsMap(locs, "ANTING", ["barang-rusak", "rusak"]).length);
});

test("applyDetailsDeltas and applyCategoryDecrementUpdate normalize case and fall back to LAINNYA", () => {
  assert.deepEqual(
    applyDetailsDeltas({ PUTIH: 1, LAINNYA: 3 }, { putih: -1, biru: -1 }, 1),
    { PUTIH: 0, LAINNYA: 1 }
  );

  const { currentQty, newQty, updatedCategory } = applyCategoryDecrementUpdate(
    { quantity: 5, details: { PUTIH: 2, LAINNYA: 3 }, history: [] },
    {
      count: 3,
      detailCounts: { putih: 1, kuning: 1 },
      petugas: "Supervisor",
      keterangan: "Resolusi",
      origin: "barang-display",
      destination: "laku",
      timestampIso: "2026-12-16T00:00:00.000Z",
    }
  );
  assert.equal(currentQty, 5);
  assert.equal(newQty, 2);
  assert.deepEqual(updatedCategory.details, { PUTIH: 1, LAINNYA: 1 });
});

test("countBarcodeDetailsByLocAndCat counts per-subtype details across location aliases", () => {
  const locs = {
    "K-1": ["display", "kalung", "biru", 100],
    "K-2": ["brankas", "KALUNG", "biru", 101],
    "K-3": ["brankas", "kalung", null, 102],
    "K-4": ["belum-posting", "kalung", "putih", 103],
    "BAD": "invalid",
  };

  assert.deepEqual(countBarcodeDetailsByLocAndCat(locs), {
    "barang-display": { KALUNG: { BIRU: 1 } },
    brankas: { KALUNG: { BIRU: 1, __NONE__: 1 } },
    posting: { KALUNG: { PUTIH: 1 } },
  });
});

test("buildSummaryDetailBreakdown computes klop, kurang, lebih, barcode-on/off, and unclassified rows", () => {
  const tableRows = [
    { key: "brankas", label: "Stok Brankas", enabled: true },
    { key: "barang-display", label: "Display", enabled: true },
  ];
  const stockData = {
    "barang-display": {
      KALUNG: { quantity: 10, details: { BIRU: 9, HIJAU: 1 } },
    },
    brankas: {
      KALUNG: { quantity: 99, details: { BIRU: 90, HIJAU: 9 } },
    },
    "stok-komputer": {
      KALUNG: { quantity: 112, details: { BIRU: 100, HIJAU: 10, PUTIH: 2 } },
    },
  };

  // 1. Barcode OFF: all locations read from stockData
  const offResult = buildSummaryDetailBreakdown({
    category: "KALUNG",
    detailMode: "color",
    types: ["HIJAU", "BIRU", "PUTIH"],
    labels: { HIJAU: "Hijau", BIRU: "Biru", PUTIH: "Putih" },
    stockData,
    tableRows,
    barcodeDetailCountsByLocCat: null,
  });
  assert.deepEqual(
    offResult.rows.map((r) => [r.key, r.fisik, r.komputer, r.diff]),
    [
      ["HIJAU", 10, 10, 0],
      ["BIRU", 99, 100, -1],
      ["PUTIH", 0, 2, -2],
    ]
  );
  assert.equal(offResult.totalFisik, 109);
  assert.equal(offResult.totalKomputer, 112);
  assert.equal(offResult.totalDiff, -3);

  // 2. Barcode ON: barang-display stays from stockData, brankas reads barcodeDetailCountsByLocCat (+ unclassified)
  const onResult = buildSummaryDetailBreakdown({
    category: "KALUNG",
    detailMode: "color",
    types: ["HIJAU", "BIRU", "PUTIH"],
    labels: { HIJAU: "Hijau", BIRU: "Biru", PUTIH: "Putih" },
    stockData,
    tableRows,
    barcodeDetailCountsByLocCat: {
      brankas: { KALUNG: { BIRU: 90, HIJAU: 9, PUTIH: 3, __NONE__: 2 } },
      "barang-display": { KALUNG: { BIRU: 999 } }, // must be ignored in favor of stockData["barang-display"]
    },
  });
  assert.deepEqual(
    onResult.rows.map((r) => [r.key, r.fisik, r.komputer, r.diff]),
    [
      ["HIJAU", 10, 10, 0],
      ["BIRU", 99, 100, -1],
      ["PUTIH", 3, 2, 1],
      ["__LAINNYA__", 2, 0, 2],
    ]
  );
  assert.equal(onResult.totalFisik, 114);
  assert.equal(onResult.totalKomputer, 112);
  assert.equal(onResult.totalDiff, 2);
});
