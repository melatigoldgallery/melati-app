import zlib from "node:zlib";
import crypto from "node:crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { db, admin, SNAPSHOT_FLOORS, WITA_MS } from "../config.js";
import { resolveCallerRole, verifyPasswordHash } from "../helpers/auth-helpers.js";
import { toWitaParts, formatYmd, pad2 } from "../helpers/date-helpers.js";
import {
  executeMutationLogic,
  isRevertOrigin,
  markRecentDeletedInTx,
  deleteBarcodesInBatches,
} from "../helpers/barcode-helpers.js";

export const checkBarcodesStatus = onCall(
  { region: "asia-southeast2", memory: "256MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    if (!role) throw new HttpsError("unauthenticated", "Akses ditolak.");

    const { barcodes = [], floorId = "L1", skipHistory = false } = request.data || {};
    if (!Array.isArray(barcodes) || barcodes.length === 0) {
      return { results: [] };
    }

    const uniqueBarcodes = [...new Set(barcodes.map(b => (typeof b === 'string' ? b : b.barcode || '').trim().toUpperCase()))].filter(Boolean);
    if (uniqueBarcodes.length === 0) {
      return { results: [] };
    }
    const barcodeRefs = uniqueBarcodes.map(bc => db.collection("floors").doc(floorId).collection("barcodes").doc(bc));

    const snaps = await db.getAll(...barcodeRefs);

    const missingIndices = [];
    snaps.forEach((snap, idx) => {
      if (!snap.exists) {
        missingIndices.push(idx);
      }
    });

    let historySnaps = [];
    if (!skipHistory && missingIndices.length > 0) {
      const historyRefs = missingIndices.map(idx => 
        db.collection("floors").doc(floorId).collection("barcodesHistory").doc(uniqueBarcodes[idx])
      );
      historySnaps = await db.getAll(...historyRefs);
    }

    let historySnapIdx = 0;
    const results = snaps.map((snap, i) => {
      const barcode = uniqueBarcodes[i];
      if (!snap.exists) {
        const histSnap = historySnaps[historySnapIdx++];
        if (histSnap && histSnap.exists) {
          const data = histSnap.data();
          return {
            barcode,
            exists: true,
            isArchived: true,
            location: data.location || "",
            in_display: !!data.in_display,
            in_mutasi: !!data.in_mutasi,
            category: data.category || "",
            detailType: data.detailType || ""
          };
        }
        return { barcode, exists: false, status: "new" };
      }
      const data = snap.data();
      return { 
        barcode, 
        exists: true, 
        isArchived: false,
        location: data.location || "",
        in_display: !!data.in_display,
        in_mutasi: !!data.in_mutasi,
        category: data.category || "",
        detailType: data.detailType || ""
      };
    });

    return { results };
  }
);

export const executeBarcodeMutation = onCall(
  { region: "asia-southeast2", memory: "512MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    if (!["supervisor", "admin", "input", "staff"].includes(role)) {
      throw new HttpsError("permission-denied", "Akses ditolak. Membutuhkan izin petugas atau supervisor.");
    }

    const { 
      floorId = "L1", 
      barcodes = [], 
      origin,
      destination, 
      pemindah, 
      notes = "",
      defaultDetailType = "",
      category = "",
      allowCategoryOverride = false,
      allowNewBarcode = false,
      allowInPlaceMetadataSync = false
    } = request.data || {};

    if (!Array.isArray(barcodes) || barcodes.length === 0) {
      throw new HttpsError("invalid-argument", "Daftar barcode kosong.");
    }
    if (!destination || !pemindah) {
      throw new HttpsError("invalid-argument", "Lokasi tujuan dan petugas wajib diisi.");
    }

    const dbFloorRef = db.collection("floors").doc(floorId);

    await db.runTransaction(async (t) => {
      await executeMutationLogic(t, dbFloorRef, barcodes, destination, pemindah, notes, origin || "any", defaultDetailType, category, allowCategoryOverride, false, "", allowNewBarcode, Boolean(allowInPlaceMetadataSync));
    });

    return { success: true };
  }
);

