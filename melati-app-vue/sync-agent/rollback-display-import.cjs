// rollback-display-import.cjs - Pembatalan aman hasil import-display-barcodes.cjs berdasarkan laporan CSV audit
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");
const {
  DEFAULT_COLOR_KEYS,
  DEFAULT_HALA_KEYS,
  INACTIVE_LOCATIONS,
  loadLocalEnv,
  initFirebaseAdmin,
  getLocationVariants,
  getWitaDateParts,
  resolveDetailMode,
  getCanonicalLocationKey,
} = require("./import-display-barcodes.cjs");

const READ_CHUNK_SIZE = 500;
const DELETE_CHUNK_SIZE = 400; // di bawah batas 500 operasi per WriteBatch Firestore

function parseRollbackArgs(argv = process.argv.slice(2)) {
  const opts = {
    floor: "",
    csv: "",
    logDate: "",
    createdAfter: "",
    createdBefore: "",
    apply: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || "").trim();
    if (!arg) continue;
    if (!arg.startsWith("-")) {
      if (!opts.floor && /^(L[12]|TEST_[A-Z0-9_]+)$/i.test(arg)) {
        opts.floor = arg.toUpperCase();
      } else if (!opts.csv) {
        opts.csv = arg;
      }
      continue;
    }

    const eqIdx = arg.indexOf("=");
    const flag = eqIdx > -1 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx > -1 ? arg.slice(eqIdx + 1) : null;
    const readVal = () => (inlineVal !== null ? inlineVal : argv[++i] || "");

    if (flag === "--floor") opts.floor = String(readVal()).trim().toUpperCase();
    else if (flag === "--csv") opts.csv = String(readVal()).trim();
    else if (flag === "--log-date") opts.logDate = String(readVal()).trim();
    else if (flag === "--created-after") opts.createdAfter = String(readVal()).trim();
    else if (flag === "--created-before") opts.createdBefore = String(readVal()).trim();
    else if (flag === "--apply") opts.apply = true;
    else if (flag === "--dry-run") opts.apply = false;
    else if (flag === "--help" || flag === "-h") opts.help = true;
  }

  return opts;
}

function parseCsvLine(line) {
  const fields = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      fields.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  fields.push(current);
  return fields;
}

function extractDateFromCsvFilename(csvPath) {
  const base = path.basename(String(csvPath || ""));
  const match = base.match(/import-display-[A-Z0-9_]+-(\d{4})(\d{2})(\d{2})-/i);
  if (!match) return "";
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function parseAuditCsv(rawCsv) {
  const clean = String(rawCsv || "").replace(/^\uFEFF/, "").trim();
  if (!clean) return [];

  const lines = clean.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length <= 1) return [];

  const headers = parseCsvLine(lines[0]).map((h) => h.trim());
  const idx = {
    barcode: headers.indexOf("barcode"),
    action: headers.indexOf("action"),
    currentLocation: headers.indexOf("current_location"),
    source: headers.indexOf("source"),
    targetCategory: headers.indexOf("target_category"),
    targetDetailType: headers.indexOf("target_detail_type"),
  };
  if (idx.barcode === -1 || idx.action === -1 || idx.targetCategory === -1) {
    throw new Error("Header CSV audit tidak valid (wajib memiliki barcode, action, target_category).");
  }

  const rows = [];
  const seen = new Set();
  for (const line of lines.slice(1)) {
    const cols = parseCsvLine(line);
    const barcode = String(cols[idx.barcode] || "").trim().toUpperCase();
    if (!barcode || seen.has(barcode)) continue;
    seen.add(barcode);
    rows.push({
      barcode,
      action: String(cols[idx.action] || "").trim(),
      currentLocation: idx.currentLocation > -1 ? String(cols[idx.currentLocation] || "").trim() : "",
      source: idx.source > -1 ? String(cols[idx.source] || "").trim() : "",
      targetCategory: String(cols[idx.targetCategory] || "").trim().toUpperCase(),
      targetDetailType: idx.targetDetailType > -1 ? String(cols[idx.targetDetailType] || "").trim().toUpperCase() : "",
    });
  }
  return rows;
}

