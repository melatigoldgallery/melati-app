import { HttpsError } from "firebase-functions/v2/https";
import { admin } from "../config.js";
import { toWitaParts, formatYmd } from "./date-helpers.js";

export const PREFIX_TO_CATEGORY = {
  C: "CINCIN",
  K: "KALUNG",
  L: "LIONTIN",
  A: "ANTING",
  G: "GELANG",
  S: "GIWANG",
  Z: "HALA & SDW",
  V: "HALA & SDW",
  B: "BERLIAN",
};

export function getCanonicalLocationVariants(locKey) {
  const clean = String(locKey || "").trim().toLowerCase();
  if (clean === "barang-display" || clean === "display") return ["barang-display", "display"];
  if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return ["posting", "belum-posting", "belum_posting"];
  if (clean === "sudah-posting" || clean === "sudah_posting") return ["sudah-posting", "sudah_posting"];
  if (clean === "barang-rusak" || clean === "rusak") return ["barang-rusak", "rusak"];
  return [locKey];
}

export function getCanonicalLocationKey(locKey) {
  const clean = String(locKey || "").trim().toLowerCase();
  if (clean === "barang-display" || clean === "display") return "barang-display";
  if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return "posting";
  if (clean === "sudah-posting" || clean === "sudah_posting") return "sudah-posting";
  if (clean === "barang-rusak" || clean === "rusak") return "barang-rusak";
  return locKey;
}

export function parseBarcodeCategoryAndType(code, fallbackCategory = "", floorId = "") {
  const cleanCode = String(code || "").trim().toUpperCase();
  const isL2 = String(floorId || "").trim().toUpperCase() === "L2";
  const prefix2 = cleanCode.slice(0, 2);
  const prefix = cleanCode.charAt(0);
  
  let mainCat = "CINCIN";
  if (prefix2 === "HL") {
    mainCat = isL2 ? "HALA" : "HALA & SDW";
  } else if (prefix2 === "KL") {
    mainCat = "KENDARI & EMAS BALI";
  } else if (prefix2 === "BL") {
    mainCat = "BERLIAN";
  } else {
    mainCat = PREFIX_TO_CATEGORY[prefix] || "CINCIN";
    if (isL2 && mainCat === "HALA & SDW") {
      mainCat = "HALA";
    }
  }
  
  let subType = null;
  
  // Generic dynamic subtype parser based on code structure (e.g. TE-CA-01 -> CA)
  if (cleanCode.includes("-")) {
    const parts = cleanCode.split("-");
    if (parts.length >= 3) {
      subType = parts[parts.length - 2];
    }
  }

  // Fallback to legacy checks if subtype is not resolved dynamically
  if (!subType) {
    if (mainCat === "KALUNG" || mainCat === "LIONTIN") {
      const lower = cleanCode.toLowerCase();
      if (lower.includes("hijau")) subType = "HIJAU";
      else if (lower.includes("biru")) subType = "BIRU";
      else if (lower.includes("pink")) subType = "PINK";
      else if (lower.includes("kuning")) subType = "KUNING";
      else subType = "PUTIH";
    } else if (mainCat === "HALA" || mainCat === "HALA & SDW" || mainCat === "KENDARI & EMAS BALI" || mainCat === "BERLIAN") {
      const lower = cleanCode.toLowerCase();
      if (lower.includes("-ka-") || lower.includes("ka")) subType = "KA";
      else if (lower.includes("-la-") || lower.includes("la")) subType = "LA";
      else if (lower.includes("-an-") || lower.includes("an")) subType = "AN";
      else if (lower.includes("-ca-") || lower.includes("ca")) subType = "CA";
      else if (lower.includes("-sa-") || lower.includes("sa")) subType = "SA";
      else if (lower.includes("-ga-") || lower.includes("ga")) subType = "GA";
      else subType = "KA";
    }
  }
  
  return { mainCat, subType };
}

export function normalizeDetailType(val) {
  const clean = String(val || "").trim().toUpperCase();
  return clean || null;
}