const DEFAULT_STORAGE_BUCKET = "sistem-antrian-76aa8.firebasestorage.app";
const INACTIVE_LOCATIONS = new Set(["laku", "mutasi"]);

function getStorageBucket() {
  let bucketName = admin.app()?.options?.storageBucket || "";
  if (!bucketName && process.env.FIREBASE_CONFIG) {
    try {
      bucketName = JSON.parse(process.env.FIREBASE_CONFIG).storageBucket || "";
    } catch {
      bucketName = "";
    }
  }
  return admin.storage().bucket(bucketName || DEFAULT_STORAGE_BUCKET);
}

function formatWitaVersion(ms) {
  const shifted = new Date(ms + WITA_MS);
  return (
    `${shifted.getUTCFullYear()}${pad2(shifted.getUTCMonth() + 1)}${pad2(shifted.getUTCDate())}-` +
    `${pad2(shifted.getUTCHours())}${pad2(shifted.getUTCMinutes())}${pad2(shifted.getUTCSeconds())}`
  );
}

async function deleteArchivedBarcodePhotos(bucket, floorId, barcodeIds, log = logger) {
  if (!bucket || !Array.isArray(barcodeIds) || barcodeIds.length === 0) return 0;
  let deleted = 0;
  for (let i = 0; i < barcodeIds.length; i += 50) {
    const chunk = barcodeIds.slice(i, i + 50);
    const results = await Promise.allSettled(
      chunk.map((barcodeId) =>
        bucket.file(`floors/${floorId}/barcode-photos/${barcodeId}.webp`).delete({ ignoreNotFound: true })
      )
    );
    results.forEach((res, idx) => {
      if (res.status === "fulfilled") {
        deleted++;
      } else {
        log.warn(`Failed deleting photo for archived barcode ${floorId}/${chunk[idx]}:`, res.reason?.message || res.reason);
      }
    });
  }
  return deleted;
}

export async function performBarcodeArchiving(floorId, daysThreshold = 30, deps = {}) {
  const firestore = deps.firestore || db;
  const bucket = deps.bucket !== undefined ? deps.bucket : getStorageBucket();
  const log = deps.logger || logger;
  const FieldValue = deps.FieldValue || admin.firestore.FieldValue;
  const batchLimit = Math.max(1, Number(deps.batchLimit) || 1000);
  const maxBatches = Math.max(1, Number(deps.maxBatches) || 3);

  const dbFloorRef = firestore.collection("floors").doc(floorId);
  const thresholdDate = new Date(Date.now() - daysThreshold * 24 * 60 * 60 * 1000);

  log.info(`Archiving inactive barcodes for floor ${floorId} older than ${thresholdDate.toISOString()}`);

  const archivedIds = [];
  for (let batchIdx = 0; batchIdx < maxBatches; batchIdx++) {
    const snap = await dbFloorRef.collection("barcodes")
      .where("location", "in", ["laku", "mutasi"])
      .where("lastUpdated", "<", thresholdDate)
      .limit(batchLimit)
      .get();

    if (snap.empty) break;

    const batchWriter = firestore.bulkWriter();
    const batchArchivedIds = [];

    snap.forEach((doc) => {
      const data = doc.data() || {};
      const loc = String(data.location || "").trim().toLowerCase();
      // Never archive active locations such as barang-display, brankas, or posting.
      if (!INACTIVE_LOCATIONS.has(loc)) return;

      const barcodeId = doc.id;
      const historyRef = dbFloorRef.collection("barcodesHistory").doc(barcodeId);

      // Copy to barcodesHistory
      batchWriter.set(historyRef, {
        ...data,
        archivedAt: FieldValue.serverTimestamp(),
      });

      // Delete from active barcodes
      batchWriter.delete(doc.ref);
      batchArchivedIds.push(barcodeId);
    });

    if (batchArchivedIds.length > 0) {
      await batchWriter.close();
      archivedIds.push(...batchArchivedIds);
    }

    if (batchArchivedIds.length === 0 || snap.size < batchLimit) break;
  }

  if (archivedIds.length === 0) {
    log.info(`No inactive barcodes to archive for floor ${floorId}.`);
    return { archivedCount: 0, archivedIds: [] };
  }
  await deleteArchivedBarcodePhotos(bucket, floorId, archivedIds, log);

  log.info(`Successfully archived ${archivedIds.length} barcodes for floor ${floorId}.`);
  return { archivedCount: archivedIds.length, archivedIds };
}

