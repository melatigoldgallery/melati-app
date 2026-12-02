import crypto from "node:crypto";
import { onRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { db, admin } from "../config.js";
import { executeMutationLogic } from "../helpers/barcode-helpers.js";

export function verifySyncApiKey(req, res, contextLabel = "sync") {
  const expectedKey = String(process.env.SYNC_API_KEY || "").trim();
  if (!expectedKey) {
    logger.error(`Server misconfigured for ${contextLabel}: SYNC_API_KEY is not set`);
    res.status(500).send("Server Misconfigured: SYNC_API_KEY missing");
    return false;
  }

  const providedKey = String(req?.headers?.["x-api-key"] || "").trim();
  const expectedBuf = Buffer.from(expectedKey, "utf8");
  const providedBuf = Buffer.from(providedKey, "utf8");
  if (providedBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(providedBuf, expectedBuf)) {
    logger.warn(`Unauthorized ${contextLabel} request - invalid API key`);
    res.status(403).send("Forbidden: Invalid API Key");
    return false;
  }

  return true;
}

export const parseDateSafe = (dateStr) => {
  if (!dateStr) return new Date();
  if (typeof dateStr === "number" || !isNaN(dateStr)) {
    const num = Number(dateStr);
    if (!isNaN(num)) return new Date(num);
  }
  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) return d;
  
  const clean = String(dateStr).replace(' ', 'T');
  const d2 = new Date(clean);
  if (!isNaN(d2.getTime())) return d2;
  
  return new Date();
};

