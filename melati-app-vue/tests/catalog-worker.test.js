import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  extractSize,
  normalizeMasterRow,
  computeItemHash,
  buildPhotoCandidatePaths,
  resolvePhotoFile,
  parseCliArgs,
  buildBaseIndexPayload,
  pruneInactiveStateItems,
  fetchWebUpdatedBarcodes,
  refreshLocBaseSnapshot,
  syncArchiveShards,
  runBackfillArchive,
  deleteDocRefsInSmallBatches,
  EDIT_SCAN_INTERVAL_MS,
} = require("../sync-agent/sync-catalog-details.cjs");
const sharp = require("../sync-agent/node_modules/sharp");

test("extractSize parses CM ranges, SIZE/SZ/S keywords, trailing ring sizes, and null/empty safely", () => {
  assert.deepEqual(extractSize("P 43CM"), { s: "43cm", sm: 43, sx: 43, layer: 1 });
  assert.deepEqual(extractSize("UBS 35 CM"), { s: "35cm", sm: 35, sx: 35, layer: 1 });
  assert.deepEqual(extractSize("MJJ 16-17CM"), { s: "16-17cm", sm: 16, sx: 17, layer: 1 });
  assert.deepEqual(extractSize("HTM 17-18CM"), { s: "17-18cm", sm: 17, sx: 18, layer: 1 });
  assert.deepEqual(extractSize("P 16,5CM"), { s: "16.5cm", sm: 16.5, sx: 16.5, layer: 1 });

  assert.deepEqual(extractSize("SIZE 19"), { s: "19", sm: 19, sx: 19, layer: 2 });
  assert.deepEqual(extractSize("SIZE 8"), { s: "8", sm: 8, sx: 8, layer: 2 });
  assert.deepEqual(extractSize("LG SIZE 17"), { s: "17", sm: 17, sx: 17, layer: 2 });
  assert.deepEqual(extractSize("ILY S10"), { s: "10", sm: 10, sx: 10, layer: 2 });
  assert.deepEqual(extractSize("CRM S11"), { s: "11", sm: 11, sx: 11, layer: 2 });
  assert.deepEqual(extractSize("SZ 14"), { s: "14", sm: 14, sx: 14, layer: 2 });

  assert.deepEqual(extractSize("LG 15"), { s: "15", sm: 15, sx: 15, layer: 3 });
  assert.deepEqual(extractSize("LG 15.5"), { s: "15.5", sm: 15.5, sx: 15.5, layer: 3 });

  // Non-size / out-of-range / empty values
  assert.deepEqual(extractSize("ANTAM 100"), { s: "", sm: null, sx: null, layer: 0 });
  assert.deepEqual(extractSize("UBS"), { s: "", sm: null, sx: null, layer: 0 });
  assert.deepEqual(extractSize("-"), { s: "", sm: null, sx: null, layer: 0 });
  assert.deepEqual(extractSize(""), { s: "", sm: null, sx: null, layer: 0 });
  assert.deepEqual(extractSize(null), { s: "", sm: null, sx: null, layer: 0 });
  assert.deepEqual(extractSize(undefined), { s: "", sm: null, sx: null, layer: 0 });
});

