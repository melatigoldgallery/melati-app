import test from "node:test";
import assert from "node:assert/strict";
import zlib from "node:zlib";
import { performBarcodeArchiving, patchLocBaseSnapshot, markRecentDeletedInTx } from "../functions/services/barcodes.js";

const DELETE_SENTINEL = Symbol("FieldValue.delete");

function mergeDocData(target, patch) {
  const out = { ...(target || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    if (v === DELETE_SENTINEL) {
      delete out[k];
    } else if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date) && typeof v.toMillis !== "function") {
      out[k] = mergeDocData(out[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

function createMockEnv(initialDocs = {}) {
  const docs = new Map(Object.entries(initialDocs));
  const files = new Map();
  const deletedFiles = [];

  function makeDocRef(colPath, docId) {
    const fullPath = `${colPath}/${docId}`;
    return {
      id: docId,
      path: fullPath,
      async get() {
        const data = docs.get(fullPath);
        return { exists: data !== undefined, id: docId, ref: this, data: () => data };
      },
      async set(data, opts) {
        if (opts?.merge && docs.has(fullPath)) {
          docs.set(fullPath, mergeDocData(docs.get(fullPath), data));
        } else {
          docs.set(fullPath, mergeDocData({}, data));
        }
      },
    };
  }

  function buildQuery(colPath, filters = []) {
    return {
      where(field, op, value) {
        return buildQuery(colPath, [...filters, { field, op, value }]);
      },
      select() {
        return this;
      },
      limit(n) {
        return {
          async get() {
            const matched = matchDocs(colPath, filters).slice(0, n);
            return makeSnap(matched);
          },
        };
      },
      async get() {
        return makeSnap(matchDocs(colPath, filters));
      },
    };
  }

  function toComparable(v) {
    if (v instanceof Date) return v.getTime();
    if (v && typeof v.toMillis === "function") return v.toMillis();
    return v;
  }

  function matchDocs(colPath, filters) {
    const prefix = `${colPath}/`;
    const out = [];
    for (const [fullPath, data] of docs.entries()) {
      if (!fullPath.startsWith(prefix)) continue;
      const docId = fullPath.slice(prefix.length);
      if (docId.includes("/")) continue;

      const passes = filters.every(({ field, op, value }) => {
        const cur = toComparable(data[field]);
        const target = toComparable(value);
        if (op === "in") return Array.isArray(value) && value.includes(data[field]);
        if (op === "<") return cur < target;
        if (op === ">") return cur > target;
        if (op === "==") return cur === target;
        return true;
      });
      if (passes) {
        out.push({ id: docId, ref: makeDocRef(colPath, docId), data: () => data });
      }
    }
    return out;
  }

  function makeSnap(items) {
    return {
      empty: items.length === 0,
      size: items.length,
      forEach(fn) {
        items.forEach(fn);
      },
    };
  }

  const firestore = {
    collection(name) {
      return {
        doc(floorId) {
          const base = `${name}/${floorId}`;
          return {
            collection(subName) {
              const colPath = `${base}/${subName}`;
              return {
                ...buildQuery(colPath),
                doc(id) {
                  return makeDocRef(colPath, id);
                },
              };
            },
          };
        },
      };
    },
    bulkWriter() {
      const ops = [];
      return {
        set(ref, data) {
          ops.push(() => docs.set(ref.path, { ...data }));
        },
        delete(ref) {
          ops.push(() => docs.delete(ref.path));
        },
        async close() {
          ops.forEach((fn) => fn());
        },
      };
    },
  };

  let saveCount = 0;
  const bucket = {
    file(filePath) {
      return {
        async save(buf) {
          saveCount++;
          files.set(filePath, Buffer.from(buf));
        },
        async download() {
          const buf = files.get(filePath);
          if (!buf) throw new Error("No such object");
          return [buf];
        },
        async delete() {
          deletedFiles.push(filePath);
          if (filePath.includes("BROKEN")) {
            throw new Error("Simulated storage error");
          }
          files.delete(filePath);
        },
      };
    },
  };

  const makeTs = (ms) => ({ toMillis: () => ms, seconds: Math.floor(ms / 1000) });
  const Timestamp = { now: () => makeTs(Date.now()), fromMillis: makeTs };
  const FieldValue = {
    serverTimestamp: () => new Date(),
    delete: () => DELETE_SENTINEL,
  };

  return {
    docs,
    files,
    deletedFiles,
    getSaveCount: () => saveCount,
    firestore,
    bucket,
    Timestamp,
    FieldValue,
  };
}

test("performBarcodeArchiving deletes archived webp photos safely without aborting batch", async () => {
  const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
  const recentDate = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

  const env = createMockEnv({
    "floors/L2/barcodes/CM-001": { barcode: "CM-001", location: "laku", lastUpdated: oldDate },
    "floors/L2/barcodes/BROKEN-002": { barcode: "BROKEN-002", location: "mutasi", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-003": { barcode: "CM-003", location: "laku", lastUpdated: recentDate },
    "floors/L2/barcodes/CM-004": { barcode: "CM-004", location: "brankas", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-DISPLAY-OLD": { barcode: "CM-DISPLAY-OLD", location: "barang-display", lastUpdated: oldDate },
  });
  env.files.set("floors/L2/barcode-photos/CM-001.webp", Buffer.from("webp"));
  env.files.set("floors/L2/barcode-photos/CM-DISPLAY-OLD.webp", Buffer.from("webp"));

  const silentLogger = { info() {}, warn() {}, error() {} };
  const res = await performBarcodeArchiving("L2", 30, {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    FieldValue: env.FieldValue,
  });

  assert.equal(res.archivedCount, 2);
  assert.deepEqual(res.archivedIds.sort(), ["BROKEN-002", "CM-001"]);
  assert.equal(env.docs.has("floors/L2/barcodes/CM-001"), false);
  assert.equal(env.docs.has("floors/L2/barcodesHistory/CM-001"), true);
  assert.equal(env.docs.has("floors/L2/barcodes/CM-003"), true);
  assert.equal(env.docs.has("floors/L2/barcodes/CM-004"), true);
  assert.equal(env.docs.has("floors/L2/barcodes/CM-DISPLAY-OLD"), true);
  assert.equal(env.docs.has("floors/L2/barcodesHistory/CM-DISPLAY-OLD"), false);
  assert.equal(env.files.has("floors/L2/barcode-photos/CM-001.webp"), false);
  assert.equal(env.files.has("floors/L2/barcode-photos/CM-DISPLAY-OLD.webp"), true);
});

test("performBarcodeArchiving in-loop guard skips barang-display even if returned by query", async () => {
  const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
  const env = createMockEnv({
    "floors/L2/barcodes/CM-DISP": { barcode: "CM-DISP", location: "barang-display", lastUpdated: oldDate },
  });
  env.files.set("floors/L2/barcode-photos/CM-DISP.webp", Buffer.from("webp"));

  const displayDoc = {
    id: "CM-DISP",
    ref: env.firestore.collection("floors").doc("L2").collection("barcodes").doc("CM-DISP"),
    data: () => ({ barcode: "CM-DISP", location: "barang-display", lastUpdated: oldDate }),
  };
  const customFirestore = {
    ...env.firestore,
    collection: (name) => ({
      doc: (floorId) => ({
        collection: (subName) => {
          const baseCol = env.firestore.collection(name).doc(floorId).collection(subName);
          if (subName !== "barcodes") return baseCol;
          return {
            ...baseCol,
            where: () => ({
              where: () => ({
                limit: () => ({
                  async get() {
                    return { empty: false, size: 1, forEach: (fn) => fn(displayDoc) };
                  },
                }),
              }),
            }),
          };
        },
      }),
    }),
  };

  const silentLogger = { info() {}, warn() {}, error() {} };
  const res = await performBarcodeArchiving("L2", 30, {
    firestore: customFirestore,
    bucket: env.bucket,
    logger: silentLogger,
    FieldValue: env.FieldValue,
  });

  assert.equal(res.archivedCount, 0);
  assert.equal(env.docs.has("floors/L2/barcodes/CM-DISP"), true);
  assert.equal(env.docs.has("floors/L2/barcodesHistory/CM-DISP"), false);
  assert.equal(env.files.has("floors/L2/barcode-photos/CM-DISP.webp"), true);
});

test("patchLocBaseSnapshot initializes, patches deltas, excludes inactive, and suppresses zero-change writes", async () => {
  const t1 = 1796000000000;
  const t2 = 1796050000000;
  const t3 = 1796060000000;

  const env = createMockEnv({
    "floors/L2/barcodes/C-100": { location: "brankas", category: "CINCIN", detailType: null, lastUpdated: t1 },
    "floors/L2/barcodes/C-101": { location: "barang-display", category: "CINCIN", detailType: null, lastUpdated: t1 },
    "floors/L2/barcodes/C-SOLD": { location: "laku", category: "CINCIN", detailType: null, lastUpdated: t1 },
  });
  const silentLogger = { info() {}, warn() {}, error() {} };

  // 1. Initial build when loc-base does not exist yet
  const initRes = await patchLocBaseSnapshot("L2", [], {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    Timestamp: { now: () => env.Timestamp.fromMillis(t2) },
  });
  assert.equal(initRes.updated, true);
  assert.equal(initRes.totalActiveLocations, 2);

  const gz1 = env.files.get("floors/L2/catalog/loc-base.json.gz");
  const parsed1 = JSON.parse(zlib.gunzipSync(gz1).toString("utf8"));
  assert.deepEqual(Object.keys(parsed1.items).sort(), ["C-100", "C-101"]);

  // 2. Zero-change suppression when no deltas and no archived IDs
  const savesBeforeNoop = env.getSaveCount();
  const noopRes = await patchLocBaseSnapshot("L2", [], {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    Timestamp: { now: () => env.Timestamp.fromMillis(t2 + 1000) },
  });
  assert.equal(noopRes.updated, false);
  assert.equal(env.getSaveCount(), savesBeforeNoop);

  // 3. Delta mutation: C-101 sold -> removed; C-102 added -> included; C-100 archived -> removed
  env.docs.set("floors/L2/barcodes/C-101", { location: "laku", category: "CINCIN", lastUpdated: t3 });
  env.docs.set("floors/L2/barcodes/C-102", { location: "posting", category: "CINCIN", detailType: null, lastUpdated: t3 });

  const patchRes = await patchLocBaseSnapshot("L2", ["C-100"], {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    Timestamp: { now: () => env.Timestamp.fromMillis(t3 + 1000) },
  });
  assert.equal(patchRes.updated, true);
  assert.equal(patchRes.totalActiveLocations, 1);

  const gz2 = env.files.get("floors/L2/catalog/loc-base.json.gz");
  const parsed2 = JSON.parse(zlib.gunzipSync(gz2).toString("utf8"));
  assert.deepEqual(parsed2.items, { "C-102": ["posting", "CINCIN", null, Math.floor(t3 / 1000)] });
});

test("patchLocBaseSnapshot removes recentDeleted items, preserves re-registered ones, and prunes stale markers", async () => {
  const t1 = 1796000000000;
  const t2 = 1796010000000;
  const t3 = 1796020000000;
  const t4 = 1796030000000;

  const env = createMockEnv({
    "floors/L1/barcodes/C-DEL": { location: "barang-display", category: "CINCIN", detailType: null, lastUpdated: t1 },
    "floors/L1/barcodes/C-RECREATED": { location: "brankas", category: "CINCIN", detailType: null, lastUpdated: t1 },
    "floors/L1/barcodes/C-KEEP": { location: "posting", category: "CINCIN", detailType: null, lastUpdated: t1 },
  });
  const silentLogger = { info() {}, warn() {}, error() {} };

  await patchLocBaseSnapshot("L1", [], {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    FieldValue: env.FieldValue,
    Timestamp: { now: () => env.Timestamp.fromMillis(t2) },
  });

  // Delete C-DEL permanently, delete+re-create C-RECREATED after t2, and add a future concurrent delete (> t3)
  env.docs.delete("floors/L1/barcodes/C-DEL");
  env.docs.set("floors/L1/barcodes/C-RECREATED", { location: "barang-display", category: "CINCIN", detailType: null, lastUpdated: t2 + 5000 });
  const pendingWrites = [];
  const mockTx = {
    set(ref, data, opts) {
      pendingWrites.push(ref.set(data, opts));
    },
  };
  const floorRef = env.firestore.collection("floors").doc("L1");
  markRecentDeletedInTx(mockTx, floorRef, ["C-DEL", "C-RECREATED"], t2 + 2000);
  markRecentDeletedInTx(mockTx, floorRef, ["C-CONCURRENT"], t4);
  await Promise.all(pendingWrites);

  const patchRes = await patchLocBaseSnapshot("L1", [], {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    FieldValue: env.FieldValue,
    Timestamp: { now: () => env.Timestamp.fromMillis(t3) },
  });

  assert.equal(patchRes.updated, true);
  const gz = env.files.get("floors/L1/catalog/loc-base.json.gz");
  const parsed = JSON.parse(zlib.gunzipSync(gz).toString("utf8"));
  assert.equal(parsed.items["C-DEL"], undefined);
  assert.deepEqual(parsed.items["C-RECREATED"], ["barang-display", "CINCIN", null, Math.floor((t2 + 5000) / 1000)]);
  assert.deepEqual(parsed.items["C-KEEP"], ["posting", "CINCIN", null, Math.floor(t1 / 1000)]);

  // Stale markers (<= t3) are removed, concurrent marker (t4 > t3) is preserved
  const metaData = env.docs.get("floors/L1/meta/catalogIndex");
  assert.equal(metaData.recentDeleted["C-DEL"], undefined);
  assert.equal(metaData.recentDeleted["C-RECREATED"], undefined);
  assert.equal(metaData.recentDeleted["C-CONCURRENT"], t4);
});

test("performBarcodeArchiving paginates across batches up to maxBatches and deletes photos", async () => {
  const oldDate = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000);
  const env = createMockEnv({
    "floors/L2/barcodes/CM-1": { barcode: "CM-1", location: "laku", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-2": { barcode: "CM-2", location: "laku", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-3": { barcode: "CM-3", location: "mutasi", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-4": { barcode: "CM-4", location: "laku", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-5": { barcode: "CM-5", location: "laku", lastUpdated: oldDate },
    "floors/L2/barcodes/CM-KEEP": { barcode: "CM-KEEP", location: "barang-display", lastUpdated: oldDate },
  });
  for (let i = 1; i <= 5; i++) {
    env.files.set(`floors/L2/barcode-photos/CM-${i}.webp`, Buffer.from("webp"));
  }

  const silentLogger = { info() {}, warn() {}, error() {} };
  const capped = await performBarcodeArchiving("L2", 30, {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    FieldValue: env.FieldValue,
    batchLimit: 2,
    maxBatches: 2,
  });
  assert.equal(capped.archivedCount, 4);

  const rest = await performBarcodeArchiving("L2", 30, {
    firestore: env.firestore,
    bucket: env.bucket,
    logger: silentLogger,
    FieldValue: env.FieldValue,
    batchLimit: 2,
    maxBatches: 3,
  });
  assert.equal(rest.archivedCount, 1);
  assert.deepEqual(rest.archivedIds, ["CM-5"]);
  assert.equal(env.docs.has("floors/L2/barcodes/CM-KEEP"), true);
  assert.equal(env.files.has("floors/L2/barcode-photos/CM-5.webp"), false);
});