export const syncDesktopSales = onRequest(
  { region: "asia-southeast2", memory: "512MiB" },
  async (req, res) => {
    // 1. Validasi API Key
    if (!verifySyncApiKey(req, res, "syncDesktopSales")) return;

    // 2. Parse payload
    const { store_id, sales_data = [] } = req.body || {};
    if (!store_id || !Array.isArray(sales_data) || sales_data.length === 0) {
      res.status(400).send("Bad Request: store_id and non-empty sales_data array are required");
      return;
    }

    // Map store_id to floorId
    const floorId = store_id === "MELATI-ATAS" ? "L2" : "L1";
    logger.info(`Processing ${sales_data.length} sales barcodes for store ${store_id} / floor ${floorId}`);

    try {
      const uniqueBarcodes = [...new Set(sales_data.map(item => item.barcode.trim().toUpperCase()))].filter(Boolean);
      if (uniqueBarcodes.length === 0) {
        res.status(200).json({ success: true, message: "No valid barcodes" });
        return;
      }

      // Batch query status barcodes saat ini di Firestore
      const dbFloorRef = db.collection("floors").doc(floorId);
      const barcodeRefs = uniqueBarcodes.map(bc => dbFloorRef.collection("barcodes").doc(bc));
      const snaps = await db.getAll(...barcodeRefs);

      const barcodeStateMap = {};
      snaps.forEach((snap, idx) => {
        barcodeStateMap[uniqueBarcodes[idx]] = snap.exists ? snap.data() : null;
      });

      // Periksa barcodesHistory jika ada barcode yang tidak ditemukan di active barcodes
      const missingBarcodes = uniqueBarcodes.filter(bc => !barcodeStateMap[bc]);
      if (missingBarcodes.length > 0) {
        const histRefs = missingBarcodes.map(bc => dbFloorRef.collection("barcodesHistory").doc(bc));
        const histSnaps = await db.getAll(...histRefs);
        histSnaps.forEach((histSnap, idx) => {
          if (histSnap.exists) {
            barcodeStateMap[missingBarcodes[idx]] = histSnap.data();
          }
        });
      }

      // Kelompokkan data untuk proses
      const matchBarcodes = [];
      const discrepancyBarcodes = [];
      const ignoredBarcodes = [];

      sales_data.forEach(item => {
        const bc = item.barcode.trim().toUpperCase();
        const state = barcodeStateMap[bc];

        if (!state) {
          ignoredBarcodes.push({ barcode: bc, reason: "unregistered" });
        } else if (state.location === "laku") {
          ignoredBarcodes.push({ barcode: bc, reason: "already sold" });
        } else if (state.location === "barang-display") {
          matchBarcodes.push(item);
        } else {
          discrepancyBarcodes.push({
            item,
            currentLocation: state.location || "unknown"
          });
        }
      });

      logger.info(`Sales Sync breakdown: match=${matchBarcodes.length}, discrepancy=${discrepancyBarcodes.length}, ignored=${ignoredBarcodes.length}`);

      // 3. Jalankan Transaksi Mutasi untuk SEMUA barcode yang terjual (Display maupun lokasi lain seperti Posting, Brankas)
      const itemsByOrigin = {};
      matchBarcodes.forEach(item => {
        const origin = "barang-display";
        if (!itemsByOrigin[origin]) itemsByOrigin[origin] = [];
        itemsByOrigin[origin].push(item);
      });

      discrepancyBarcodes.forEach(({ item, currentLocation }) => {
        const origin = currentLocation || "barang-display";
        if (!itemsByOrigin[origin]) itemsByOrigin[origin] = [];
        itemsByOrigin[origin].push(item);
      });

      for (const [origin, items] of Object.entries(itemsByOrigin)) {
        if (items.length === 0) continue;
        const mutateItems = items.map(item => ({
          barcode: item.barcode,
          detailType: barcodeStateMap[item.barcode]?.detailType || "",
          category: barcodeStateMap[item.barcode]?.category || ""
        }));

        await db.runTransaction(async (t) => {
          const notesText = `Auto-Sync Penjualan Kasir Desktop (Asal: ${origin}). No Faktur: ${items.map(i => i.invoice_no).join(", ")}`;
          await executeMutationLogic(
            t, 
            dbFloorRef, 
            mutateItems, 
            "laku", 
            "Sync Agent Sales", 
            notesText, 
            origin,
            "",
            "",
            false,
            false,
            "desktopSyncLogs"
          );
        });
      }

      // 4. Catat discrepancy untuk audit log, dengan status langsung auto-resolved
      if (discrepancyBarcodes.length > 0) {
        const batch = db.batch();
        discrepancyBarcodes.forEach(({ item, currentLocation }) => {
          const bc = String(item.barcode || "").trim().toUpperCase();
          const state = barcodeStateMap[bc];
          const discId = `DISC_${bc}_${item.desktop_item_id}`;
          const discRef = dbFloorRef.collection("barcodeDiscrepancies").doc(discId);
          batch.set(discRef, {
            id: discId,
            barcode: bc,
            category: state?.category || "",
            invoice_no: item.invoice_no,
            tanggalPenjualan: admin.firestore.Timestamp.fromDate(parseDateSafe(item.tanggal_penjualan)),
            namaSales: item.nama_sales,
            webLocation: currentLocation,
            detectedAt: admin.firestore.FieldValue.serverTimestamp(),
            resolved: true,
            resolvedAt: admin.firestore.FieldValue.serverTimestamp(),
            resolvedBy: "Auto-Sync Desktop",
            resolutionNote: `Terjual di Desktop saat tercatat di lokasi ${currentLocation}. Barcode otomatis update ke Laku.`
          }, { merge: true });
        });
        await batch.commit();
      }

      // 5. Update Daily Sync Stats (grouped by transaction date)
      const dataByDate = {};
      sales_data.forEach(item => {
        let datePart = "";
        if (item.tanggal_penjualan) {
          datePart = String(item.tanggal_penjualan).split("T")[0];
        }
        if (!datePart) {
          datePart = new Date().toISOString().split("T")[0];
        }

        if (!dataByDate[datePart]) {
          dataByDate[datePart] = {
            salesCount: 0,
            salesMatched: 0,
            salesDiscrepancy: 0,
            salesIgnored: 0,
            items: []
          };
        }

        const bc = item.barcode.trim().toUpperCase();
        
        let status = "ignored";
        let webLocation = undefined;
        let reason = undefined;

        if (matchBarcodes.some(m => m.barcode === bc)) {
          status = "matched";
          dataByDate[datePart].salesMatched++;
        } else if (discrepancyBarcodes.some(d => d.item.barcode === bc)) {
          status = "discrepancy";
          const discInfo = discrepancyBarcodes.find(d => d.item.barcode === bc);
          webLocation = discInfo ? discInfo.currentLocation : "unknown";
          dataByDate[datePart].salesDiscrepancy++;
        } else {
          status = "ignored";
          const ignInfo = ignoredBarcodes.find(i => i.barcode === bc);
          reason = ignInfo ? ignInfo.reason : "unknown";
          dataByDate[datePart].salesIgnored++;
        }

        dataByDate[datePart].salesCount++;
        dataByDate[datePart].items.push({
          id: item.desktop_item_id || "",
          invoice_no: item.invoice_no || "",
          barcode: bc,
          timestamp: item.tanggal_penjualan || "",
          salesName: item.nama_sales || "Unknown Sales",
          status,
          ...(webLocation ? { webLocation } : {}),
          ...(reason ? { reason } : {})
        });
      });

      // Write daily stats to Firestore (syncDailyStats)
      for (const [dateId, stats] of Object.entries(dataByDate)) {
        const statsRef = dbFloorRef.collection("syncDailyStats").doc(dateId);
        await statsRef.set({
          date: dateId,
          salesCount: admin.firestore.FieldValue.increment(stats.salesCount),
          salesMatched: admin.firestore.FieldValue.increment(stats.salesMatched),
          salesDiscrepancy: admin.firestore.FieldValue.increment(stats.salesDiscrepancy),
          salesIgnored: admin.firestore.FieldValue.increment(stats.salesIgnored),
          items: admin.firestore.FieldValue.arrayUnion(...stats.items),
          lastSyncedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }

      res.status(200).json({
        success: true,
        stats: {
          total: sales_data.length,
          matched: matchBarcodes.length,
          discrepancy: discrepancyBarcodes.length,
          ignored: ignoredBarcodes.length
        }
      });
    } catch (error) {
      logger.error("Error in syncDesktopSales:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  }
);

export const syncDesktopVoid = onRequest(
  { region: "asia-southeast2", memory: "512MiB" },
  async (req, res) => {
    // 1. Validasi API Key
    if (!verifySyncApiKey(req, res, "syncDesktopVoid")) return;

    // 2. Parse payload
    const { store_id, void_data = [] } = req.body || {};
    if (!store_id || !Array.isArray(void_data) || void_data.length === 0) {
      res.status(400).send("Bad Request: store_id and non-empty void_data array are required");
      return;
    }

    // Map store_id to floorId
    const floorId = store_id === "MELATI-ATAS" ? "L2" : "L1";
    logger.info(`Processing ${void_data.length} void barcodes for store ${store_id} / floor ${floorId}`);

    try {
      const dbFloorRef = db.collection("floors").doc(floorId);

      const processedResults = [];

      for (const voidItem of void_data) {
        const bc = voidItem.barcode.trim().toUpperCase();

        const statusResult = await db.runTransaction(async (t) => {
          // 1. READ: Cari log mutasi terakhir barcode ini sebelum ia dijual (destination === 'laku')
          const syncLogsQuery = dbFloorRef.collection("desktopSyncLogs")
            .where("barcodeIds", "array-contains", bc);
          const mutationLogsQuery = dbFloorRef.collection("barcodeMutationLogs")
            .where("barcodeIds", "array-contains", bc);
          const [syncLogsSnap, mutationLogsSnap] = await Promise.all([
            t.get(syncLogsQuery),
            t.get(mutationLogsQuery)
          ]);
          
          // 2. READ: Baca status barcode terkini di Firestore
          const barcodeRef = dbFloorRef.collection("barcodes").doc(bc);
          const barcodeSnap = await t.get(barcodeRef);

          // 3. READ: Cari laporan discrepancy yang berasosiasi dengan barcode ini
          const discrepanciesQuery = dbFloorRef.collection("barcodeDiscrepancies")
            .where("barcode", "==", bc)
            .where("resolved", "==", false)
            .limit(10);
          const discrepanciesSnap = await t.get(discrepanciesQuery);

          // Evaluasi data barcode
          if (!barcodeSnap.exists) {
            logger.warn(`Void failed: Barcode ${bc} does not exist in active barcodes`);
            return { status: "ignored", reason: "unregistered" };
          }

          const barcodeData = barcodeSnap.data();
          if (barcodeData.location !== "laku") {
            logger.warn(`Void bypass: Barcode ${bc} is currently at location ${barcodeData.location}, not 'laku'`);
            return { status: "ignored", reason: `already ${barcodeData.location}` };
          }

          let previousOrigin = "barang-display"; // default fallback
          const combinedDocs = [...syncLogsSnap.docs, ...mutationLogsSnap.docs];
          if (combinedDocs.length > 0) {
            const sortedLogs = combinedDocs
              .map(docSnap => ({ id: docSnap.id, ...docSnap.data() }))
              .filter(log => log.destination === "laku" && log.timestamp)
              .sort((a, b) => b.timestamp.toMillis() - a.timestamp.toMillis());

            if (sortedLogs.length > 0) {
              const lastLog = sortedLogs[0];
              const itemInLog = (lastLog.barcodes || []).find(b => b.barcode === bc);
              if (itemInLog && itemInLog.origin) {
                previousOrigin = itemInLog.origin;
              }
            }
          }

          // 4. WRITE: Kembalikan lokasi barcode ke asal secara transaksional
          const mutateItems = [{
            barcode: bc,
            detailType: barcodeData.detailType || "",
            category: barcodeData.category || ""
          }];

          const notesText = `Pembatalan Transaksi Kasir Desktop (Void). No Faktur: ${voidItem.invoice_no}. Dihapus Oleh: ${voidItem.dihapus_oleh}`;
          
          await executeMutationLogic(
            t,
            dbFloorRef,
            mutateItems,
            previousOrigin,
            "Sync Agent Void",
            notesText,
            "laku",
            "",
            "",
            false,
            true,
            "desktopSyncLogs"
          );

          // 5. WRITE: Selesaikan laporan discrepancy yang berasosiasi dengan barcode ini
          discrepanciesSnap.forEach(docSnap => {
            t.update(docSnap.ref, {
              resolved: true,
              resolvedAt: admin.firestore.FieldValue.serverTimestamp(),
              resolvedBy: "System (Void Sync)",
              resolutionNote: `Pembatalan Transaksi Kasir Desktop (Void Faktur: ${voidItem.invoice_no})`
            });
          });

          return { status: "voided" };
        });

        const finalStatus = statusResult || { status: "ignored", reason: "failed transaction" };
        processedResults.push({
          id: voidItem.void_item_id || "",
          invoice_no: voidItem.invoice_no || "",
          barcode: bc,
          timestamp: voidItem.tanggal_void || "",
          dihapus_oleh: voidItem.dihapus_oleh || "Unknown Admin",
          status: finalStatus.status,
          ...(finalStatus.reason ? { reason: finalStatus.reason } : {})
        });
      }

      // Group void data by date & update syncDailyStats
      const dataByDate = {};
      processedResults.forEach(item => {
        let datePart = "";
        if (item.timestamp) {
          datePart = String(item.timestamp).split("T")[0];
        }
        if (!datePart) {
          datePart = new Date().toISOString().split("T")[0];
        }

        if (!dataByDate[datePart]) {
          dataByDate[datePart] = {
            voidCount: 0,
            items: []
          };
        }

        dataByDate[datePart].voidCount++;
        dataByDate[datePart].items.push(item);
      });

      // Write void stats to Firestore (syncDailyStats)
      for (const [dateId, stats] of Object.entries(dataByDate)) {
        const statsRef = dbFloorRef.collection("syncDailyStats").doc(dateId);
        await statsRef.set({
          date: dateId,
          voidCount: admin.firestore.FieldValue.increment(stats.voidCount),
          items: admin.firestore.FieldValue.arrayUnion(...stats.items),
          lastSyncedAt: admin.firestore.FieldValue.serverTimestamp()
        }, { merge: true });
      }

      res.status(200).json({
        success: true,
        stats: {
          total: void_data.length,
          voided: processedResults.filter(r => r.status === "voided").length,
          ignored: processedResults.filter(r => r.status === "ignored").length
        },
        results: processedResults
      });
    } catch (error) {
      logger.error("Error in syncDesktopVoid:", error);
      res.status(500).json({ success: false, error: error.message });
    }
  }
);
