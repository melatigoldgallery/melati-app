import test from "node:test";
import assert from "node:assert/strict";
import {
  deleteBarcodesInBatches,
  executeMutationLogic,
  isRevertOrigin,
  parseBarcodeCategoryAndType,
} from "../functions/helpers/barcode-helpers.js";
import { verifySyncApiKey } from "../functions/services/desktop-sync.js";

function matchesFilter(docData, filter) {
  const val = docData?.[filter.field];
  if (filter.op === "in") return Array.isArray(filter.value) && filter.value.includes(val);
  if (filter.op === "array-contains-any") {
    return Array.isArray(val) && Array.isArray(filter.value) && val.some((x) => filter.value.includes(x));
  }
  if (filter.op === "==") return val === filter.value;
  return false;
}

function createMockFirestore(initialDocs = {}) {
  const store = new Map(Object.entries(initialDocs));
  const queryLog = [];
  const deleteLog = [];
  let autoId = 0;

  function buildQuery(colName, filters = []) {
    const queryObj = {
      isQuery: true,
      colName,
      filters,
      where(field, op, value) {
        return buildQuery(colName, [...filters, { field, op, value }]);
      },
      async get() {
        queryLog.push({ colName, filters });
        const docs = [];
        for (const [docPath, docData] of store.entries()) {
          if (!docPath.startsWith(`${colName}/`)) continue;
          const id = docPath.slice(colName.length + 1);
          if (id.includes("/")) continue;
          if (!filters.every((f) => matchesFilter(docData, f))) continue;
          const ref = { id, collection: colName, path: docPath };
          docs.push({ id, ref, exists: true, data: () => docData });
        }
        return {
          docs,
          size: docs.length,
          forEach(cb) {
            docs.forEach(cb);
          },
        };
      },
    };
    return queryObj;
  }

  const dbFloorRef = {
    collection(colName) {
      const col = buildQuery(colName);
      return {
        ...col,
        isCollection: true,
        path: colName,
        doc(id) {
          const docId = id || `auto_${++autoId}`;
          return { id: docId, collection: colName, path: `${colName}/${docId}` };
        },
      };
    },
  };

  const t = {
    async get(ref) {
      if (ref.isCollection || ref.isQuery) return ref.get();
      const data = store.get(ref.path);
      return { exists: data !== undefined, ref, data: () => data };
    },
    set(ref, data, opts) {
      if (opts?.merge && store.has(ref.path)) {
        const prev = store.get(ref.path);
        const merged = { ...prev };
        for (const [k, v] of Object.entries(data)) {
          if (v && typeof v === "object" && !Array.isArray(v) && v.operand !== undefined) {
            merged[k] = v;
          } else if (k === "recentDeleted" && typeof v === "object" && typeof prev[k] === "object") {
            merged[k] = { ...prev[k], ...v };
          } else {
            merged[k] = v;
          }
        }
        store.set(ref.path, merged);
      } else {
        store.set(ref.path, { ...data });
      }
    },
    update(ref, data) {
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
    },
    delete(ref) {
      deleteLog.push(ref.path);
      store.delete(ref.path);
    },
  };

  return { store, queryLog, deleteLog, dbFloorRef, t };
}

test("isRevertOrigin excludes empty, destination-same, and sistem_baru origins", () => {
  assert.equal(isRevertOrigin("sistem_baru", "brankas"), false);
  assert.equal(isRevertOrigin("brankas", "brankas"), false);
  assert.equal(isRevertOrigin("", "brankas"), false);
  assert.equal(isRevertOrigin(null, "brankas"), false);
  assert.equal(isRevertOrigin("brankas", "barang-display"), true);
  assert.equal(isRevertOrigin("posting", "brankas"), true);
});

test("executeMutationLogic blocks unregistered barcodes when allowNewBarcode is false across destinations", async () => {
  for (const dest of ["brankas", "posting", "barang-display"]) {
    const { dbFloorRef, t } = createMockFirestore();
    await assert.rejects(
      () => executeMutationLogic(t, dbFloorRef, ["K-99999"], dest, "Tester", "Move test"),
      (err) => err?.code === "failed-precondition" && /tidak terdaftar di sistem/i.test(err.message),
    );
  }
});