test("normalizeMasterRow handles nullable MySQL fields without NaN or crashes", () => {
  const emptyRow = normalizeMasterRow({
    Primary: 329486,
    "ID Barang": " cm-007116 ",
    Keterangan: null,
    "Berat EK": null,
    "Berat EP": undefined,
    "Persen Kadar": "",
    Pabrik: null,
    "No Nota Reg": null,
    AlamatFoto: null,
  });

  assert.equal(emptyRow.barcode, "CM-007116");
  assert.equal(emptyRow.pr, 329486);
  assert.equal(emptyRow.n, "");
  assert.equal(emptyRow.b, null);
  assert.equal(emptyRow.ep, 0);
  assert.equal(emptyRow.k, null);
  assert.equal(emptyRow.s, "");
  assert.equal(emptyRow.sm, null);
  assert.equal(emptyRow.sx, null);
  assert.equal(emptyRow.p, "");
  assert.equal(emptyRow.nr, "");
  assert.equal(emptyRow.alamatFoto, "");

  const fullRow = normalizeMasterRow({
    Primary: 329487,
    "ID Barang": "CM-007117",
    Keterangan: "  CINCIN CHUBBY LOVE GOLD ",
    "Berat EK": "1,01",
    "Berat EP": 0.25,
    "Persen Kadar": 33.33,
    Pabrik: "LG 15",
    "No Nota Reg": 10072023,
    AlamatFoto: "\\\\M3200\\FotoBarangJanganDihapus(Atas)\\325771.png",
  });

  assert.equal(fullRow.b, 1.01);
  assert.equal(fullRow.ep, 0.25);
  assert.equal(fullRow.k, 33.33);
  assert.equal(fullRow.s, "15");
  assert.equal(fullRow.nr, "10072023");
  assert.notEqual(computeItemHash(emptyRow), computeItemHash(fullRow));
});

test("resolvePhotoFile maps UNC share paths to photoDirOverride and converts PNG to WebP", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "melati-photo-test-"));
  try {
    const samplePng = path.join(tmpDir, "325771.png");
    await sharp({
      create: { width: 800, height: 600, channels: 3, background: { r: 212, g: 175, b: 55 } },
    })
      .png()
      .toFile(samplePng);

    const uncPath = "\\\\M3200\\FotoBarangJanganDihapus(Atas)\\2026\\01\\325771.png";
    const candidates = buildPhotoCandidatePaths(uncPath, {
      sourceFloor: "L2",
      photoDirOverride: tmpDir,
    });
    assert.equal(candidates.some((p) => p.endsWith("325771.png")), true);
    assert.equal(candidates.some((p) => p.startsWith("\\\\M3200")), false);

    const resolved = await resolvePhotoFile(uncPath, { sourceFloor: "L2", photoDirOverride: tmpDir });
    assert.ok(resolved);
    assert.equal(resolved.filePath, samplePng);

    const webpBuf = await sharp(resolved.filePath)
      .rotate()
      .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 75 })
      .toBuffer();
    const meta = await sharp(webpBuf).metadata();
    assert.equal(meta.format, "webp");
    assert.equal(meta.width, 600);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("parseCliArgs and buildBaseIndexPayload format arguments and index entries", () => {
  const opts = parseCliArgs([
    "L2",
    "--target-floor=TEST_L2",
    "--backfill",
    "--limit=100",
    "--once",
    "--photo-dir-override=C:\\SampleFoto",
  ]);
  assert.equal(opts.sourceFloor, "L2");
  assert.equal(opts.targetFloor, "TEST_L2");
  assert.equal(opts.backfill, true);
  assert.equal(opts.limit, 100);
  assert.equal(opts.once, true);
  assert.equal(opts.photoDirOverride, "C:\\SampleFoto");

  const payload = buildBaseIndexPayload(
    "TEST_L2",
    {
      "CM-007116": {
        pr: 329486,
        pv: 2,
        pt: "a9f3c1e2",
        d: { n: "CINCIN", b: 1.01, ep: 0, k: 33.33, s: "15", sm: 15, sx: 15, p: "LG 15", nr: "100" },
      },
    },
    329486,
    1796063400000
  );
  assert.equal(payload.floorId, "TEST_L2");
  assert.equal(payload.maxPrimary, 329486);
  assert.equal(payload.items["CM-007116"].pv, 2);
  assert.equal(payload.items["CM-007116"].pt, "a9f3c1e2");
});

test("pruneInactiveStateItems removes sold/archived items and guards against empty active set", () => {
  const state = {
    items: {
      "CM-ACTIVE": { pr: 1 },
      "CM-SOLD": { pr: 2 },
      "LM-ARCHIVED": { pr: 3 },
    },
  };

  assert.equal(pruneInactiveStateItems(state, new Set()), 0);
  assert.equal(Object.keys(state.items).length, 3);

  const prunedOut = {};
  const removed = pruneInactiveStateItems(state, new Set(["CM-ACTIVE"]), prunedOut);
  assert.equal(removed, 2);
  assert.deepEqual(Object.keys(state.items), ["CM-ACTIVE"]);
  assert.deepEqual(Object.keys(prunedOut).sort(), ["CM-SOLD", "LM-ARCHIVED"]);
});

