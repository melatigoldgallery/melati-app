import zlib from "node:zlib";
import crypto from "node:crypto";
import { onCall, HttpsError } from "firebase-functions/v2/https";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { db, admin, SNAPSHOT_FLOORS, WITA_MS } from "../config.js";
import { resolveCallerRole, verifyPasswordHash } from "../helpers/auth-helpers.js";
import { toWitaParts, formatYmd, pad2 } from "../helpers/date-helpers.js";
import { executeMutationLogic, isRevertOrigin } from "../helpers/barcode-helpers.js";

export const checkBarcodesStatus = onCall(
  { region: "asia-southeast2", memory: "512MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    if (!role) throw new HttpsError("unauthenticated", "Akses ditolak.");

    const { barcodes = [], floorId = "L1" } = request.data || {};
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
    if (missingIndices.length > 0) {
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
      allowNewBarcode = false
    } = request.data || {};

    if (!Array.isArray(barcodes) || barcodes.length === 0) {
      throw new HttpsError("invalid-argument", "Daftar barcode kosong.");
    }
    if (!destination || !pemindah) {
      throw new HttpsError("invalid-argument", "Lokasi tujuan dan petugas wajib diisi.");
    }

    const dbFloorRef = db.collection("floors").doc(floorId);

    await db.runTransaction(async (t) => {
      await executeMutationLogic(t, dbFloorRef, barcodes, destination, pemindah, notes, origin || "any", defaultDetailType, category, allowCategoryOverride, false, "", allowNewBarcode);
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

export async function patchLocBaseSnapshot(floorId, archivedIds = [], deps = {}) {
  const firestore = deps.firestore || db;
  const bucket = deps.bucket !== undefined ? deps.bucket : getStorageBucket();
  const log = deps.logger || logger;
  const Timestamp = deps.Timestamp || admin.firestore.Timestamp;

  const dbFloorRef = firestore.collection("floors").doc(floorId);
  const metaRef = dbFloorRef.collection("meta").doc("catalogIndex");
  const metaSnap = await metaRef.get();
  const metaData = metaSnap.exists ? metaSnap.data() || {} : {};
  const locPath = metaData.locPath || `floors/${floorId}/catalog/loc-base.json.gz`;

  // Catat timestamp sebelum query agar mutasi selama proses tidak terlewat di siklus berikutnya
  const nextLocAt = Timestamp.now();
  const nextLocAtMs = typeof nextLocAt.toMillis === "function" ? nextLocAt.toMillis() : Date.now();
  const prevLocAt = metaData.locAt || null;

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

  if (items && prevLocAt) {
    const deltaSnap = await dbFloorRef.collection("barcodes")
      .where("lastUpdated", ">", prevLocAt)
      .select("location", "category", "detailType")
      .get();

    if (deltaSnap.empty && archivedIds.length === 0) {
      log.info(`No loc-base delta changes for floor ${floorId}.`);
      return { updated: false, totalActiveLocations: Object.keys(items).length };
    }

    for (const archivedId of archivedIds) {
      delete items[archivedId];
    }

    deltaSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const loc = String(d.location || "").trim();
      if (!loc || INACTIVE_LOCATIONS.has(loc)) {
        delete items[docSnap.id];
      } else {
        items[docSnap.id] = [loc, String(d.category || "").trim().toUpperCase(), d.detailType || null];
      }
    });
  } else {
    const fullSnap = await dbFloorRef.collection("barcodes")
      .select("location", "category", "detailType")
      .get();

    items = {};
    fullSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const loc = String(d.location || "").trim();
      if (!loc || INACTIVE_LOCATIONS.has(loc)) return;
      items[docSnap.id] = [loc, String(d.category || "").trim().toUpperCase(), d.detailType || null];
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
  await metaRef.set(
    {
      locVersion,
      locAt: nextLocAt,
      locPath,
      locToken,
      totalActiveLocations,
    },
    { merge: true }
  );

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
    const barcodeRef = dbFloorRef.collection("barcodes").doc(barcodeId.trim().toUpperCase());
    const historyRef = dbFloorRef.collection("barcodesHistory").doc(barcodeId.trim().toUpperCase());

    const cleanBarcodeId = barcodeId.trim().toUpperCase();
    const qSingle = dbFloorRef.collection("barcodeMutationLogs").where("barcode", "==", cleanBarcodeId);
    const qBulk = dbFloorRef.collection("barcodeMutationLogs").where("barcodeIds", "array-contains", cleanBarcodeId);

    const [snapSingle, snapBulk] = await Promise.all([qSingle.get(), qBulk.get()]);

    await db.runTransaction(async (t) => {
      const snap = await t.get(barcodeRef);
      if (!snap.exists) {
        throw new HttpsError("not-found", "Barcode tidak ditemukan.");
      }

      const data = snap.data();
      const cat = data.category;
      const loc = data.location;
      const detailType = data.detailType || null;

      // Read stock document
      const stockRef = dbFloorRef.collection("stocks").doc(loc);
      const stockSnap = await t.get(stockRef);
      const stockData = stockSnap.exists ? stockSnap.data() : {};

      const existing = stockData[cat] || { quantity: 0, lastUpdated: null, history: [] };
      const currentQty = parseInt(existing.quantity, 10) || 0;
      const newQty = Math.max(0, currentQty - 1);

      const updatedCategory = {
        quantity: newQty,
        lastUpdated: new Date().toISOString(),
        history: Array.isArray(existing.history) ? [...existing.history] : []
      };

      updatedCategory.history.unshift({
        date: new Date().toISOString(),
        action: "Kurangi",
        quantity: 1,
        oldQuantity: currentQty,
        newQuantity: newQty,
        petugas: "Supervisor",
        keterangan: `Hapus Barcode Satuan: ${barcodeId}`
      });
      if (updatedCategory.history.length > 25) {
        updatedCategory.history = updatedCategory.history.slice(0, 25);
      }

      if (detailType) {
        const existingDetails = existing.details || {};
        const updatedDetails = { ...existingDetails };
        const currentTypeQty = parseInt(existingDetails[detailType], 10) || 0;
        updatedDetails[detailType] = Math.max(0, currentTypeQty - 1);
        updatedCategory.details = updatedDetails;
      }

      const updatedStockData = {
        ...stockData,
        [cat]: updatedCategory
      };

      // Perform writes
      t.set(stockRef, updatedStockData, { merge: true });
      t.delete(barcodeRef);
      t.delete(historyRef);

      // Clean up single mutation logs
      snapSingle.docs.forEach((doc) => {
        t.delete(doc.ref);
      });

      // Clean up bulk mutation logs
      snapBulk.docs.forEach((doc) => {
        const data = doc.data() || {};
        const barcodeIds = Array.isArray(data.barcodeIds) ? data.barcodeIds.filter(id => id !== cleanBarcodeId) : [];
        const barcodes = Array.isArray(data.barcodes) ? data.barcodes.filter(b => b.barcode !== cleanBarcodeId) : [];

        if (barcodeIds.length === 0) {
          t.delete(doc.ref);
        } else {
          const updateData = {
            barcodeIds,
            barcodes,
          };
          if (barcodeIds.length === 1) {
            updateData.barcode = barcodes[0].barcode;
            updateData.category = barcodes[0].category;
            updateData.detailType = barcodes[0].detailType || null;
            updateData.origin = barcodes[0].origin;
          } else {
            updateData.barcode = `GABUNGAN (${barcodeIds.length} BARANG)`;
          }
          t.update(doc.ref, updateData);
        }
      });

      // Write to dailyStockLogs
      const dateStr = formatYmd(toWitaParts(new Date()));
      const dailyLogRef = dbFloorRef.collection("dailyStockLogs").doc(dateStr);
      t.set(dailyLogRef, {
        date: dateStr,
        logs: admin.firestore.FieldValue.arrayUnion({
          timestamp: admin.firestore.Timestamp.now(),
          jenis: cat,
          lokasi: loc,
          action: "kurangi",
          before: currentQty,
          after: newQty,
          quantity: 1,
          userName: "Supervisor",
          keterangan: `Hapus Barcode Satuan: ${barcodeId}`
        })
      }, { merge: true });
    });

    return { success: true };
  }
);

export const revertSingleBarcode = onCall(
  { region: "asia-southeast2", memory: "256MiB", cors: true },
  async (request) => {
    const role = await resolveCallerRole(request);
    const { barcodeId, floorId = "L1", accessCode = "" } = request.data || {};
    if (!barcodeId) {
      throw new HttpsError("invalid-argument", "barcodeId wajib diisi.");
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
        throw new HttpsError("permission-denied", "Akses ditolak. Fitur ini memerlukan otorisasi Supervisor atau kode akses Tim Input yang valid.");
      }
    }

    const cleanBarcodeId = barcodeId.trim().toUpperCase();
    const dbFloorRef = db.collection("floors").doc(floorId);
    
    // Ambil info barcode saat ini terlebih dahulu
    const barcodeRef = dbFloorRef.collection("barcodes").doc(cleanBarcodeId);
    const snapBarcode = await barcodeRef.get();
    if (!snapBarcode.exists) {
      throw new HttpsError("not-found", "Barcode tidak ditemukan.");
    }
    const barcodeData = snapBarcode.data();
    const currentLoc = barcodeData.location;
    const cat = barcodeData.category;
    const detailType = barcodeData.detailType || null;

    // Ambil log mutasi terbaru yang meletakkan barcode di lokasi saat ini
    const qSingle = dbFloorRef.collection("barcodeMutationLogs").where("barcode", "==", cleanBarcodeId).where("destination", "==", currentLoc);
    const qBulk = dbFloorRef.collection("barcodeMutationLogs").where("barcodeIds", "array-contains", cleanBarcodeId).where("destination", "==", currentLoc);
    const [snapSingle, snapBulk] = await Promise.all([qSingle.get(), qBulk.get()]);

    const allLogs = [];
    snapSingle.docs.forEach(d => allLogs.push({ ref: d.ref, data: d.data() }));
    snapBulk.docs.forEach(d => {
      if (!allLogs.some(l => l.ref.id === d.id)) {
        allLogs.push({ ref: d.ref, data: d.data() });
      }
    });

    // Urutkan berdasarkan waktu mutasi terbaru
    allLogs.sort((a, b) => {
      const aTime = a.data.timestamp ? a.data.timestamp.toMillis() : 0;
      const bTime = b.data.timestamp ? b.data.timestamp.toMillis() : 0;
      return bTime - aTime;
    });

    let latestLog = allLogs[0] || null;
    let foundOrigin = null;
    if (latestLog) {
      const bcEntry = Array.isArray(latestLog.data.barcodes) ? latestLog.data.barcodes.find(b => b.barcode === cleanBarcodeId) : null;
      foundOrigin = bcEntry ? bcEntry.origin : (latestLog.data.origin || null);
    }

    const isRevert = isRevertOrigin(foundOrigin, currentLoc);
    const petugasName = role === "admin" ? "Admin" : "Supervisor";

    await db.runTransaction(async (t) => {
      // 1. Ambil semua data stok yang diperlukan di awal transaksi (Reads)
      const currentStockRef = dbFloorRef.collection("stocks").doc(currentLoc);
      const originStockRef = isRevert ? dbFloorRef.collection("stocks").doc(foundOrigin) : null;
      
      const reads = [t.get(currentStockRef)];
      if (originStockRef) {
        reads.push(t.get(originStockRef));
      }
      const snaps = await Promise.all(reads);
      const currentStockSnap = snaps[0];
      const originStockSnap = isRevert ? snaps[1] : null;

      const currentStockData = currentStockSnap.exists ? currentStockSnap.data() : {};
      const originStockData = (originStockSnap && originStockSnap.exists) ? originStockSnap.data() : {};

      // 2. Lakukan perhitungan perubahan stok
      // Selalu kurangi stok lokasi saat ini (-1)
      const currentCatData = currentStockData[cat] || { quantity: 0, history: [] };
      const currentQty = parseInt(currentCatData.quantity, 10) || 0;
      const newCurrentQty = Math.max(0, currentQty - 1);
      
      const updatedCurrentCat = {
        quantity: newCurrentQty,
        lastUpdated: new Date().toISOString(),
        history: Array.isArray(currentCatData.history) ? [...currentCatData.history] : []
      };
      
      updatedCurrentCat.history.unshift({
        date: new Date().toISOString(),
        action: "Kurangi",
        quantity: 1,
        oldQuantity: currentQty,
        newQuantity: newCurrentQty,
        petugas: petugasName,
        keterangan: isRevert 
          ? `Batal Pemindahan Barcode ${cleanBarcodeId} kembali ke ${foundOrigin}`
          : `Hapus Barcode Satuan (Batalkan): ${cleanBarcodeId}`
      });
      if (updatedCurrentCat.history.length > 25) updatedCurrentCat.history = updatedCurrentCat.history.slice(0, 25);
      
      if (detailType) {
        const details = currentCatData.details || {};
        const typeQty = parseInt(details[detailType], 10) || 0;
        updatedCurrentCat.details = { ...details, [detailType]: Math.max(0, typeQty - 1) };
      }

      let originQty = 0;
      let newOriginQty = 0;
      let updatedOriginCat = null;

      if (isRevert) {
        // Tambahkan stok lokasi asal (+1)
        const originCatData = originStockData[cat] || { quantity: 0, history: [] };
        originQty = parseInt(originCatData.quantity, 10) || 0;
        newOriginQty = originQty + 1;
        
        updatedOriginCat = {
          quantity: newOriginQty,
          lastUpdated: new Date().toISOString(),
          history: Array.isArray(originCatData.history) ? [...originCatData.history] : []
        };
        
        updatedOriginCat.history.unshift({
          date: new Date().toISOString(),
          action: "Tambah",
          quantity: 1,
          oldQuantity: originQty,
          newQuantity: newOriginQty,
          petugas: petugasName,
          keterangan: `Batal Pemindahan Barcode ${cleanBarcodeId} kembali dari ${currentLoc}`
        });
        if (updatedOriginCat.history.length > 25) updatedOriginCat.history = updatedOriginCat.history.slice(0, 25);
        
        if (detailType) {
          const details = originCatData.details || {};
          const typeQty = parseInt(details[detailType], 10) || 0;
          updatedOriginCat.details = { ...details, [detailType]: typeQty + 1 };
        }
      }

      // 3. Eksekusi semua penulisan database (Writes)
      // Update stok saat ini
      t.set(currentStockRef, { ...currentStockData, [cat]: updatedCurrentCat }, { merge: true });

      if (isRevert) {
        // Update stok lokasi asal
        t.set(originStockRef, { ...originStockData, [cat]: updatedOriginCat }, { merge: true });

        // Kembalikan lokasi barcode ke origin
        t.set(barcodeRef, {
          location: foundOrigin,
          in_display: foundOrigin === "barang-display",
          in_mutasi: ["mutasi", "laku"].includes(foundOrigin),
          lastUpdated: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      } else {
        // Hapus dokumen barcode dari active list & history (jika ada)
        t.delete(barcodeRef);
        t.delete(dbFloorRef.collection("barcodesHistory").doc(cleanBarcodeId));
      }

      // Bersihkan dokumen log mutasi lama
      if (latestLog) {
        const logData = latestLog.data;
        const barcodeIds = Array.isArray(logData.barcodeIds) ? logData.barcodeIds.filter(id => id !== cleanBarcodeId) : [];
        const barcodes = Array.isArray(logData.barcodes) ? logData.barcodes.filter(b => b.barcode !== cleanBarcodeId) : [];

        if (barcodeIds.length === 0) {
          t.delete(latestLog.ref);
        } else {
          const updateData = { barcodeIds, barcodes };
          if (barcodeIds.length === 1) {
            updateData.barcode = barcodes[0].barcode;
            updateData.category = barcodes[0].category;
            updateData.detailType = barcodes[0].detailType || null;
            updateData.origin = barcodes[0].origin;
          } else {
            updateData.barcode = `GABUNGAN (${barcodeIds.length} BARANG)`;
          }
          t.update(latestLog.ref, updateData);
        }
      }

      // Catat logs harian (dailyStockLogs)
      const dateStr = formatYmd(toWitaParts(new Date()));
      const dailyLogRef = dbFloorRef.collection("dailyStockLogs").doc(dateStr);
      const dailyLogs = [
        {
          timestamp: admin.firestore.Timestamp.now(),
          jenis: cat,
          lokasi: currentLoc,
          action: "kurangi",
          before: currentQty,
          after: newCurrentQty,
          quantity: 1,
          userName: petugasName,
          keterangan: isRevert 
            ? `Batal Pemindahan Barcode: ${cleanBarcodeId}`
            : `Hapus Barcode Satuan (Batalkan): ${cleanBarcodeId}`
        }
      ];

      if (isRevert) {
        dailyLogs.push({
          timestamp: admin.firestore.Timestamp.now(),
          jenis: cat,
          lokasi: foundOrigin,
          action: "tambah",
          before: originQty,
          after: newOriginQty,
          quantity: 1,
          userName: petugasName,
          keterangan: `Batal Pemindahan Barcode: ${cleanBarcodeId}`
        });
      }

      t.set(dailyLogRef, {
        date: dateStr,
        logs: admin.firestore.FieldValue.arrayUnion(...dailyLogs)
      }, { merge: true });
    });

    return { success: true };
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
        }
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