function toEpochSeconds(val) {
  const ms = toMillisSafe(val);
  return ms > 0 ? Math.floor(ms / 1000) : 0;
}

function toMillisSafe(val) {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return val.getTime();
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

export { markRecentDeletedInTx };

export async function patchLocBaseSnapshot(floorId, archivedIds = [], deps = {}) {
  const firestore = deps.firestore || db;
  const bucket = deps.bucket !== undefined ? deps.bucket : getStorageBucket();
  const log = deps.logger || logger;
  const Timestamp = deps.Timestamp || admin.firestore.Timestamp;
  const FieldValue = deps.FieldValue || admin.firestore.FieldValue;

  const dbFloorRef = firestore.collection("floors").doc(floorId);
  const metaRef = dbFloorRef.collection("meta").doc("catalogIndex");
  const metaSnap = await metaRef.get();
  const metaData = metaSnap.exists ? metaSnap.data() || {} : {};
  const locPath = metaData.locPath || `floors/${floorId}/catalog/loc-base.json.gz`;

  // Catat timestamp sebelum query agar mutasi selama proses tidak terlewat di siklus berikutnya
  const nextLocAt = Timestamp.now();
  const nextLocAtMs = typeof nextLocAt.toMillis === "function" ? nextLocAt.toMillis() : Date.now();
  const prevLocAt = metaData.locAt || null;
  const recentDeleted = metaData.recentDeleted && typeof metaData.recentDeleted === "object" ? metaData.recentDeleted : {};
  const staleDeletedKeys = [];
  for (const [rawBc, delVal] of Object.entries(recentDeleted)) {
    const delMs = toMillisSafe(delVal);
    if (delMs <= nextLocAtMs) {
      staleDeletedKeys.push(rawBc);
    }
  }

  let items = null;
  if (prevLocAt && metaData.locVersion) {
    try {
      const [buf] = await bucket.file(locPath).download();
      const parsed = JSON.parse(zlib.gunzipSync(buf).toString("utf8"));
      if (parsed && parsed.items && typeof parsed.items === "object") {
        items = { ...parsed.items };
      }
    } catch (err) {
      log.warn(`Existing loc-base unavailable for ${floorId}, rebuilding full active snapshot:`, err.message);
    }
  }

  let locItemsChanged = false;
  if (items && prevLocAt) {
    const deltaSnap = await dbFloorRef.collection("barcodes")
      .where("lastUpdated", ">", prevLocAt)
      .select("location", "category", "detailType", "lastUpdated")
      .get();

    for (const archivedId of archivedIds) {
      if (Object.prototype.hasOwnProperty.call(items, archivedId)) {
        delete items[archivedId];
        locItemsChanged = true;
      }
    }

    // Apply recentDeleted before deltaSnap so barcodes deleted then re-created today stay present.
    for (const [rawBc, delVal] of Object.entries(recentDeleted)) {
      const bc = String(rawBc || "").trim().toUpperCase();
      if (!bc || !Object.prototype.hasOwnProperty.call(items, bc)) continue;
      const delMs = toMillisSafe(delVal);
      const tuple = items[bc];
      const itemUpdatedSec = Array.isArray(tuple) ? Number(tuple[3]) || 0 : 0;
      if (!delMs || !itemUpdatedSec || Math.floor(delMs / 1000) >= itemUpdatedSec) {
        delete items[bc];
        locItemsChanged = true;
      }
    }

    deltaSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const loc = String(d.location || "").trim();
      const bc = docSnap.id.trim().toUpperCase();
      if (!loc || INACTIVE_LOCATIONS.has(loc)) {
        if (Object.prototype.hasOwnProperty.call(items, bc)) {
          delete items[bc];
          locItemsChanged = true;
        }
      } else {
        items[bc] = [
          loc,
          String(d.category || "").trim().toUpperCase(),
          d.detailType || null,
          toEpochSeconds(d.lastUpdated),
        ];
        locItemsChanged = true;
      }
    });

    if (!locItemsChanged) {
      if (staleDeletedKeys.length > 0 && typeof FieldValue?.delete === "function") {
        const recentDeletedPatch = {};
        for (const k of staleDeletedKeys) recentDeletedPatch[k] = FieldValue.delete();
        await metaRef.set({ recentDeleted: recentDeletedPatch }, { merge: true });
      }
      log.info(`No loc-base delta changes for floor ${floorId}.`);
      return { updated: false, totalActiveLocations: Object.keys(items).length };
    }
  } else {
    const fullSnap = await dbFloorRef.collection("barcodes")
      .select("location", "category", "detailType", "lastUpdated")
      .get();

    items = {};
    fullSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const loc = String(d.location || "").trim();
      if (!loc || INACTIVE_LOCATIONS.has(loc)) return;
      items[docSnap.id.trim().toUpperCase()] = [
        loc,
        String(d.category || "").trim().toUpperCase(),
        d.detailType || null,
        toEpochSeconds(d.lastUpdated),
      ];
    });
  }

  const locVersion = formatWitaVersion(nextLocAtMs);
  const locToken = crypto.randomBytes(4).toString("hex");
  const gzBuffer = zlib.gzipSync(
    Buffer.from(JSON.stringify({ version: locVersion, generatedAt: nextLocAtMs, items }), "utf8")
  );

  await bucket.file(locPath).save(gzBuffer, {
    resumable: false,
    contentType: "application/gzip",
    metadata: {
      cacheControl: "public, max-age=86400",
      metadata: { firebaseStorageDownloadTokens: locToken },
    },
  });

  const totalActiveLocations = Object.keys(items).length;
  const metaPatch = {
    locVersion,
    locAt: nextLocAt,
    locPath,
    locToken,
    totalActiveLocations,
  };
  if (staleDeletedKeys.length > 0 && typeof FieldValue?.delete === "function") {
    const recentDeletedPatch = {};
    for (const k of staleDeletedKeys) recentDeletedPatch[k] = FieldValue.delete();
    metaPatch.recentDeleted = recentDeletedPatch;
  }
  await metaRef.set(metaPatch, { merge: true });

  log.info(`Updated loc-base.json.gz for ${floorId}: v${locVersion}, ${totalActiveLocations} active items.`);
  return { updated: true, locVersion, totalActiveLocations };
}