test("executeMutationLogic allows unregistered barcodes when allowNewBarcode is true or desktopSyncLogs", async () => {
  {
    const { store, dbFloorRef, t } = createMockFirestore();
    await executeMutationLogic(
      t, dbFloorRef, ["K-10001"], "posting", "ClipStaff", "Input clip",
      "any", "PUTIH", "KALUNG", false, false, "", true,
    );
    assert.equal(store.get("barcodes/K-10001")?.location, "posting");
    assert.equal(store.get("stocks/posting")?.KALUNG?.quantity, 1);
    assert.equal(store.get("barcodeMutationLogs/auto_1")?.origin, "sistem_baru");
  }

  {
    const { store, dbFloorRef, t } = createMockFirestore();
    await executeMutationLogic(
      t, dbFloorRef, ["K-10002"], "barang-rusak", "DesktopSync", "Sync",
      "any", "PUTIH", "KALUNG", false, false, "desktopSyncLogs", false,
    );
    assert.equal(store.get("barcodes/K-10002")?.location, "barang-rusak");
    assert.equal(store.get("stocks/barang-rusak")?.KALUNG?.quantity, 1);
  }
});

test("executeMutationLogic moves registered barcode and updates origin and destination stock counts", async () => {
  const { store, deleteLog, dbFloorRef, t } = createMockFirestore({
    "barcodes/C-00100": { barcode: "C-00100", category: "CINCIN", detailType: null, location: "brankas" },
    "stocks/brankas": { CINCIN: { quantity: 3 } },
    "stocks/posting": { CINCIN: { quantity: 1 } },
  });

  await executeMutationLogic(t, dbFloorRef, ["c-00100"], "posting", "StaffA", "Pindah posting");

  assert.equal(store.get("barcodes/C-00100")?.location, "posting");
  assert.equal(deleteLog.includes("barcodesHistory/C-00100"), false);
  assert.equal(store.get("stocks/brankas")?.CINCIN?.quantity, 2);
  assert.equal(store.get("stocks/posting")?.CINCIN?.quantity, 2);
  assert.equal(store.get("barcodeMutationLogs/auto_1")?.origin, "brankas");
});

test("executeMutationLogic deletes barcodesHistory only when restoring an inactive barcode (!info.exists)", async () => {
  const { store, deleteLog, dbFloorRef, t } = createMockFirestore({
    "barcodesHistory/C-RESTORE": { barcode: "C-RESTORE", location: "mutasi" },
    "stocks/posting": { CINCIN: { quantity: 1 } },
  });

  await executeMutationLogic(
    t, dbFloorRef, ["C-RESTORE"], "posting", "StaffA", "Restore",
    "any", null, "CINCIN", false, false, "", true,
  );

  assert.equal(store.get("barcodes/C-RESTORE")?.location, "posting");
  assert.equal(deleteLog.includes("barcodesHistory/C-RESTORE"), true);
  assert.equal(store.has("barcodesHistory/C-RESTORE"), false);
});

test("parseBarcodeCategoryAndType resolves HALA on L2 and HALA & SDW on L1", () => {
  assert.equal(parseBarcodeCategoryAndType("ZN259832-010", "", "L2").mainCat, "HALA");
  assert.equal(parseBarcodeCategoryAndType("ZN259832-010", "", "L2").subType, "KA");
  assert.equal(parseBarcodeCategoryAndType("ZN259832-010", "", "L1").mainCat, "HALA & SDW");
  assert.equal(parseBarcodeCategoryAndType("GP262538-011", "", "L2").mainCat, "GELANG");
});

