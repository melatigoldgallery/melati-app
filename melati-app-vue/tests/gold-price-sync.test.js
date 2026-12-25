import test from "node:test";
import assert from "node:assert/strict";
import {
  buildComparablePriceSignature,
  handleGoldPriceSyncEvent,
  handleUploadLmImages,
  parseLmImagePayload,
  resolveLmSyncUrl,
} from "../functions/services/gold-price-sync.js";

function makeSnap(data, exists = true) {
  return {
    exists,
    data: () => data,
  };
}

function makeLogger() {
  return {
    infos: [],
    warns: [],
    errors: [],
    info(...args) { this.infos.push(args); },
    warn(...args) { this.warns.push(args); },
    error(...args) { this.errors.push(args); },
  };
}

const SAMPLE_ITEMS = [
  { kadar: "18K", hasBranded: false, hargaNormal: 2125000, hargaBranded: 999999, hargaBuyback: 1868000 },
  { kadar: "17K", hasBranded: true, hargaNormal: 2050000, hargaBranded: 2170000, hargaBuyback: 1800000 },
];

test("buildComparablePriceSignature ignores row order and inactive branded value", () => {
  const reordered = [
    { kadar: "17K", hasBranded: true, hargaNormal: 2050000, hargaBranded: 2170000, hargaBuyback: 1800000 },
    { kadar: "18K", hasBranded: false, hargaNormal: 2125000, hargaBranded: 0, hargaBuyback: 1868000 },
  ];
  assert.equal(buildComparablePriceSignature(SAMPLE_ITEMS), buildComparablePriceSignature(reordered));
});

test("resolveLmSyncUrl falls back to MEMBER_SYNC_URL/lm-images and honors override", () => {
  assert.equal(
    resolveLmSyncUrl({ MEMBER_SYNC_URL: "https://example.test/api/v1/sync/gold-prices/" }),
    "https://example.test/api/v1/sync/gold-prices/lm-images"
  );
  assert.equal(
    resolveLmSyncUrl({
      MEMBER_SYNC_URL: "https://example.test/api/v1/sync/gold-prices",
      MEMBER_LM_SYNC_URL: "https://cdn.example.test/custom/",
    }),
    "https://cdn.example.test/custom"
  );
});

test("handleGoldPriceSyncEvent skips deleted, empty, unchanged, reordered, missing env, and expired events", async () => {
  const env = { MEMBER_SYNC_URL: "https://example.test/sync", MEMBER_SYNC_TOKEN: "secret" };
  const log = makeLogger();
  let calls = 0;
  const fetchImpl = async () => { calls++; return { ok: true, status: 200, json: async () => ({}) }; };

  assert.deepEqual(await handleGoldPriceSyncEvent({ data: { after: makeSnap(null, false) } }, { env, fetchImpl, log }), { skipped: "deleted" });
  assert.deepEqual(await handleGoldPriceSyncEvent({ data: { after: makeSnap({ items: [] }) } }, { env, fetchImpl, log }), { skipped: "empty-items" });

  // Non-price & reorder changes without lastUpdated change (e.g. LM preview merge)
  assert.deepEqual(
    await handleGoldPriceSyncEvent(
      {
        data: {
          before: makeSnap({ theme: "dark", lastUpdated: "2026-12-16T04:00:00.000Z", items: SAMPLE_ITEMS }),
          after: makeSnap({ theme: "light", lastUpdated: "2026-12-16T04:00:00.000Z", lmPriceImageUrl: "https://x/a.jpg", items: [...SAMPLE_ITEMS].reverse() }),
        },
      },
      { env, fetchImpl, log }
    ),
    { skipped: "unchanged" }
  );

  // Explicit Save (lastUpdated changed) pushes even if Firestore items are unchanged (Opsi A)
  const saveRes = await handleGoldPriceSyncEvent(
    {
      time: "2026-12-16T04:00:00.000Z",
      data: {
        before: makeSnap({ lastUpdated: "2026-12-16T04:00:00.000Z", items: SAMPLE_ITEMS }),
        after: makeSnap({ lastUpdated: "2026-12-16T04:01:00.000Z", items: SAMPLE_ITEMS }),
      },
    },
    { env, fetchImpl, log, nowMs: Date.parse("2026-12-16T04:01:10.000Z") }
  );
  assert.equal(saveRes.ok, true);
  assert.equal(calls, 1);
  calls = 0;

  // Missing env logs warning without crashing
  const changedEvent = {
    time: "2026-12-16T04:00:00.000Z",
    data: {
      before: makeSnap({ items: SAMPLE_ITEMS }),
      after: makeSnap({ items: [{ ...SAMPLE_ITEMS[0], hargaNormal: 2200000 }, SAMPLE_ITEMS[1]] }),
    },
  };
  assert.deepEqual(await handleGoldPriceSyncEvent(changedEvent, { env: {}, fetchImpl, log }), { skipped: "missing-env" });
  assert.equal(log.warns.length, 1);

  // Expired event (>5 min) stops retry loop
  assert.deepEqual(
    await handleGoldPriceSyncEvent(changedEvent, {
      env,
      fetchImpl,
      log,
      nowMs: Date.parse("2026-12-16T04:06:00.000Z"),
    }),
    { skipped: "expired-event" }
  );
  assert.equal(calls, 0);
});