function toMillisSafe(val) {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function classifyRollbackTarget({
  row,
  activeData,
  createdAfterMs = 0,
  createdBeforeMs = 0,
}) {
  if (row.action.startsWith("skip_")) {
    return { decision: "skip_was_skipped", currentLocation: row.currentLocation || "-" };
  }
  if (row.action !== "create_display") {
    return { decision: "skip_unsupported_action", currentLocation: row.currentLocation || "-" };
  }
  if (!activeData) {
    return { decision: "skip_not_found", currentLocation: "missing" };
  }

  const currentLoc = getCanonicalLocationKey(activeData.location);
  if (currentLoc !== "barang-display") {
    return { decision: "skip_location_changed", currentLocation: currentLoc || "unknown" };
  }

  const currentCat = String(activeData.category || "").trim().toUpperCase();
  if (row.targetCategory && currentCat !== row.targetCategory) {
    return { decision: "skip_category_mismatch", currentLocation: currentCat || "unknown" };
  }

  if (createdAfterMs > 0 || createdBeforeMs > 0) {
    const createdMs = toMillisSafe(activeData.createdAt);
    if (!createdMs || (createdAfterMs > 0 && createdMs < createdAfterMs) || (createdBeforeMs > 0 && createdMs > createdBeforeMs)) {
      return { decision: "skip_outside_time_window", currentLocation: currentLoc };
    }
  }

  return { decision: "delete_created", currentLocation: currentLoc };
}

function isMatchingImportHistoryEntry(entry, expectedQty) {
  if (!entry || typeof entry !== "object") return false;
  if (entry.action !== "Tambah") return false;
  if (entry.origin !== "sistem_baru" || entry.destination !== "barang-display") return false;
  return entry.keterangan === `Import Massal TXT Display (${expectedQty} Barcode)`;
}

function isMatchingDailyImportLog(entry, deletedCatCounts) {
  if (!entry || typeof entry !== "object") return false;
  if (entry.lokasi !== "barang-display" || entry.action !== "tambah") return false;
  const cat = String(entry.jenis || "").trim().toUpperCase();
  const expectedQty = deletedCatCounts.get(cat);
  if (!expectedQty) return false;
  return entry.keterangan === `Import Massal TXT Display (${expectedQty} Barcode)`;
}

function filterRollbackStockHistory(historyList, expectedQty) {
  const list = Array.isArray(historyList) ? [...historyList] : [];
  const filtered = list.filter((entry) => !isMatchingImportHistoryEntry(entry, expectedQty));
  return {
    removedCount: list.length - filtered.length,
    history: filtered,
  };
}

function csvEscape(val) {
  const str = String(val ?? "");
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function writeRollbackReport(floor, rows) {
  const outDir = path.join(__dirname, "_dry_run_out");
  fs.mkdirSync(outDir, { recursive: true });
  const { stamp } = getWitaDateParts();
  const outPath = path.join(outDir, `rollback-display-${floor}-${stamp}.csv`);
  const header = "barcode,csv_action,rollback_decision,current_location,target_category\n";
  const body = rows
    .map((r) => [r.barcode, r.csvAction, r.decision, r.currentLocation, r.targetCategory].map(csvEscape).join(","))
    .join("\n");
  fs.writeFileSync(outPath, header + body, "utf8");
  return outPath;
}

async function rebuildLocBaseSnapshot({ admin, db, bucket, floorId }) {
  const dbFloorRef = db.collection("floors").doc(floorId);
  const metaRef = dbFloorRef.collection("meta").doc("catalogIndex");
  const metaSnap = await metaRef.get();
  const metaData = metaSnap.exists ? metaSnap.data() || {} : {};
  if (!metaData.locVersion || !metaData.locPath) {
    return { updated: false, reason: "no_loc_base" };
  }

  // Catat timestamp sebelum query penuh agar mutasi paralel selama proses tetap tertangkap delta klien
  const nextLocAt = admin.firestore.Timestamp.now();
  const nextLocAtMs = typeof nextLocAt.toMillis === "function" ? nextLocAt.toMillis() : Date.now();

  const fullSnap = await dbFloorRef.collection("barcodes").select("location", "category", "detailType", "lastUpdated").get();
  const items = {};
  fullSnap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    const loc = String(d.location || "").trim();
    if (!loc || INACTIVE_LOCATIONS.has(loc.toLowerCase())) return;
    const luMs = toMillisSafe(d.lastUpdated);
    const updatedSec = luMs > 0 ? Math.floor(luMs / 1000) : 0;
    items[docSnap.id.trim().toUpperCase()] = [loc, String(d.category || "").trim().toUpperCase(), d.detailType || null, updatedSec];
  });

  const { stamp: locVersion } = getWitaDateParts(new Date(nextLocAtMs));
  const locToken = crypto.randomBytes(4).toString("hex");
  const gzBuffer = zlib.gzipSync(
    Buffer.from(JSON.stringify({ version: locVersion, generatedAt: nextLocAtMs, items }), "utf8")
  );

  await bucket.file(metaData.locPath).save(gzBuffer, {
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
      locPath: metaData.locPath,
      locToken,
      totalActiveLocations,
    },
    { merge: true }
  );

  return { updated: true, locVersion, totalActiveLocations };
}