test("executeMutationLogic skips clipCodes scan on non-posting moves and cleans matching clips via array-contains-any on posting moves", async () => {
  {
    const { queryLog, dbFloorRef, t } = createMockFirestore({
      "barcodes/C-00201": { barcode: "C-00201", category: "CINCIN", detailType: null, location: "barang-display" },
      "stocks/barang-display": { CINCIN: { quantity: 1 } },
      "stocks/laku": { CINCIN: { quantity: 0 } },
      "clipCodes/CLIP-1": { barcodes: ["C-00201"] },
    });

    await executeMutationLogic(t, dbFloorRef, ["C-00201"], "laku", "Kasir", "Terjual");
    assert.equal(queryLog.some((q) => q.colName === "clipCodes"), false);
  }

  {
    const seed = {
      "stocks/posting": { CINCIN: { quantity: 35 } },
      "stocks/barang-display": { CINCIN: { quantity: 0 } },
      "clipCodes/CLIP-MATCH": { barcodes: ["C-00001", "C-00035", "C-KEEP"] },
      "clipCodes/CLIP-OTHER": { barcodes: ["C-UNRELATED"] },
    };
    const ids = [];
    for (let i = 1; i <= 35; i++) {
      const id = `C-${String(i).padStart(5, "0")}`;
      ids.push(id);
      seed[`barcodes/${id}`] = { barcode: id, category: "CINCIN", detailType: null, location: "posting" };
    }

    const { store, queryLog, dbFloorRef, t } = createMockFirestore(seed);
    await executeMutationLogic(t, dbFloorRef, ids, "barang-display", "Staff", "Display");

    const clipQueries = queryLog.filter((q) => q.colName === "clipCodes");
    assert.equal(clipQueries.length, 2);
    assert.equal(clipQueries[0].filters[0].op, "array-contains-any");
    assert.deepEqual(store.get("clipCodes/CLIP-MATCH")?.barcodes, ["C-KEEP"]);
    assert.deepEqual(store.get("clipCodes/CLIP-OTHER")?.barcodes, ["C-UNRELATED"]);
  }
});

test("deleteBarcodesInBatches decrements stocks atomically, updates recentDeleted, and cleans mutation logs", async () => {
  const { store, dbFloorRef, t } = createMockFirestore({
    "barcodes/K-01": { barcode: "K-01", category: "KALUNG", detailType: "PUTIH", location: "posting" },
    "barcodes/K-02": { barcode: "K-02", category: "KALUNG", detailType: "KUNING", location: "belum-posting" },
    "barcodesHistory/K-01": { barcode: "K-01" },
    "stocks/posting": {
      KALUNG: { quantity: 5, details: { PUTIH: 3, KUNING: 2 }, history: [] },
      CINCIN: { quantity: 9 },
    },
    "barcodeMutationLogs/logSingle": { barcode: "K-01" },
    "barcodeMutationLogs/logBulk": {
      barcode: "GABUNGAN (3 BARANG)",
      barcodeIds: ["K-01", "K-02", "K-03"],
      barcodes: [
        { barcode: "K-01", category: "KALUNG", detailType: "PUTIH", origin: "posting" },
        { barcode: "K-02", category: "KALUNG", detailType: "KUNING", origin: "posting" },
        { barcode: "K-03", category: "KALUNG", detailType: "BIRU", origin: "posting" },
      ],
    },
  });

  const res = await deleteBarcodesInBatches(
    async (fn) => fn(t),
    dbFloorRef,
    ["k-01", "k-02", "k-missing"],
    { deletedAtMs: 123456 }
  );

  assert.deepEqual(res.deletedIds, ["K-01", "K-02"]);
  assert.deepEqual(res.missingIds, ["K-MISSING"]);
  assert.equal(store.has("barcodes/K-01"), false);
  assert.equal(store.has("barcodes/K-02"), false);
  assert.equal(store.has("barcodesHistory/K-01"), false);
  assert.equal(store.get("stocks/posting")?.KALUNG?.quantity, 3);
  assert.deepEqual(store.get("stocks/posting")?.KALUNG?.details, { PUTIH: 2, KUNING: 1 });
  assert.equal(store.get("stocks/posting")?.CINCIN?.quantity, 9);
  assert.deepEqual(store.get("meta/catalogIndex")?.recentDeleted, { "K-01": 123456, "K-02": 123456 });
  assert.equal(store.has("barcodeMutationLogs/logSingle"), false);
  assert.equal(store.get("barcodeMutationLogs/logBulk")?.barcode, "K-03");
  assert.deepEqual(store.get("barcodeMutationLogs/logBulk")?.barcodeIds, ["K-03"]);

  await assert.rejects(
    () => deleteBarcodesInBatches(async (fn) => fn(t), dbFloorRef, ["K-MISSING"], { requireAllExist: true }),
    (err) => err?.code === "not-found"
  );
});