export function applyDetailsDeltas(existingDetails = {}, detailDeltas = {}, untypedDec = 0) {
  const updatedDetails = { ...(existingDetails || {}) };
  for (const [rawType, rawDiff] of Object.entries(detailDeltas || {})) {
    const diff = parseInt(rawDiff, 10) || 0;
    if (diff === 0) continue;
    const type = normalizeDetailType(rawType);
    if (!type) continue;
    if (diff < 0) {
      let remaining = Math.abs(diff);
      const cur = parseInt(updatedDetails[type], 10) || 0;
      if (cur > 0) {
        const take = Math.min(cur, remaining);
        updatedDetails[type] = cur - take;
        remaining -= take;
      }
      if (remaining > 0 && (parseInt(updatedDetails.LAINNYA, 10) || 0) > 0) {
        updatedDetails.LAINNYA = Math.max(0, (parseInt(updatedDetails.LAINNYA, 10) || 0) - remaining);
      } else if (cur === 0 && updatedDetails[type] === undefined) {
        updatedDetails[type] = 0;
      }
    } else {
      updatedDetails[type] = Math.max(0, (parseInt(updatedDetails[type], 10) || 0) + diff);
    }
  }
  const safeUntypedDec = Math.max(0, parseInt(untypedDec, 10) || 0);
  if (safeUntypedDec > 0 && (parseInt(updatedDetails.LAINNYA, 10) || 0) > 0) {
    updatedDetails.LAINNYA = Math.max(0, (parseInt(updatedDetails.LAINNYA, 10) || 0) - safeUntypedDec);
  }
  return updatedDetails;
}

export function isRevertOrigin(origin, destination) {
  return Boolean(origin && origin !== destination && origin !== "sistem_baru");
}