export const scheduledArchiveInactiveBarcodes = onSchedule(
  {
    schedule: "0 2 * * *", // 2 AM WITA everyday
    timeZone: "Asia/Makassar", // WITA
    region: "asia-southeast2",
    memory: "512MiB",
    timeoutSeconds: 300,
  },
  async () => {
    for (const floorId of SNAPSHOT_FLOORS) {
      try {
        const { archivedIds } = await performBarcodeArchiving(floorId, 30);
        await patchLocBaseSnapshot(floorId, archivedIds);
      } catch (err) {
        logger.error(`Error archiving barcodes / patching loc-base for floor ${floorId}:`, err);
      }
    }
  }
);

export const deleteSingleBarcode = onCall(
  { region: "asia-southeast2", memory: "256MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    if (role !== "supervisor") {
      throw new HttpsError("permission-denied", "Akses ditolak. Fitur ini hanya dapat dijalankan oleh Supervisor.");
    }

    const { barcodeId, floorId = "L1" } = request.data || {};
    if (!barcodeId) {
      throw new HttpsError("invalid-argument", "barcodeId wajib diisi.");
    }

    const dbFloorRef = db.collection("floors").doc(floorId);
    await deleteBarcodesInBatches(
      (fn) => db.runTransaction(fn),
      dbFloorRef,
      [barcodeId],
      { requireAllExist: true, petugas: "Supervisor" }
    );

    return { success: true };
  }
);