test("verifySyncApiKey fails closed when SYNC_API_KEY is unset and validates header with timingSafeEqual", () => {
  const prev = process.env.SYNC_API_KEY;
  const makeRes = () => {
    const out = { statusCode: 200, body: "" };
    return {
      out,
      status(code) {
        out.statusCode = code;
        return this;
      },
      send(msg) {
        out.body = msg;
        return this;
      },
    };
  };

  try {
    delete process.env.SYNC_API_KEY;
    const resMissing = makeRes();
    assert.equal(verifySyncApiKey({ headers: { "x-api-key": "MelatiSecretToken123" } }, resMissing), false);
    assert.equal(resMissing.out.statusCode, 500);

    process.env.SYNC_API_KEY = "super-strong-test-key-32chars!!";
    const resWrong = makeRes();
    assert.equal(verifySyncApiKey({ headers: { "x-api-key": "MelatiSecretToken123" } }, resWrong), false);
    assert.equal(resWrong.out.statusCode, 403);

    const resOk = makeRes();
    assert.equal(
      verifySyncApiKey({ headers: { "x-api-key": "super-strong-test-key-32chars!!" } }, resOk),
      true
    );
    assert.equal(resOk.out.statusCode, 200);
  } finally {
    if (prev === undefined) delete process.env.SYNC_API_KEY;
    else process.env.SYNC_API_KEY = prev;
  }
});

test("executeMutationLogic rejects barcodes already at destination including aliases and detailType overrides", async () => {
  // Exact same location (e.g. barang-display -> barang-display)
  {
    const { store, dbFloorRef, t } = createMockFirestore({
      "barcodes/GP-004175": { barcode: "GP-004175", category: "GELANG", detailType: null, location: "barang-display" },
      "stocks/barang-display": { GELANG: { quantity: 5 } },
    });
    await assert.rejects(
      () => executeMutationLogic(t, dbFloorRef, ["GP-004175"], "barang-display", "EMI", "Dipajang", "any", "", "GELANG", true),
      (err) => err?.code === "failed-precondition" && /GP-004175.*sudah berada di lokasi tujuan/i.test(err.message),
    );
    assert.equal(store.has("barcodeMutationLogs/auto_1"), false);
    assert.equal(store.get("stocks/barang-display")?.GELANG?.quantity, 5);
  }

  // Canonical location alias (display in DB vs barang-display dest, and detailType diff with allowCategoryOverride)
  {
    const { store, dbFloorRef, t } = createMockFirestore({
      "barcodes/K-00999": { barcode: "K-00999", category: "KALUNG", detailType: "HIJAU", location: "display" },
      "stocks/barang-display": { KALUNG: { quantity: 2, details: { HIJAU: 2 } } },
    });
    await assert.rejects(
      () => executeMutationLogic(t, dbFloorRef, ["K-00999"], "display", "EMI", "Dipajang", "any", "PUTIH", "KALUNG", true),
      (err) => err?.code === "failed-precondition" && /K-00999.*sudah berada di lokasi tujuan/i.test(err.message),
    );
    assert.equal(store.has("barcodeMutationLogs/auto_1"), false);
    assert.equal(store.get("barcodes/K-00999")?.detailType, "HIJAU");
  }
});

