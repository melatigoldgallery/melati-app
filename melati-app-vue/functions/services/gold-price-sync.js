import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { db } from "../config.js";
import { resolveCallerRole } from "../helpers/auth-helpers.js";

const REGION = "asia-southeast2";
const RETRY_MAX_AGE_MS = 5 * 60 * 1000;
const GOLD_PRICE_TIMEOUT_MS = 10_000;
const LM_UPLOAD_TIMEOUT_MS = 15_000;
const MAX_LM_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_EXT = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};
const ADMIN_ROLES = new Set(["supervisor", "admin"]);

export function mapGoldPriceItems(items = []) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    const hasBranded = Boolean(item?.hasBranded);
    const rawBranded = Number(item?.hargaBranded) || 0;
    return {
      kadar: String(item?.kadar || "").trim(),
      hasBranded,
      hargaNormal: Number(item?.hargaNormal) || 0,
      hargaBranded: hasBranded && rawBranded > 0 ? rawBranded : 0,
      hargaBuyback: Number(item?.hargaBuyback) || 0,
    };
  });
}

// Urutkan berdasarkan kadar agar perubahan posisi baris tanpa perubahan nominal dilewati
export function buildComparablePriceSignature(items = []) {
  const mapped = mapGoldPriceItems(items);
  mapped.sort((a, b) => {
    const kadarCmp = a.kadar.toUpperCase().localeCompare(b.kadar.toUpperCase());
    if (kadarCmp !== 0) return kadarCmp;
    if (a.hargaNormal !== b.hargaNormal) return a.hargaNormal - b.hargaNormal;
    if (a.hargaBuyback !== b.hargaBuyback) return a.hargaBuyback - b.hargaBuyback;
    if (a.hasBranded !== b.hasBranded) return Number(a.hasBranded) - Number(b.hasBranded);
    return a.hargaBranded - b.hargaBranded;
  });
  return JSON.stringify(mapped);
}

export function resolveLmSyncUrl(env = process.env) {
  const explicit = String(env.MEMBER_LM_SYNC_URL || "").trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const base = String(env.MEMBER_SYNC_URL || "").trim().replace(/\/+$/, "");
  return base ? `${base}/lm-images` : "";
}

export function parseLmImagePayload(raw, fieldLabel) {
  if (!raw || typeof raw !== "object") {
    throw new HttpsError("invalid-argument", `Format payload ${fieldLabel} tidak valid.`);
  }
  const mimeType = String(raw.mimeType || "").trim().toLowerCase();
  const ext = ALLOWED_MIME_EXT[mimeType];
  if (!ext) {
    throw new HttpsError(
      "invalid-argument",
      `Format ${fieldLabel} tidak didukung. Gunakan JPG, PNG, atau WebP.`
    );
  }

  let base64Str = String(raw.base64 || "").trim();
  const commaIdx = base64Str.indexOf(",");
  if (base64Str.startsWith("data:") && commaIdx !== -1) {
    base64Str = base64Str.slice(commaIdx + 1);
  }
  base64Str = base64Str.replace(/\s+/g, "");
  if (!base64Str || base64Str.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64Str)) {
    throw new HttpsError("invalid-argument", `Data base64 ${fieldLabel} tidak valid.`);
  }

  const buffer = Buffer.from(base64Str, "base64");
  if (buffer.length === 0 || buffer.length > MAX_LM_IMAGE_BYTES) {
    throw new HttpsError(
      "invalid-argument",
      `Ukuran ${fieldLabel} harus di antara 1 byte hingga 5 MB.`
    );
  }

  const rawName = String(raw.fileName || "").trim();
  const safeBase = rawName
    .replace(/\.[^.]+$/, "")
    .replace(/[^A-Za-z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 60);
  const fileName = `${safeBase || fieldLabel}.${ext}`;

  return { buffer, mimeType, fileName };
}