function printUsage() {
  console.log(`Penggunaan:
  node sync-agent/rollback-display-import.cjs --floor=L2 --csv=sync-agent/_dry_run_out/import-display-L2-20261202-002446.csv [--apply]

Opsi:
  --floor=L1|L2           Target lantai Firestore yang akan dibatalkan (wajib)
  --csv=PATH              Path CSV laporan audit dari import-display-barcodes.cjs (wajib)
  --log-date=YYYY-MM-DD   Tanggal dokumen dailyStockLogs (opsional, otomatis dari nama file CSV)
  --created-after=ISO     Batas bawah timestamp createdAt (opsional)
  --created-before=ISO    Batas atas timestamp createdAt (opsional)
  --apply                 Eksekusi pembatalan ke Firestore & Storage (default DRY-RUN)`);
}

async function run() {
  loadLocalEnv();
  const opts = parseRollbackArgs();
  if (opts.help || !opts.floor || !opts.csv) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }
  if (!/^(L[12]|TEST_[A-Z0-9_]+)$/.test(opts.floor)) {
    throw new Error(`Floor tidak valid: "${opts.floor}". Gunakan L1 atau L2.`);
  }

  const csvPath = path.resolve(opts.csv);
  if (!fs.existsSync(csvPath)) {
    throw new Error(`File CSV audit tidak ditemukan: ${csvPath}`);
  }

  const csvRows = parseAuditCsv(fs.readFileSync(csvPath, "utf8"));
  if (csvRows.length === 0) {
    console.log("[INFO] CSV audit tidak berisi baris data.");
    return;
  }

  const createdAfterMs = opts.createdAfter ? Date.parse(opts.createdAfter) || 0 : 0;
  const createdBeforeMs = opts.createdBefore ? Date.parse(opts.createdBefore) || 0 : 0;
  const logDate = opts.logDate || extractDateFromCsvFilename(csvPath) || getWitaDateParts().ymd;

  const { admin, db, bucket } = initFirebaseAdmin();
  const dbFloorRef = db.collection("floors").doc(opts.floor);

  const settingsSnap = await dbFloorRef.collection("settings").doc("inventoryManajemen").get();
  const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};
  const settingsCards = Array.isArray(settingsData.cards) ? settingsData.cards : [];

  const csvWriteCountsByCat = new Map();
  for (const row of csvRows) {
    if (["create_display", "restore_to_display", "restore_from_history", "move_to_display"].includes(row.action)) {
      csvWriteCountsByCat.set(row.targetCategory, (csvWriteCountsByCat.get(row.targetCategory) || 0) + 1);
    }
  }

  const candidateBarcodes = csvRows.filter((r) => r.action === "create_display").map((r) => r.barcode);
  const activeMap = new Map();
  for (let i = 0; i < candidateBarcodes.length; i += READ_CHUNK_SIZE) {
    const chunk = candidateBarcodes.slice(i, i + READ_CHUNK_SIZE);
    const refs = chunk.map((bc) => dbFloorRef.collection("barcodes").doc(bc));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap, idx) => {
      if (snap.exists) {
        activeMap.set(chunk[idx], snap.data() || {});
      }
    });
  }

  const counts = {
    delete_created: 0,
    skip_was_skipped: 0,
    skip_unsupported_action: 0,
    skip_not_found: 0,
    skip_location_changed: 0,
    skip_category_mismatch: 0,
    skip_outside_time_window: 0,
  };
  const toDelete = [];
  const reportRows = [];

  for (const row of csvRows) {
    const activeData = activeMap.get(row.barcode) || null;
    const res = classifyRollbackTarget({ row, activeData, createdAfterMs, createdBeforeMs });
    counts[res.decision]++;
    reportRows.push({
      barcode: row.barcode,
      csvAction: row.action,
      decision: res.decision,
      currentLocation: res.currentLocation,
      targetCategory: row.targetCategory,
    });
    if (res.decision === "delete_created") {
      toDelete.push(row);
    }
  }

  const reportPath = writeRollbackReport(opts.floor, reportRows);
  console.log(`\n=== RINGKASAN ROLLBACK ${opts.apply ? "EKSEKUSI" : "DRY-RUN (SIMULASI)"}: ${opts.floor} ===`);
  console.log(`CSV sumber             : ${csvPath}`);
  console.log(`Target tanggal log     : ${logDate}`);
  console.log(`Total baris CSV        : ${csvRows.length}`);
  console.log(`Siap dihapus (created) : ${counts.delete_created}`);
  console.log(`Skip sudah terhapus    : ${counts.skip_not_found}`);
  console.log(`Skip lokasi berubah    : ${counts.skip_location_changed}`);
  console.log(`Skip kategori beda     : ${counts.skip_category_mismatch}`);
  console.log(`Skip di luar rentang   : ${counts.skip_outside_time_window}`);
  console.log(`Skip aksi non-create   : ${counts.skip_unsupported_action}`);
  console.log(`Skip awal dari CSV     : ${counts.skip_was_skipped}`);
  console.log(`Laporan CSV rollback   : ${reportPath}`);

  if (!opts.apply) {
    console.log(`\n[DRY-RUN] Tidak ada perubahan ditulis. Tambahkan --apply untuk menghapus ${toDelete.length} barcode.\n`);
    return;
  }

  if (toDelete.length === 0) {
    console.log("\n[SELESAI] Tidak ada barcode untuk dibatalkan.\n");
    return;
  }

  const deletedByCat = new Map();
  for (let i = 0; i < toDelete.length; i += DELETE_CHUNK_SIZE) {
    const chunk = toDelete.slice(i, i + DELETE_CHUNK_SIZE);
    const batch = db.batch();
    for (const item of chunk) {
      batch.delete(dbFloorRef.collection("barcodes").doc(item.barcode));
      deletedByCat.set(item.targetCategory, (deletedByCat.get(item.targetCategory) || 0) + 1);
    }
    await batch.commit();
    console.log(`[DELETE] ${Math.min(i + chunk.length, toDelete.length)}/${toDelete.length} barcode dihapus dari ${opts.floor}/barcodes...`);
  }

  // Recalculate stocks/barang-display and remove erroneous import history entry
  const stockRef = dbFloorRef.collection("stocks").doc("barang-display");
  const stockSnap = await stockRef.get();
  const stockData = stockSnap.exists ? stockSnap.data() || {} : {};
  const updatedStockPayload = {};
  const nowIso = new Date().toISOString();

  for (const cat of deletedByCat.keys()) {
    const locSnap = await dbFloorRef
      .collection("barcodes")
      .where("category", "==", cat)
      .where("location", "in", getLocationVariants("barang-display"))
      .select("detailType")
      .get();

    const totalCount = locSnap.size;
    const existingCat = stockData[cat] || { quantity: 0, history: [] };
    const expectedImportQty = csvWriteCountsByCat.get(cat) || deletedByCat.get(cat);
    const { history } = filterRollbackStockHistory(existingCat.history, expectedImportQty);
    const detailMode = resolveDetailMode(cat, opts.floor, settingsCards);

    const updatedCat = {
      ...existingCat,
      quantity: totalCount,
      lastUpdated: nowIso,
      history: history.slice(0, 25),
    };

    if (detailMode === "color" || detailMode === "hala") {
      const baseKeys = detailMode === "color"
        ? (settingsData.colorTypes || []).map((c) => c.key)
        : (settingsData.halaTypes || []).map((h) => h.key);
      const effectiveKeys = baseKeys.length > 0 ? baseKeys : (detailMode === "color" ? DEFAULT_COLOR_KEYS : DEFAULT_HALA_KEYS);
      const nextDetails = {};
      effectiveKeys.forEach((k) => { nextDetails[k] = 0; });
      locSnap.forEach((d) => {
        const dt = String(d.data()?.detailType || "").trim().toUpperCase();
        if (dt && Object.prototype.hasOwnProperty.call(nextDetails, dt)) {
          nextDetails[dt]++;
        }
      });
      updatedCat.details = nextDetails;
    }

    updatedStockPayload[cat] = updatedCat;
    console.log(`[STOCK] ${opts.floor}/stocks/barang-display.${cat} diset ke ${totalCount} pcs.`);
  }

  await stockRef.set(updatedStockPayload, { merge: true });

  // Clean matching entries from dailyStockLogs/{logDate}
  const dailyLogRef = dbFloorRef.collection("dailyStockLogs").doc(logDate);
  const dailyLogSnap = await dailyLogRef.get();
  if (dailyLogSnap.exists) {
    const dailyData = dailyLogSnap.data() || {};
    const existingLogs = Array.isArray(dailyData.logs) ? dailyData.logs : [];
    const filteredLogs = existingLogs.filter((entry) => !isMatchingDailyImportLog(entry, csvWriteCountsByCat));
    if (filteredLogs.length !== existingLogs.length) {
      await dailyLogRef.set({ date: logDate, logs: filteredLogs }, { merge: true });
      console.log(`[DAILY LOG] Menghapus ${existingLogs.length - filteredLogs.length} entri log impor salah di dailyStockLogs/${logDate}.`);
    }
  }

  // Rebuild loc-base.json.gz cleanly from active docs so deleted barcodes disappear from Storage snapshot
  try {
    const locRes = await rebuildLocBaseSnapshot({ admin, db, bucket, floorId: opts.floor });
    if (locRes.updated) {
      console.log(`[CATALOG LOC-BASE] loc-base.json.gz dibangun ulang ke v${locRes.locVersion} (${locRes.totalActiveLocations} aktif).`);
    }
  } catch (err) {
    console.warn(`[CATALOG LOC-BASE WARN] Gagal rebuild loc-base.json.gz (non-fatal): ${err.message}`);
  }

  console.log("\n[SUKSES] Rollback selesai. Data lantai target sudah dibersihkan.\n");
}

if (require.main === module) {
  run().catch((err) => {
    console.error("[FATAL]", err.message);
    process.exit(1);
  });
}

module.exports = {
  parseRollbackArgs,
  parseAuditCsv,
  extractDateFromCsvFilename,
  classifyRollbackTarget,
  filterRollbackStockHistory,
  isMatchingDailyImportLog,
};