test("handleGoldPriceSyncEvent handles 2xx, returns on 4xx, and throws on 5xx", async () => {
  const env = { MEMBER_SYNC_URL: "https://example.test/sync", MEMBER_SYNC_TOKEN: "tok-123" };
  const event = {
    time: "2026-12-16T04:00:00.000Z",
    data: {
      before: makeSnap({ items: SAMPLE_ITEMS }),
      after: makeSnap({
        items: [{ ...SAMPLE_ITEMS[0], hargaNormal: 2200000 }, SAMPLE_ITEMS[1]],
        lastUpdated: "2026-12-16T04:00:00.000Z",
        updatedBy: "admin@melati.test",
      }),
    },
  };
  const nowMs = Date.parse("2026-12-16T04:01:00.000Z");

  // 2xx sends normalized body and X-Sync-Token
  let captured = null;
  const log200 = makeLogger();
  const res200 = await handleGoldPriceSyncEvent(event, {
    env,
    log: log200,
    nowMs,
    fetchImpl: async (url, init) => {
      captured = { url, init };
      return {
        ok: true,
        status: 200,
        json: async () => ({ created_count: 0, updated_count: 1, deactivated_count: 0, skipped: false }),
      };
    },
  });
  assert.equal(res200.ok, true);
  assert.equal(captured.url, "https://example.test/sync");
  assert.equal(captured.init.headers["X-Sync-Token"], "tok-123");
  const parsedBody = JSON.parse(captured.init.body);
  assert.equal(parsedBody.items[0].hargaBranded, 0);
  assert.equal(parsedBody.updatedBy, "admin@melati.test");

  // 422 logs error and returns (no throw)
  const log422 = makeLogger();
  const res422 = await handleGoldPriceSyncEvent(event, {
    env,
    log: log422,
    nowMs,
    fetchImpl: async () => ({ ok: false, status: 422, text: async () => "invalid kadar" }),
  });
  assert.equal(res422.ok, false);
  assert.equal(res422.status, 422);
  assert.equal(log422.errors.length, 1);

  // 500 throws to trigger bounded retry
  const log500 = makeLogger();
  await assert.rejects(
    () =>
      handleGoldPriceSyncEvent(event, {
        env,
        log: log500,
        nowMs,
        fetchImpl: async () => ({ ok: false, status: 500, text: async () => "boom" }),
      }),
    /HTTP 500/
  );
});

test("parseLmImagePayload validates mime type, base64, and 5 MB limit", () => {
  const validBase64 = Buffer.from("fake-png-bytes").toString("base64");
  const parsed = parseLmImagePayload(
    { base64: `data:image/png;base64,${validBase64}`, mimeType: "image/png", fileName: "tabel harga.png" },
    "lm_price_image"
  );
  assert.equal(parsed.mimeType, "image/png");
  assert.equal(parsed.fileName, "tabel-harga.png");
  assert.equal(parsed.buffer.toString(), "fake-png-bytes");

  assert.throws(() => parseLmImagePayload({ base64: validBase64, mimeType: "image/gif" }, "lm_price_image"), /JPG, PNG, atau WebP/);

  const tooBig = Buffer.alloc(5 * 1024 * 1024 + 1, 1).toString("base64");
  assert.throws(() => parseLmImagePayload({ base64: tooBig, mimeType: "image/jpeg" }, "lm_price_image"), /5 MB/);
});

test("handleUploadLmImages enforces role, forwards FormData without Content-Type, and merges preview URLs", async () => {
  const env = { MEMBER_SYNC_URL: "https://example.test/api/v1/sync/gold-prices", MEMBER_SYNC_TOKEN: "tok-lm" };
  const log = makeLogger();
  const base64 = Buffer.from("img-bytes").toString("base64");

  // Non-admin rejected
  await assert.rejects(
    () =>
      handleUploadLmImages(
        { auth: { uid: "u1", token: { email: "staff@x.test" } }, data: { lmPriceImage: { base64, mimeType: "image/png" } } },
        { env, log, resolveRole: async () => "staff" }
      ),
    (err) => err?.code === "permission-denied"
  );

  // Empty payload rejected
  await assert.rejects(
    () =>
      handleUploadLmImages(
        { auth: { uid: "u2", token: { email: "admin@x.test" } }, data: {} },
        { env, log, resolveRole: async () => "admin" }
      ),
    (err) => err?.code === "invalid-argument"
  );

  // Valid upload merges URLs and omits manual Content-Type
  let captured = null;
  let merged = null;
  const result = await handleUploadLmImages(
    {
      auth: { uid: "u2", token: { email: "admin@x.test" } },
      data: {
        lmPriceImage: { base64, mimeType: "image/webp", fileName: "harga.webp" },
      },
    },
    {
      env,
      log,
      resolveRole: async () => "supervisor",
      docRef: {
        set: async (data, opts) => { merged = { data, opts }; },
      },
      fetchImpl: async (url, init) => {
        captured = { url, init };
        return {
          ok: true,
          status: 200,
          text: async () =>
            JSON.stringify({
              lm_price_image_url: "https://example.test/storage/lm-price.webp",
              lm_buyback_image_url: null,
              updated_at_wita: "2026-12-16 12:20 WITA",
            }),
        };
      },
    }
  );

  assert.equal(captured.url, "https://example.test/api/v1/sync/gold-prices/lm-images");
  assert.equal(captured.init.headers["Content-Type"], undefined);
  assert.equal(captured.init.headers["X-Sync-Token"], "tok-lm");
  assert.ok(captured.init.body instanceof FormData);
  assert.equal(captured.init.body.get("updatedBy"), "admin@x.test");
  assert.equal(merged.opts.merge, true);
  assert.deepEqual(merged.data, {
    lmPriceImageUrl: "https://example.test/storage/lm-price.webp",
    lmUpdatedAtWita: "2026-12-16 12:20 WITA",
  });
  assert.equal(result.lm_price_image_url, "https://example.test/storage/lm-price.webp");
});