export async function handleGoldPriceSyncEvent(event, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const log = deps.log || logger;
  const nowMs = typeof deps.nowMs === "number" ? deps.nowMs : Date.now();

  const afterSnap = event?.data?.after;
  if (!afterSnap?.exists) {
    return { skipped: "deleted" };
  }

  const after = afterSnap.data() || {};
  if (!Array.isArray(after.items) || after.items.length === 0) {
    return { skipped: "empty-items" };
  }

  const before = event?.data?.before?.exists ? event.data.before.data() : null;
  const priceUnchanged =
    before &&
    Array.isArray(before.items) &&
    buildComparablePriceSignature(before.items) === buildComparablePriceSignature(after.items);
  const saveTimestampUnchanged =
    before &&
    String(before.lastUpdated || "") === String(after.lastUpdated || "");
  // Lewati hanya jika harga & lastUpdated sama (mis. merge preview LM); tetap push tiap klik Simpan
  if (priceUnchanged && saveTimestampUnchanged) {
    return { skipped: "unchanged" };
  }

  const syncUrl = String(env.MEMBER_SYNC_URL || "").trim();
  const syncToken = String(env.MEMBER_SYNC_TOKEN || "").trim();
  if (!syncUrl || !syncToken) {
    log.warn("MEMBER_SYNC_URL atau MEMBER_SYNC_TOKEN belum diset; sinkronisasi harga emas dilewati.");
    return { skipped: "missing-env" };
  }

  // Batasi retry Eventarc agar event >5 menit tidak mengulang terus atau menimpa harga baru
  const eventMs = event?.time ? Date.parse(event.time) : NaN;
  if (Number.isFinite(eventMs) && nowMs - eventMs > RETRY_MAX_AGE_MS) {
    log.warn("Sinkronisasi harga emas dilewati karena umur event melebihi 5 menit.", {
      eventTime: event.time,
    });
    return { skipped: "expired-event" };
  }

  const payload = {
    items: mapGoldPriceItems(after.items),
    lastUpdated: after.lastUpdated || new Date(nowMs).toISOString(),
    updatedBy: after.updatedBy || null,
  };

  let res;
  try {
    res = await fetchImpl(syncUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Sync-Token": syncToken,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(GOLD_PRICE_TIMEOUT_MS),
    });
  } catch (err) {
    const cause = err?.cause?.code || err?.cause?.message || "";
    const detail = cause ? `${err?.message || "fetch failed"} (${cause})` : String(err?.message || err);
    log.error(`Sync harga emas gagal (network/timeout): ${detail}`);
    throw err;
  }

  if (res.ok) {
    let body = {};
    try {
      body = await res.json();
    } catch {
      body = {};
    }
    log.info("Sync harga emas ke member-laravel berhasil.", {
      created_count: body.created_count,
      updated_count: body.updated_count,
      deactivated_count: body.deactivated_count,
      skipped: body.skipped,
    });
    return { ok: true, status: res.status, result: body };
  }

  const errText = await res.text().catch(() => "");
  if (res.status >= 400 && res.status < 500) {
    log.error("Sync harga emas ditolak (4xx), tidak di-retry.", {
      status: res.status,
      body: errText,
    });
    return { ok: false, status: res.status, skipped: "client-error" };
  }

  log.error("Sync harga emas gagal (5xx), akan di-retry selama umur event <= 5 menit.", {
    status: res.status,
    body: errText,
  });
  throw new Error(`Sync harga emas gagal dengan status HTTP ${res.status}`);
}