export async function executeMutationLogic(t, dbFloorRef, barcodes, destination, petugas, notes, origin = "any", defaultDetailType = "", defaultCategory = "", allowCategoryOverride = false, bypassLockCheck = false, logCollection = "", allowNewBarcode = false, allowInPlaceMetadataSync = false) {
  destination = getCanonicalLocationKey(destination);
  if (origin && origin !== "any") origin = getCanonicalLocationKey(origin);

  const barcodeIds = barcodes.map(b => (typeof b === 'string' ? b : b.barcode).trim().toUpperCase());
  const barcodeRefs = barcodeIds.map(id => dbFloorRef.collection("barcodes").doc(id));
  
  // Step 1: Read all barcode documents inside the transaction
  const barcodeSnaps = await Promise.all(barcodeRefs.map(ref => t.get(ref)));

  if (!allowNewBarcode && logCollection !== "desktopSyncLogs") {
    const missingIds = barcodeIds.filter((_, idx) => !barcodeSnaps[idx].exists);
    if (missingIds.length > 0) {
      throw new HttpsError(
        "failed-precondition",
        `Barcode ${missingIds.join(", ")} tidak terdaftar di sistem. Mode Pindah Barang hanya mengizinkan barang yang sudah terdaftar di stok.`
      );
    }
  }

  const barcodeDetails = [];
  const sameLocationIds = [];
  const targetLocations = new Set([destination]);

  // 1. Validation and origin resolution phase
  barcodeSnaps.forEach((snap, idx) => {
    const id = barcodeIds[idx];
    let category, detailType, resolvedOrigin, exists;
    const originalItem = barcodes[idx];
    const inputDetailType = typeof originalItem === 'object' ? originalItem.detailType : null;
    const inputCategory = typeof originalItem === 'object' ? originalItem.category : null;
    
    let oldCategory = null;
    let oldDetailType = null;
    
    const parsed = parseBarcodeCategoryAndType(id, "", dbFloorRef?.id || "");
    
    if (snap.exists) {
      exists = true;
      const data = snap.data();
      oldCategory = data.category;
      oldDetailType = normalizeDetailType(data.detailType);
      resolvedOrigin = data.location ? getCanonicalLocationKey(data.location) : destination;
      
      category = allowCategoryOverride ? (inputCategory || defaultCategory || data.category) : (data.category || defaultCategory || parsed.mainCat);
      // Do not fabricate parsed.subType on existing records lacking detailType.
      detailType = normalizeDetailType(
        allowCategoryOverride
          ? (inputDetailType || defaultDetailType || data.detailType)
          : (data.detailType || defaultDetailType || null)
      );
      
      if (data.in_mutasi && !bypassLockCheck) {
        throw new HttpsError("failed-precondition", `Barcode ${id} terkunci (sudah laku/mutasi).`);
      }

      const metadataChanged =
        allowInPlaceMetadataSync &&
        (String(oldCategory || "").toUpperCase() !== String(category || "").toUpperCase() ||
          (oldDetailType || null) !== (detailType || null));
      if (logCollection !== "desktopSyncLogs" && resolvedOrigin === destination && !metadataChanged) {
        sameLocationIds.push(id);
      }
    } else {
      exists = false;
      category = inputCategory || defaultCategory || parsed.mainCat;
      detailType = normalizeDetailType(inputDetailType || defaultDetailType || parsed.subType);
      resolvedOrigin = destination; // Base registration
      oldCategory = category;
      oldDetailType = detailType;
    }
    
    targetLocations.add(resolvedOrigin);
    barcodeDetails.push({ 
      id, 
      category, 
      detailType, 
      resolvedOrigin, 
      exists,
      oldCategory,
      oldDetailType
    });
  });

  if (sameLocationIds.length > 0) {
    throw new HttpsError(
      "failed-precondition",
      `Barcode ${sameLocationIds.join(", ")} sudah berada di lokasi tujuan (${destination}).`
    );
  }

  // Step 2: Read all required stocks documents inside the transaction
  const stockLocationList = Array.from(targetLocations);
  const stockRefs = stockLocationList.map(loc => dbFloorRef.collection("stocks").doc(loc));
  const stockSnaps = await Promise.all(stockRefs.map(ref => t.get(ref)));

  const stockDataMap = {};
  stockLocationList.forEach((loc, idx) => {
    stockDataMap[loc] = stockSnaps[idx].exists ? stockSnaps[idx].data() : {};
  });

  // Step 2b: Check clipCodes only when moving items out of posting using bounded array-contains-any queries
  const clipDocsToUpdate = [];
  const isPostingDest = ["posting", "belum-posting", "belum_posting"].includes(destination);
  const hasPostingOrigin = barcodeDetails.some((info) =>
    ["posting", "belum-posting", "belum_posting"].includes(getCanonicalLocationKey(info.resolvedOrigin))
  );
  if (!isPostingDest && hasPostingOrigin) {
    const barcodeIdSet = new Set(barcodeIds);
    const clipCodesRef = dbFloorRef.collection("clipCodes");
    const seenClipIds = new Set();
    for (let i = 0; i < barcodeIds.length; i += 30) {
      const chunk = barcodeIds.slice(i, i + 30);
      const clipCodesSnap = await t.get(clipCodesRef.where("barcodes", "array-contains-any", chunk));
      clipCodesSnap.forEach((clipSnap) => {
        if (seenClipIds.has(clipSnap.id)) return;
        seenClipIds.add(clipSnap.id);
        const clipData = clipSnap.data() || {};
        const clipBarcodes = Array.isArray(clipData.barcodes) ? clipData.barcodes : [];
        const cleanBarcodes = clipBarcodes.filter((bc) => !barcodeIdSet.has(bc));
        if (cleanBarcodes.length !== clipBarcodes.length) {
          clipDocsToUpdate.push({
            ref: clipSnap.ref,
            barcodes: cleanBarcodes,
          });
        }
      });
    }
  }

  // Step 3: Accumulate stock changes
  const changes = {};
  const addChange = (loc, cat, rawType, diff) => {
    if (!changes[loc]) changes[loc] = {};
    if (!changes[loc][cat]) changes[loc][cat] = { quantity: 0, details: {}, untypedDec: 0 };
    changes[loc][cat].quantity += diff;
    const type = normalizeDetailType(rawType);
    if (type) {
      if (!changes[loc][cat].details[type]) changes[loc][cat].details[type] = 0;
      changes[loc][cat].details[type] += diff;
    } else if (diff < 0) {
      changes[loc][cat].untypedDec += Math.abs(diff);
    }
  };

  barcodeDetails.forEach((info) => {
    if (info.resolvedOrigin !== destination || info.oldCategory !== info.category || (info.oldDetailType || null) !== (info.detailType || null)) {
      addChange(info.resolvedOrigin, info.oldCategory, info.oldDetailType, -1);
      addChange(destination, info.category, info.detailType, 1);
    } else if (!info.exists) {
      addChange(destination, info.category, info.detailType, 1);
    }
  });

  // Step 4: Perform all database writes
  // Update barcode documents
  barcodeDetails.forEach((info) => {
    const ref = dbFloorRef.collection("barcodes").doc(info.id);
    const updateData = {
      barcode: info.id,
      category: info.category,
      detailType: info.detailType || null,
      location: destination,
      in_display: destination === "barang-display",
      in_mutasi: ["mutasi", "laku"].includes(destination),
      lastUpdated: admin.firestore.FieldValue.serverTimestamp()
    };
    if (!info.exists) {
      updateData.createdAt = admin.firestore.FieldValue.serverTimestamp();
    }
    t.set(ref, updateData, { merge: true });

    if (!info.exists) {
      // Ensure we delete it from history only when restoring/creating an inactive barcode
      const historyRef = dbFloorRef.collection("barcodesHistory").doc(info.id);
      t.delete(historyRef);
    }
  });

  // Update clip codes (auto-cleanup moved barcodes)
  clipDocsToUpdate.forEach((item) => {
    t.update(item.ref, {
      barcodes: item.barcodes,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  });

  // Write single history log document for the transaction
  const isSync = (String(petugas || "") + " " + String(notes || "")).toLowerCase().includes("sync") 
    || (String(petugas || "") + " " + String(notes || "")).toLowerCase().includes("desktop");
  const targetCollection = logCollection || (isSync ? "desktopSyncLogs" : "barcodeMutationLogs");
  const logRef = dbFloorRef.collection(targetCollection).doc();
  const logData = {
    id: logRef.id,
    barcodeIds: barcodeDetails.map(info => info.id),
    barcodes: barcodeDetails.map(info => ({
      barcode: info.id,
      category: info.category,
      detailType: info.detailType || null,
      origin: info.exists ? info.resolvedOrigin : "sistem_baru",
    })),
    destination,
    pemindah: petugas,
    status: "approved",
    notes: notes || "",
    timestamp: admin.firestore.FieldValue.serverTimestamp()
  };

  // For compatibility with single barcode logs
  if (barcodeDetails.length === 1) {
    logData.barcode = barcodeDetails[0].id;
    logData.category = barcodeDetails[0].category;
    logData.detailType = barcodeDetails[0].detailType || null;
    logData.origin = barcodeDetails[0].exists ? barcodeDetails[0].resolvedOrigin : "sistem_baru";
  } else {
    logData.barcode = `GABUNGAN (${barcodeDetails.length} BARANG)`;
    logData.category = barcodeDetails[0].category; // Transactions are always per-category

    const uniqueTypes = [...new Set(barcodeDetails.map(info => info.detailType).filter(Boolean))];
    logData.detailType = uniqueTypes.length === 1 ? uniqueTypes[0] : null;

    const uniqueOrigins = [...new Set(barcodeDetails.map(info => info.exists ? info.resolvedOrigin : "sistem_baru"))];
    logData.origin = uniqueOrigins.length === 1 ? uniqueOrigins[0] : "MIXED";
  }

  t.set(logRef, logData);

  // Apply aggregated stock changes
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
        const relevantBarcodes = barcodeDetails
          .filter(info => 
            (info.category === cat || info.oldCategory === cat) && 
            (info.resolvedOrigin === loc || destination === loc)
          );

        const truncatedBarcodes = relevantBarcodes.slice(0, 10).map(info => ({
          barcode: info.id,
          detailType: info.detailType || info.oldDetailType || ""
        }));

        const historyOrigin = diffQty < 0 ? loc : (relevantBarcodes[0]?.exists ? relevantBarcodes[0].resolvedOrigin : "sistem_baru");
        const historyDest = destination;

        updatedCategory.history.unshift({
          date: new Date().toISOString(),
          action: diffQty > 0 ? "Tambah" : "Kurangi",
          quantity: Math.abs(diffQty),
          oldQuantity: currentQty,
          newQuantity: newQty,
          petugas,
          keterangan: notes || "Mutasi Barcode",
          barcodes: truncatedBarcodes,
          totalBarcodesCount: relevantBarcodes.length,
          origin: historyOrigin,
          destination: historyDest
        });
        if (updatedCategory.history.length > 25) {
          updatedCategory.history = updatedCategory.history.slice(0, 25);
        }
      }
      
      const updatedDetails = applyDetailsDeltas(
        existing.details || {},
        locChanges[cat].details,
        locChanges[cat].untypedDec
      );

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
          userName: petugas,
          keterangan: notes || "Mutasi Barcode"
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
}

export function markRecentDeletedInTx(t, dbFloorRef, barcodeIds, deletedAtMs = Date.now()) {
  const unique = [...new Set((barcodeIds || []).map((b) => String(b || "").trim().toUpperCase()).filter(Boolean))];
  if (unique.length === 0) return;
  const recentDeleted = {};
  for (const bc of unique) {
    recentDeleted[bc] = deletedAtMs;
  }
  const metaRef = dbFloorRef.collection("meta").doc("catalogIndex");
  t.set(metaRef, { recentDeleted }, { merge: true });
}

const DELETE_BATCH_TX_SIZE = 40;

async function fetchMutationLogsForBarcodes(dbFloorRef, barcodeIds) {
  const singleLogs = new Map();
  const bulkLogs = new Map();
  const logsRef = dbFloorRef.collection("barcodeMutationLogs");

  for (let i = 0; i < barcodeIds.length; i += 30) {
    const chunk = barcodeIds.slice(i, i + 30);
    const [snapSingle, snapBulk] = await Promise.all([
      logsRef.where("barcode", "in", chunk).get(),
      logsRef.where("barcodeIds", "array-contains-any", chunk).get(),
    ]);
    snapSingle.forEach((docSnap) => singleLogs.set(docSnap.id, docSnap));
    snapBulk.forEach((docSnap) => bulkLogs.set(docSnap.id, docSnap));
  }

  return { singleLogs, bulkLogs };
}

/**
 * Deletes barcodes atomically in bounded transaction chunks, decrementing
 * stocks/{loc}, marking catalogIndex.recentDeleted, cleaning mutation logs,
 * and recording dailyStockLogs without concurrent single-doc contention.
 */
export async function deleteBarcodesInBatches(runTransaction, dbFloorRef, rawBarcodeIds, options = {}) {
  const { requireAllExist = false, petugas = "Supervisor", deletedAtMs } = options;
  const uniqueIds = [...new Set((rawBarcodeIds || []).map((b) => String(b || "").trim().toUpperCase()).filter(Boolean))];
  if (uniqueIds.length === 0) {
    return { deletedIds: [], missingIds: [] };
  }

  const deletedIds = [];
  const missingIds = [];

  for (let i = 0; i < uniqueIds.length; i += DELETE_BATCH_TX_SIZE) {
    const chunkIds = uniqueIds.slice(i, i + DELETE_BATCH_TX_SIZE);
    const { singleLogs, bulkLogs } = await fetchMutationLogsForBarcodes(dbFloorRef, chunkIds);

    await runTransaction(async (t) => {
      const barcodeRefs = chunkIds.map((id) => dbFloorRef.collection("barcodes").doc(id));
      const snaps = await Promise.all(barcodeRefs.map((ref) => t.get(ref)));

      const existingItems = [];
      const chunkMissing = [];
      snaps.forEach((snap, idx) => {
        const id = chunkIds[idx];
        if (!snap.exists) {
          chunkMissing.push(id);
          return;
        }
        const data = snap.data() || {};
        existingItems.push({
          id,
          ref: barcodeRefs[idx],
          historyRef: dbFloorRef.collection("barcodesHistory").doc(id),
          cat: data.category,
          loc: data.location ? getCanonicalLocationKey(data.location) : "",
          detailType: normalizeDetailType(data.detailType),
        });
      });

      if (requireAllExist && chunkMissing.length > 0) {
        throw new HttpsError("not-found", "Barcode tidak ditemukan.");
      }

      missingIds.push(...chunkMissing);
      if (existingItems.length === 0) return;

      const stockLocs = [...new Set(existingItems.map((item) => item.loc).filter(Boolean))];
      const stockSnaps = await Promise.all(
        stockLocs.map((loc) => t.get(dbFloorRef.collection("stocks").doc(loc)))
      );
      const stockDataMap = {};
      stockLocs.forEach((loc, idx) => {
        stockDataMap[loc] = stockSnaps[idx].exists ? stockSnaps[idx].data() : {};
      });

      const changesByLoc = {};
      for (const item of existingItems) {
        if (!item.loc || !item.cat) continue;
        if (!changesByLoc[item.loc]) changesByLoc[item.loc] = {};
        if (!changesByLoc[item.loc][item.cat]) {
          changesByLoc[item.loc][item.cat] = { count: 0, detailCounts: {}, untypedDec: 0, ids: [] };
        }
        const entry = changesByLoc[item.loc][item.cat];
        entry.count += 1;
        entry.ids.push(item.id);
        if (item.detailType) {
          entry.detailCounts[item.detailType] = (entry.detailCounts[item.detailType] || 0) - 1;
        } else {
          entry.untypedDec += 1;
        }
      }

      const nowIso = new Date().toISOString();
      const dateStr = formatYmd(toWitaParts(new Date()));
      const dailyLogs = [];

      for (const loc of Object.keys(changesByLoc)) {
        const stockData = stockDataMap[loc] || {};
        const stockPatch = {};

        for (const cat of Object.keys(changesByLoc[loc])) {
          const group = changesByLoc[loc][cat];
          const existing = stockData[cat] || { quantity: 0, lastUpdated: null, history: [] };
          const currentQty = parseInt(existing.quantity, 10) || 0;
          const newQty = Math.max(0, currentQty - group.count);
          const keterangan = group.ids.length === 1
            ? `Hapus Barcode Satuan: ${group.ids[0]}`
            : `Hapus Batch Barcode (${group.ids.length} barang): ${group.ids.slice(0, 5).join(", ")}${group.ids.length > 5 ? "..." : ""}`;

          const nextHistory = Array.isArray(existing.history) ? [...existing.history] : [];
          nextHistory.unshift({
            date: nowIso,
            action: "Kurangi",
            quantity: group.count,
            oldQuantity: currentQty,
            newQuantity: newQty,
            petugas,
            keterangan,
          });

          const updatedCat = {
            quantity: newQty,
            lastUpdated: nowIso,
            history: nextHistory.slice(0, 25),
          };

          if (existing.details || Object.keys(group.detailCounts).length > 0) {
            updatedCat.details = applyDetailsDeltas(existing.details || {}, group.detailCounts, group.untypedDec);
          }

          stockPatch[cat] = updatedCat;
          dailyLogs.push({
            timestamp: admin.firestore.Timestamp.now(),
            jenis: cat,
            lokasi: loc,
            action: "kurangi",
            before: currentQty,
            after: newQty,
            quantity: group.count,
            userName: petugas,
            keterangan,
          });
        }

        if (Object.keys(stockPatch).length > 0) {
          t.set(dbFloorRef.collection("stocks").doc(loc), stockPatch, { merge: true });
        }
      }

      const chunkDeletedIds = existingItems.map((item) => item.id);
      const deletedSet = new Set(chunkDeletedIds);
      for (const item of existingItems) {
        t.delete(item.ref);
        t.delete(item.historyRef);
      }
      markRecentDeletedInTx(t, dbFloorRef, chunkDeletedIds, deletedAtMs);

      const handledLogIds = new Set();
      bulkLogs.forEach((docSnap) => {
        handledLogIds.add(docSnap.id);
        const logData = docSnap.data() || {};
        const remainingIds = Array.isArray(logData.barcodeIds)
          ? logData.barcodeIds.filter((id) => !deletedSet.has(id))
          : [];
        const remainingBarcodes = Array.isArray(logData.barcodes)
          ? logData.barcodes.filter((b) => !deletedSet.has(b?.barcode))
          : [];

        if (remainingIds.length === 0) {
          t.delete(docSnap.ref);
        } else if (remainingIds.length < (logData.barcodeIds?.length || 0)) {
          const updateData = { barcodeIds: remainingIds, barcodes: remainingBarcodes };
          if (remainingIds.length === 1 && remainingBarcodes[0]) {
            updateData.barcode = remainingBarcodes[0].barcode;
            updateData.category = remainingBarcodes[0].category;
            updateData.detailType = remainingBarcodes[0].detailType || null;
            updateData.origin = remainingBarcodes[0].origin;
          } else {
            updateData.barcode = `GABUNGAN (${remainingIds.length} BARANG)`;
          }
          t.update(docSnap.ref, updateData);
        }
      });

      singleLogs.forEach((docSnap) => {
        if (handledLogIds.has(docSnap.id)) return;
        const logData = docSnap.data() || {};
        if (deletedSet.has(logData.barcode)) {
          t.delete(docSnap.ref);
        }
      });

      if (dailyLogs.length > 0) {
        t.set(
          dbFloorRef.collection("dailyStockLogs").doc(dateStr),
          {
            date: dateStr,
            logs: admin.firestore.FieldValue.arrayUnion(...dailyLogs),
          },
          { merge: true }
        );
      }

      deletedIds.push(...chunkDeletedIds);
    });
  }

  return { deletedIds, missingIds };
}