export const deleteBarcodesBatch = onCall(
  { region: "asia-southeast2", memory: "512MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    if (role !== "supervisor") {
      throw new HttpsError("permission-denied", "Akses ditolak. Fitur ini hanya dapat dijalankan oleh Supervisor.");
    }

    const { barcodes = [], floorId = "L1" } = request.data || {};
    if (!Array.isArray(barcodes) || barcodes.length === 0) {
      throw new HttpsError("invalid-argument", "barcodes wajib berupa array yang tidak kosong.");
    }

    const dbFloorRef = db.collection("floors").doc(floorId);
    const result = await deleteBarcodesInBatches(
      (fn) => db.runTransaction(fn),
      dbFloorRef,
      barcodes,
      { requireAllExist: false, petugas: "Supervisor" }
    );

    return { success: true, ...result };
  }
);

export const revertMutationLog = onCall(
  { region: "asia-southeast2", memory: "512MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    const { logId, floorId = "L1", accessCode = "" } = request.data || {};
    if (!logId) {
      throw new HttpsError("invalid-argument", "logId wajib diisi.");
    }

    const isSupervisor = role === "supervisor";
    if (!isSupervisor) {
      let isCodeValid = false;
      if (accessCode) {
        const snap = await db.collection("floors").doc(floorId).collection("settings").doc("passwords").get();
        const stored = snap.exists ? (snap.data()?.inputBaruDisplay ?? "admin123") : "admin123";
        isCodeValid = verifyPasswordHash(accessCode.trim(), stored) || accessCode.trim() === stored;
      }
      if (!isCodeValid) {
        throw new HttpsError("permission-denied", "Akses ditolak. Fitur ini memerlukan otorisasi Supervisor/Admin atau kode akses Tim Input yang valid.");
      }
    }

    const dbFloorRef = db.collection("floors").doc(floorId);
    const logRef = dbFloorRef.collection("barcodeMutationLogs").doc(logId);

    await db.runTransaction(async (t) => {
      const logSnap = await t.get(logRef);
      if (!logSnap.exists) {
        throw new HttpsError("not-found", "Log mutasi tidak ditemukan.");
      }

      const logData = logSnap.data();
      const barcodes = logData.barcodes || [];
      const destination = logData.destination;

      if (barcodes.length === 0) {
        throw new HttpsError("failed-precondition", "Tidak ada barcode di dalam log ini.");
      }

      // Collect target locations for stocks update
      const targetLocations = new Set([destination]);
      barcodes.forEach(b => {
        if (isRevertOrigin(b.origin, destination)) targetLocations.add(b.origin);
      });

      const stockLocationList = Array.from(targetLocations);
      const stockRefs = stockLocationList.map(loc => dbFloorRef.collection("stocks").doc(loc));
      const stockSnaps = await Promise.all(stockRefs.map(ref => t.get(ref)));

      const stockDataMap = {};
      stockLocationList.forEach((loc, idx) => {
        stockDataMap[loc] = stockSnaps[idx].exists ? stockSnaps[idx].data() : {};
      });

      // Calculate stock adjustments
      // We are REVERTING, so we do the opposite of the mutation:
      // - Decrement 'destination' by 1 for each barcode
      // - If origin is a real previous location (!== destination, !== 'sistem_baru'), increment 'origin' by 1
      const changes = {};
      const addChange = (loc, cat, type, diff) => {
        if (!changes[loc]) changes[loc] = {};
        if (!changes[loc][cat]) changes[loc][cat] = { quantity: 0, details: {} };
        changes[loc][cat].quantity += diff;
        if (type) {
          if (!changes[loc][cat].details[type]) changes[loc][cat].details[type] = 0;
          changes[loc][cat].details[type] += diff;
        }
      };

      const deletedBarcodeIds = [];
      for (const b of barcodes) {
        const barcodeId = b.barcode.trim().toUpperCase();
        const origin = b.origin || destination;
        const category = b.category;
        const detailType = b.detailType;

        if (isRevertOrigin(origin, destination)) {
          addChange(destination, category, detailType, -1);
          addChange(origin, category, detailType, 1);
          
          // Revert barcode location to origin
          const bcRef = dbFloorRef.collection("barcodes").doc(barcodeId);
          t.set(bcRef, {
            location: origin,
            in_display: origin === "barang-display",
            in_mutasi: ["mutasi", "laku"].includes(origin),
            lastUpdated: admin.firestore.FieldValue.serverTimestamp()
          }, { merge: true });
        } else {
          // It was a new registration, so delete it
          addChange(destination, category, detailType, -1);
          const bcRef = dbFloorRef.collection("barcodes").doc(barcodeId);
          t.delete(bcRef);
          deletedBarcodeIds.push(barcodeId);
        }
      }

      if (deletedBarcodeIds.length > 0) {
        markRecentDeletedInTx(t, dbFloorRef, deletedBarcodeIds);
      }

      // Apply changes to stocks
      for (const loc of Object.keys(changes)) {
        const data = stockDataMap[loc] || {};
        const locChanges = changes[loc];
        const updatedData = { ...data };

        for (const cat of Object.keys(locChanges)) {
          const existing = data[cat] || { quantity: 0, lastUpdated: null, history: [] };
          const currentQty = parseInt(existing.quantity, 10) || 0;
          const diffQty = locChanges[cat].quantity;
          const newQty = Math.max(0, currentQty + diffQty);

          const updatedCategory = {
            quantity: newQty,
            lastUpdated: new Date().toISOString(),
            history: Array.isArray(existing.history) ? [...existing.history] : []
          };

          if (diffQty !== 0) {
            updatedCategory.history.unshift({
              date: new Date().toISOString(),
              action: diffQty > 0 ? "Tambah" : "Kurangi",
              quantity: Math.abs(diffQty),
              oldQuantity: currentQty,
              newQuantity: newQty,
              petugas: "Supervisor",
              keterangan: `Pembatalan Sesi Mutasi/Upload (Log ID: ${logId})`
            });
            if (updatedCategory.history.length > 25) {
              updatedCategory.history = updatedCategory.history.slice(0, 25);
            }
          }

          const existingDetails = existing.details || {};
          const updatedDetails = { ...existingDetails };
          const catDetailsChanges = locChanges[cat].details;

          for (const type of Object.keys(catDetailsChanges)) {
            const currentTypeQty = parseInt(existingDetails[type], 10) || 0;
            const diffTypeQty = catDetailsChanges[type];
            updatedDetails[type] = Math.max(0, currentTypeQty + diffTypeQty);
          }

          if (Object.keys(updatedDetails).length > 0) {
            updatedCategory.details = updatedDetails;
          }

          updatedData[cat] = updatedCategory;
        }

        const stockRef = dbFloorRef.collection("stocks").doc(loc);
        t.set(stockRef, updatedData, { merge: true });
      }

      // Write dailyStockLogs
      const dateStr = formatYmd(toWitaParts(new Date()));
      const dailyLogRef = dbFloorRef.collection("dailyStockLogs").doc(dateStr);
      const dailyLogs = [];

      for (const loc of Object.keys(changes)) {
        const locChanges = changes[loc];
        const data = stockDataMap[loc] || {};
        for (const cat of Object.keys(locChanges)) {
          const diffQty = locChanges[cat].quantity;
          if (diffQty !== 0) {
            const existing = data[cat] || { quantity: 0 };
            const beforeQty = parseInt(existing.quantity, 10) || 0;
            const afterQty = Math.max(0, beforeQty + diffQty);

            dailyLogs.push({
              timestamp: admin.firestore.Timestamp.now(),
              jenis: cat,
              lokasi: loc,
              action: diffQty > 0 ? "tambah" : "kurangi",
              before: beforeQty,
              after: afterQty,
              quantity: Math.abs(diffQty),
              userName: "Supervisor",
              keterangan: `Pembatalan Sesi Mutasi/Upload (Log ID: ${logId})`
            });
          }
        }
      }

      if (dailyLogs.length > 0) {
        t.set(dailyLogRef, {
          date: dateStr,
          logs: admin.firestore.FieldValue.arrayUnion(...dailyLogs)
        }, { merge: true });
      }

      // Delete the log document itself
      t.delete(logRef);
    });

    return { success: true };
  }
);
