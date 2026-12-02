import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCatalogItems,
  formatKadar,
  formatWeight,
  getBarcodePhotoUrl,
  getCatalogFilterOptions,
  kadarPercentToKarat,
  matchesRincianSearch,
  resolveSyncedLastCheckedAt,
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
