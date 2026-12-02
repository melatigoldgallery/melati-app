import test from "node:test";
import assert from "node:assert/strict";
import { executeMutationLogic, isRevertOrigin, parseBarcodeCategoryAndType } from "../functions/helpers/barcode-helpers.js";

function createMockFirestore(initialDocs = {}) {
  const store = new Map(Object.entries(initialDocs));
  let autoId = 0;

  const dbFloorRef = {
    collection(colName) {
      return {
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
      if (ref.isCollection) return [];
      const data = store.get(ref.path);
      return { exists: data !== undefined, ref, data: () => data };
    },
    set(ref, data, opts) {
      if (opts?.merge && store.has(ref.path)) {
        store.set(ref.path, { ...store.get(ref.path), ...data });
      } else {
        store.set(ref.path, { ...data });
      }
    },
    update(ref, data) {
      store.set(ref.path, { ...(store.get(ref.path) || {}), ...data });
    },
    delete(ref) {
      store.delete(ref.path);
    },
  };

  return { store, dbFloorRef, t };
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
  const { store, dbFloorRef, t } = createMockFirestore({
    "barcodes/C-00100": { barcode: "C-00100", category: "CINCIN", detailType: null, location: "brankas" },
    "barcodesHistory/C-00100": { barcode: "C-00100" },
    "stocks/brankas": { CINCIN: { quantity: 3 } },
    "stocks/posting": { CINCIN: { quantity: 1 } },
  });

  await executeMutationLogic(t, dbFloorRef, ["c-00100"], "posting", "StaffA", "Pindah posting");

  assert.equal(store.get("barcodes/C-00100")?.location, "posting");
  assert.equal(store.has("barcodesHistory/C-00100"), false);
  assert.equal(store.get("stocks/brankas")?.CINCIN?.quantity, 2);
  assert.equal(store.get("stocks/posting")?.CINCIN?.quantity, 2);
  assert.equal(store.get("barcodeMutationLogs/auto_1")?.origin, "brankas");
});

test("parseBarcodeCategoryAndType resolves HALA on L2 and HALA & SDW on L1", () => {
  assert.equal(parseBarcodeCategoryAndType("ZN259832-010", "", "L2").mainCat, "HALA");
  assert.equal(parseBarcodeCategoryAndType("ZN259832-010", "", "L2").subType, "KA");
  assert.equal(parseBarcodeCategoryAndType("ZN259832-010", "", "L1").mainCat, "HALA & SDW");
  assert.equal(parseBarcodeCategoryAndType("GP262538-011", "", "L2").mainCat, "GELANG");
});