test("fetchWebUpdatedBarcodes orders by lastUpdated and paginates beyond pageSize", async () => {
  const docs = [
    { id: "AM-1", location: "barang-display", ms: 101 },
    { id: "CM-2", location: "barang-display", ms: 102 },
    { id: "ZM-3", location: "brankas", ms: 103 },
    { id: "LM-SOLD", location: "laku", ms: 104 },
  ];
  const makeSnap = (slice) => ({
    empty: slice.length === 0,
    size: slice.length,
    docs: slice.map((item) => ({
      id: item.id,
      _ms: item.ms,
      data: () => ({ location: item.location, lastUpdated: { toMillis: () => item.ms } }),
    })),
    forEach(cb) {
      this.docs.forEach(cb);
    },
  });

  const makeQuery = (sinceMs = 0, limitVal = 500, afterMs = null, orderField = null) => {
    const q = {
      where(_f, _op, val) {
        return makeQuery(val.ms, limitVal, afterMs, orderField);
      },
      orderBy(field) {
        return makeQuery(sinceMs, limitVal, afterMs, field);
      },
      select() {
        return q;
      },
      limit(n) {
        return makeQuery(sinceMs, n, afterMs, orderField);
      },
      startAfter(cursor) {
        return makeQuery(sinceMs, limitVal, cursor._ms, orderField);
      },
      async get() {
        assert.equal(orderField, "lastUpdated");
        const filtered = docs
          .filter((d) => d.ms > sinceMs && (afterMs === null || d.ms > afterMs))
          .sort((a, b) => a.ms - b.ms)
          .slice(0, limitVal);
        return makeSnap(filtered);
      },
    };
    return q;
  };

  const mockDb = {
    collection: () => ({ doc: () => ({ collection: () => makeQuery() }) }),
  };

  const res = await fetchWebUpdatedBarcodes({
    db: mockDb,
    targetFloor: "L2",
    sinceMs: 100,
    stateItems: { "CM-2": { pr: 1 } },
    Timestamp: { fromMillis: (ms) => ({ ms }) },
    pageSize: 2,
  });

  assert.deepEqual(res.missingDetailBarcodes, ["AM-1", "ZM-3"]);
  assert.equal(res.maxWebUpdatedMs, 104);
});

test("refreshLocBaseSnapshot folds barcode deltas into loc-base.json.gz and updates meta", async () => {
  let savedBuffer = null;
  let mergedMeta = null;
  const initialGz = zlib.gzipSync(
    Buffer.from(JSON.stringify({ version: "20261201-020000", items: { "CM-OLD": ["brankas", "CINCIN", null] } }))
  );

  const deltaDocs = [
    {
      id: "CM-OLD",
      data: () => ({ location: "laku", category: "CINCIN", lastUpdated: { toMillis: () => 5000 } }),
    },
    {
      id: "CM-NEW",
      data: () => ({ location: "barang-display", category: "CINCIN", lastUpdated: { toMillis: () => 6000 } }),
    },
  ];

  const mockDb = {
    collection: () => ({
      doc: () => ({
        collection: (name) => {
          if (name === "meta") {
            return {
              doc: () => ({
                async get() {
                  return {
                    exists: true,
                    data: () => ({
                      locPath: "floors/L2/catalog/loc-base.json.gz",
                      locVersion: "20261201-020000",
                      locAt: { toMillis: () => 4000 },
                    }),
                  };
                },
                async set(payload) {
                  mergedMeta = payload;
                },
              }),
            };
          }
          const deltaChain = {
            where: () => deltaChain,
            select: () => deltaChain,
            async get() {
              return { size: deltaDocs.length, forEach: (cb) => deltaDocs.forEach(cb) };
            },
          };
          return deltaChain;
        },
      }),
    }),
  };

  const mockBucket = {
    file: () => ({
      async download() {
        return [initialGz];
      },
      async save(buf) {
        savedBuffer = buf;
      },
    }),
  };

  const res = await refreshLocBaseSnapshot({
    admin: { firestore: { Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) } } },
    db: mockDb,
    bucket: mockBucket,
    floorId: "L2",
  });

  assert.equal(res.updated, true);
  assert.equal(res.totalActiveLocations, 1);
  assert.equal(res.deltaApplied, 2);
  const unpacked = JSON.parse(zlib.gunzipSync(savedBuffer).toString("utf8"));
  assert.deepEqual(unpacked.items, { "CM-NEW": ["barang-display", "CINCIN", null, 6] });
  assert.equal(mergedMeta.totalActiveLocations, 1);
  assert.ok(mergedMeta.locAt.toMillis() >= 4000);
});