export async function handleUploadLmImages(request, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetchImpl || fetch;
  const log = deps.log || logger;
  const resolveRole = deps.resolveRole || resolveCallerRole;
  const nowMs = typeof deps.nowMs === "number" ? deps.nowMs : Date.now();
  const docRef = deps.docRef || db.collection("settings").doc("hargaDisplay");

  const role = await resolveRole(request);
  if (!ADMIN_ROLES.has(role)) {
    throw new HttpsError(
      "permission-denied",
      "Hanya admin atau supervisor yang dapat mengunggah tabel LM."
    );
  }

  const lmSyncUrl = resolveLmSyncUrl(env);
  const syncToken = String(env.MEMBER_SYNC_TOKEN || "").trim();
  if (!lmSyncUrl || !syncToken) {
    throw new HttpsError(
      "failed-precondition",
      "Konfigurasi MEMBER_SYNC_URL / MEMBER_SYNC_TOKEN belum diset di backend."
    );
  }

  const rawPrice = request.data?.lmPriceImage;
  const rawBuyback = request.data?.lmBuybackImage;
  if (!rawPrice && !rawBuyback) {
    throw new HttpsError(
      "invalid-argument",
      "Minimal satu foto (Tabel Harga LM atau Buyback LM) wajib dipilih."
    );
  }

  const priceImg = rawPrice ? parseLmImagePayload(rawPrice, "lm_price_image") : null;
  const buybackImg = rawBuyback ? parseLmImagePayload(rawBuyback, "lm_buyback_image") : null;

  const formData = new FormData();
  if (priceImg) {
    formData.append(
      "lm_price_image",
      new Blob([priceImg.buffer], { type: priceImg.mimeType }),
      priceImg.fileName
    );
  }
  if (buybackImg) {
    formData.append(
      "lm_buyback_image",
      new Blob([buybackImg.buffer], { type: buybackImg.mimeType }),
      buybackImg.fileName
    );
  }
  formData.append("lastUpdated", new Date(nowMs).toISOString());
  formData.append("updatedBy", String(request.auth?.token?.email || request.auth?.uid || "admin"));

  let res;
  try {
    res = await fetchImpl(lmSyncUrl, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "X-Sync-Token": syncToken,
      },
      body: formData,
      signal: AbortSignal.timeout(LM_UPLOAD_TIMEOUT_MS),
    });
  } catch (err) {
    const isTimeout = err?.name === "TimeoutError" || err?.name === "AbortError";
    const cause = err?.cause?.code || err?.cause?.message || "";
    const detail = cause ? `${err?.message || "fetch failed"} (${cause})` : String(err?.message || err);
    log.error(`Upload gambar LM gagal (network/timeout): ${detail}`);
    throw new HttpsError(
      isTimeout ? "deadline-exceeded" : "unavailable",
      isTimeout
        ? "Waktu upload ke website publik habis (timeout 15 detik)."
        : "Gagal terhubung ke server website publik."
    );
  }

  const rawBody = await res.text().catch(() => "");
  if (!res.ok) {
    let serverMsg = "";
    try {
      const parsedErr = JSON.parse(rawBody);
      serverMsg = parsedErr?.message || "";
    } catch {
      serverMsg = "";
    }
    log.error("Upload gambar LM ditolak website publik.", {
      status: res.status,
      body: rawBody,
    });
    const detail = serverMsg ? `: ${serverMsg}` : "";
    throw new HttpsError(
      "internal",
      `Upload tabel LM gagal (HTTP ${res.status})${detail}`
    );
  }

  let result = {};
  try {
    result = JSON.parse(rawBody);
  } catch {
    result = {};
  }

  const mergePatch = {};
  if (typeof result.lm_price_image_url === "string" && result.lm_price_image_url.trim()) {
    mergePatch.lmPriceImageUrl = result.lm_price_image_url.trim();
  }
  if (typeof result.lm_buyback_image_url === "string" && result.lm_buyback_image_url.trim()) {
    mergePatch.lmBuybackImageUrl = result.lm_buyback_image_url.trim();
  }
  if (result.updated_at_wita) {
    mergePatch.lmUpdatedAtWita = result.updated_at_wita;
  }

  if (Object.keys(mergePatch).length > 0) {
    await docRef.set(mergePatch, { merge: true });
  }

  log.info("Upload gambar LM ke member-laravel berhasil.", {
    updatedPrice: Boolean(priceImg),
    updatedBuyback: Boolean(buybackImg),
  });

  return {
    lm_price_image_url: result.lm_price_image_url || null,
    lm_buyback_image_url: result.lm_buyback_image_url || null,
    updated_at_wita: result.updated_at_wita || null,
  };
}

export const syncGoldPricesToMember = onDocumentWritten(
  {
    document: "settings/hargaDisplay",
    region: REGION,
    memory: "256MiB",
    timeoutSeconds: 30,
    retry: true,
  },
  (event) => handleGoldPriceSyncEvent(event)
);

export const uploadLmImagesToMember = onCall(
  {
    region: REGION,
    memory: "256MiB",
    timeoutSeconds: 30,
    cors: true,
  },
  (request) => handleUploadLmImages(request)
);