test("executeMutationLogic allows in-place metadata sync only when allowInPlaceMetadataSync is true and metadata changes", async () => {
  const { store, dbFloorRef, t } = createMockFirestore({
    "barcodes/HL-001": { barcode: "HL-001", category: "HALA & SDW", detailType: "KA", location: "posting" },
    "stocks/posting": { "HALA & SDW": { quantity: 1, details: { KA: 1, GA: 0 } } },
  });

  // Unchanged metadata is still rejected even with allowInPlaceMetadataSync=true
  await assert.rejects(
    () => executeMutationLogic(t, dbFloorRef, ["HL-001"], "posting", "ClipSync", "Sync", "posting", "KA", "HALA & SDW", true, false, "", false, true),
    (err) => err?.code === "failed-precondition" && /sudah berada di lokasi tujuan/i.test(err.message),
  );

  // Changed detailType succeeds with allowInPlaceMetadataSync=true
  await executeMutationLogic(t, dbFloorRef, ["HL-001"], "posting", "ClipSync", "Auto-Sync", "posting", "GA", "HALA & SDW", true, false, "", false, true);
  assert.equal(store.get("barcodes/HL-001")?.detailType, "GA");
  assert.equal(store.get("stocks/posting")?.["HALA & SDW"]?.details?.KA, 0);
  assert.equal(store.get("stocks/posting")?.["HALA & SDW"]?.details?.GA, 1);
});

test("executeMutationLogic preserves desktopSyncLogs behavior without throwing on same-location retries", async () => {
  const { store, dbFloorRef, t } = createMockFirestore({
    "barcodes/GP-004175": { barcode: "GP-004175", category: "GELANG", detailType: null, location: "laku", in_mutasi: true },
  });
  await executeMutationLogic(t, dbFloorRef, ["GP-004175"], "laku", "Sync Agent Sales", "Retry", "barang-display", "", "", false, true, "desktopSyncLogs");
  assert.equal(store.get("barcodes/GP-004175")?.location, "laku");
});

test("executeMutationLogic avoids guessing subType on existing untyped docs, normalizes case, and falls back to LAINNYA", async () => {
  const { store, dbFloorRef, t } = createMockFirestore({
    "barcodes/K-100": { barcode: "K-100", category: "KALUNG", detailType: null, location: "barang-display" },
    "barcodes/K-101": { barcode: "K-101", category: "KALUNG", detailType: "putih", location: "barang-display" },
    "stocks/barang-display": { KALUNG: { quantity: 4, details: { PUTIH: 1, LAINNYA: 3 } } },
  });

  await executeMutationLogic(t, dbFloorRef, ["K-100", "K-101"], "laku", "EMI", "Terjual", "barang-display", "", "", false, true);

  assert.equal(store.get("barcodes/K-100")?.detailType ?? null, null);
  assert.equal(store.get("barcodes/K-101")?.detailType, "PUTIH");
  assert.equal(store.get("stocks/barang-display")?.KALUNG?.quantity, 2);
  assert.deepEqual(store.get("stocks/barang-display")?.KALUNG?.details, { PUTIH: 0, LAINNYA: 2 });
});

test("deleteBarcodesInBatches normalizes lowercase detailType and decrements LAINNYA for untyped barcodes", async () => {
  const { store, dbFloorRef, t } = createMockFirestore({
    "barcodes/K-201": { barcode: "K-201", category: "KALUNG", detailType: "putih", location: "posting" },
    "barcodes/K-202": { barcode: "K-202", category: "KALUNG", detailType: null, location: "posting" },
    "stocks/posting": { KALUNG: { quantity: 3, details: { PUTIH: 1, LAINNYA: 2 } } },
  });

  await deleteBarcodesInBatches(async (fn) => fn(t), dbFloorRef, ["K-201", "K-202"], { deletedAtMs: 999 });

  assert.equal(store.get("stocks/posting")?.KALUNG?.quantity, 1);
  assert.deepEqual(store.get("stocks/posting")?.KALUNG?.details, { PUTIH: 0, LAINNYA: 1 });
});