test("syncArchiveShards builds monthly gzip shards, suppresses zero-change uploads, and strips restored active items", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "melati-arch-test-"));
  try {
    const uploads = [];
    const metaWrites = [];
    const firebaseCtx = {
      bucket: {
        file: (filePath) => ({
          async save(buf) {
            uploads.push({ filePath, buf: Buffer.from(buf) });
          },
        }),
      },
      db: {
        collection: () => ({
          doc: () => ({
            collection: () => ({
              doc: () => ({
                async set(payload) {
                  metaWrites.push(payload);
                },
              }),
            }),
          }),
        }),
      },
    };

    const opts = { targetFloor: "L1", dryRun: false };
    const prunedByMonth = {
      "2026-12": {
        "KP-1": { pv: 2, pt: "abc", d: { n: "KALUNG A", b: 2.1, ep: 0, k: 37.5, s: "42cm", sm: 42, sx: 42, p: "UBS", nr: "101" } },
      },
    };
    const tNow = Date.UTC(2026, 11, 2, 10, 0, 0); // 2026-12 in WITA

    const res1 = await syncArchiveShards({
      opts,
      prunedByMonth,
      activeBarcodeSet: new Set(["ACTIVE-1"]),
      firebaseCtx,
      stateDir: tmpDir,
      nowMs: tNow,
    });
    assert.deepEqual(res1.uploadedMonths, ["2026-12"]);
    assert.equal(uploads.length, 1);
    assert.equal(metaWrites.length, 1);

    const parsedGz = JSON.parse(zlib.gunzipSync(uploads[0].buf).toString("utf8"));
    assert.equal(parsedGz.month, "2026-12");
    assert.deepEqual(parsedGz.items["KP-1"], {
      n: "KALUNG A",
      b: 2.1,
      ep: 0,
      k: 37.5,
      s: "42cm",
      p: "UBS",
      nr: "101",
    });
    assert.equal(parsedGz.items["KP-1"].pv, undefined);

    // Repeat with same item -> zero-change suppression (0 uploads, 0 Firestore writes)
    const res2 = await syncArchiveShards({
      opts,
      prunedByMonth,
      activeBarcodeSet: new Set(["ACTIVE-1"]),
      firebaseCtx,
      stateDir: tmpDir,
      nowMs: tNow + 60000,
    });
    assert.deepEqual(res2.uploadedMonths, []);
    assert.equal(uploads.length, 1);
    assert.equal(metaWrites.length, 1);

    // Void/restore KP-1 back to active -> removes KP-1 from 2026-12 shard
    const res3 = await syncArchiveShards({
      opts,
      prunedByMonth: {},
      activeBarcodeSet: new Set(["ACTIVE-1", "KP-1"]),
      firebaseCtx,
      stateDir: tmpDir,
      nowMs: tNow + 120000,
    });
    assert.deepEqual(res3.uploadedMonths, ["2026-12"]);
    assert.equal(res3.removedFromArchive, 1);
    const parsedAfterVoid = JSON.parse(zlib.gunzipSync(uploads[1].buf).toString("utf8"));
    assert.deepEqual(parsedAfterVoid.items, {});
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("runBackfillArchive groups inactive/history items by WITA month without WebP processing", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "melati-backfill-arch-"));
  try {
    const tNov = Date.UTC(2026, 10, 15, 5, 0, 0);
    const tOct = Date.UTC(2026, 9, 20, 5, 0, 0);
    const uploads = new Map();
    let metaPayload = null;

    const makeSnap = (rows) => ({
      empty: rows.length === 0,
      size: rows.length,
      docs: rows.map((r) => ({
        id: r.id,
        data: () => ({ location: r.loc, lastUpdated: { toMillis: () => r.ms } }),
      })),
    });

    const mockDb = {
      collection: () => ({
        doc: () => ({
          collection: (colName) => {
            if (colName === "meta") {
              return {
                doc: () => ({
                  async set(payload) {
                    metaPayload = payload;
                  },
                }),
              };
            }
            const rows =
              colName === "barcodes"
                ? [
                    { id: "KP-NOV", loc: "laku", ms: tNov },
                    { id: "KP-ACTIVE-SKIP", loc: "laku", ms: tNov },
                  ]
                : [{ id: "CM-OCT", loc: "laku", ms: tOct }];
            const chain = {
              where: () => chain,
              select: () => chain,
              limit: () => chain,
              startAfter: () => chain,
              async get() {
                return makeSnap(rows);
              },
            };
            return chain;
          },
        }),
      }),
    };

    const mockConn = {
      async execute(sql) {
        if (sql.startsWith("SHOW INDEX")) return [[{ Key_name: "idx_id_barang" }]];
        return [[
          {
            Primary: 10,
            "ID Barang": "KP-NOV",
            Keterangan: "KALUNG NOV",
            "Berat EK": 2.5,
            "Berat EP": 0,
            "Persen Kadar": 37.5,
            Pabrik: "UBS 42CM",
            "No Nota Reg": "901",
            AlamatFoto: "\\\\M3200\\missing\\1.png",
          },
          {
            Primary: 11,
            "ID Barang": "CM-OCT",
            Keterangan: "CINCIN OCT",
            "Berat EK": 1.2,
            "Berat EP": 0,
            "Persen Kadar": 33.33,
            Pabrik: "LG 14",
            "No Nota Reg": "902",
            AlamatFoto: "\\\\M3200\\missing\\2.png",
          },
        ]];
      },
    };

    const firebaseCtx = {
      db: mockDb,
      bucket: {
        file: (p) => ({
          async save(buf) {
            uploads.set(p, Buffer.from(buf));
          },
        }),
      },
    };

    const state = { items: { "KP-ACTIVE-SKIP": { pr: 99 } } };
    const res = await runBackfillArchive(
      mockConn,
      state,
      { targetFloor: "L1", dryRun: false, limit: 0 },
      firebaseCtx,
      { stateDir: tmpDir }
    );

    assert.equal(res.matchedCount, 2);
    assert.deepEqual(res.uploadedMonths.sort(), ["2026-10", "2026-11"]);
    assert.ok(metaPayload?.archiveShards?.["2026-10"]);
    assert.ok(metaPayload?.archiveShards?.["2026-11"]);

    const novPayload = JSON.parse(zlib.gunzipSync(uploads.get("floors/L1/catalog/details-archive-2026-11.json.gz")).toString("utf8"));
    assert.equal(novPayload.items["KP-NOV"].n, "KALUNG NOV");
    assert.equal(novPayload.items["KP-ACTIVE-SKIP"], undefined);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test("buildPhotoCandidatePaths skips raw UNC fallback when existing localDirs are supplied", () => {
  const uncPath = "\\\\M3200\\FotoBarangJanganDihapus(Atas)\\2026\\01\\325771.png";

  const localOnly = buildPhotoCandidatePaths(uncPath, {
    sourceFloor: "L2",
    localDirs: ["D:\\FotoBarangJanganDihapus(Atas)"],
  });
  assert.equal(localOnly.some((p) => p.startsWith("\\\\M3200")), false);
  assert.equal(localOnly.some((p) => p.endsWith("325771.png")), true);

  const uncFallback = buildPhotoCandidatePaths(uncPath, {
    sourceFloor: "L2",
    localDirs: [],
  });
  assert.deepEqual(uncFallback, [uncPath]);

  assert.equal(EDIT_SCAN_INTERVAL_MS, 2 * 60 * 60 * 1000);
});

test("refreshLocBaseSnapshot removes recentDeleted items and clears stale recentDeleted keys via FieldValue.delete", async () => {
  let savedBuffer = null;
  let mergedMeta = null;
  const initialGz = zlib.gzipSync(
    Buffer.from(
      JSON.stringify({
        version: "20261201-020000",
        items: {
          "CM-KEEP": ["brankas", "CINCIN", null, 10],
          "CM-DEL": ["posting", "CINCIN", null, 10],
        },
      })
    )
  );

  const mockDb = {
    collection: () => ({
      doc: () => ({
        collection: (name) => {
          if (name === "meta") {
            return {
              doc: () => ({
                async get() {
                  return {
                    exists: true,
                    data: () => ({
                      locPath: "floors/L1/catalog/loc-base.json.gz",
                      locVersion: "20261201-020000",
                      locAt: { toMillis: () => 4000 },
                      recentDeleted: { "CM-DEL": 20000 },
                    }),
                  };
                },
                async set(payload) {
                  mergedMeta = payload;
                },
              }),
            };
          }
          const chain = {
            where: () => chain,
            select: () => chain,
            async get() {
              return { size: 0, forEach: () => {} };
            },
          };
          return chain;
        },
      }),
    }),
  };

  const res = await refreshLocBaseSnapshot({
    admin: {
      firestore: {
        Timestamp: { fromMillis: (ms) => ({ toMillis: () => ms }) },
        FieldValue: { delete: () => "__DELETE_SENTINEL__" },
      },
    },
    db: mockDb,
    bucket: {
      file: () => ({
        async download() {
          return [initialGz];
        },
        async save(buf) {
          savedBuffer = buf;
        },
      }),
    },
    floorId: "L1",
  });

  assert.equal(res.updated, true);
  assert.equal(res.recentDeletedApplied, 1);
  assert.equal(res.totalActiveLocations, 1);
  const unpacked = JSON.parse(zlib.gunzipSync(savedBuffer).toString("utf8"));
  assert.deepEqual(unpacked.items, { "CM-KEEP": ["brankas", "CINCIN", null, 10] });
  assert.equal(mergedMeta.recentDeleted["CM-DEL"], "__DELETE_SENTINEL__");
});

test("deleteDocRefsInSmallBatches chunks deletes and falls back to single-doc delete on Transaction too big", async () => {
  const batchSizes = [];
  const singleDeletes = [];
  const makeRefs = (n) =>
    Array.from({ length: n }, (_, idx) => ({
      id: `d_${idx}`,
      async delete() {
        singleDeletes.push(`d_${idx}`);
      },
    }));

  // 1. Normal chunking into batches of 5
  const mockDbNormal = {
    batch() {
      const ops = [];
      return {
        delete(ref) {
          ops.push(ref.id);
        },
        async commit() {
          batchSizes.push(ops.length);
        },
      };
    },
  };
  await deleteDocRefsInSmallBatches(mockDbNormal, makeRefs(12), 5);
  assert.deepEqual(batchSizes, [5, 5, 2]);
  assert.deepEqual(singleDeletes, []);

  // 2. Oversized batch throws INVALID_ARGUMENT: Transaction too big -> falls back to ref.delete()
  const mockDbTooBig = {
    batch() {
      return {
        delete() {},
        async commit() {
          const err = new Error("3 INVALID_ARGUMENT: Transaction too big. Decrease transaction size.");
          err.code = 3;
          throw err;
        },
      };
    },
  };
  await deleteDocRefsInSmallBatches(mockDbTooBig, makeRefs(3), 5);
  assert.deepEqual(singleDeletes, ["d_0", "d_1", "d_2"]);
});
