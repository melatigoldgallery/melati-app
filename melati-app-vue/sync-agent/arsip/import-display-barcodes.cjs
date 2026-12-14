// import-display-barcodes.cjs - Impor/rekonsiliasi barcode Display dari file .txt secara idempotent
const fs = require("fs");
const path = require("path");
const { refreshLocBaseSnapshot } = require("../sync-catalog-details.cjs");

const DEFAULT_PREFIX_TO_CATEGORY = {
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

const DEFAULT_CATEGORY_ALIASES = {
  CINCIN: "CINCIN",
  KALUNG: "KALUNG",
  LIONTIN: "LIONTIN",
  ANTING: "ANTING",
  GELANG: "GELANG",
  GIWANG: "GIWANG",
  HALA: "HALA & SDW",
  "HALA & SDW": "HALA & SDW",
  "HALA&SDW": "HALA & SDW",
  KENDARI: "KENDARI & EMAS BALI",
  "KENDARI & EMAS BALI": "KENDARI & EMAS BALI",
  BERLIAN: "BERLIAN",
};

const DEFAULT_DETAIL_MODES = {
  KALUNG: "color",
  LIONTIN: "color",
  "HALA & SDW": "hala",
  "KENDARI & EMAS BALI": "hala",
};

const DEFAULT_PREFIX_MAP = {
  KALUNG: ["KM", "KB", "KP", "K"],
  LIONTIN: ["LP", "LM", "L"],
  ANTING: ["AP", "AM", "A"],
  CINCIN: ["CP", "CM", "CB", "C"],
  GELANG: ["GM", "GB", "GP", "G"],
  GIWANG: ["SP", "SM", "S"],
  "HALA & SDW": ["HL", "Z", "V"],
  "KENDARI & EMAS BALI": ["KL"],
  BERLIAN: ["BL", "B"],
};

const DEFAULT_COLOR_KEYS = ["HIJAU", "BIRU", "PUTIH", "PINK", "KUNING"];
const DEFAULT_HALA_KEYS = ["KA", "LA", "AN", "CA", "SA", "GA"];
const INACTIVE_LOCATIONS = new Set(["laku", "mutasi"]);
const READ_CHUNK_SIZE = 500;
const WRITE_ITEM_CHUNK_SIZE = 200; // max 400 ops/batch (barcodes.set + barcodesHistory.delete)
const DEFAULT_BUCKET = "sistem-antrian-76aa8.firebasestorage.app";
const LOC_BASE_REFRESH_MIN_WRITES = 50;

function loadLocalEnv() {
  for (const candidate of [path.join(__dirname, ".env"), path.join(__dirname, "..", ".env")]) {
    if (!fs.existsSync(candidate)) continue;
    const lines = fs.readFileSync(candidate, "utf8").split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eqIdx = trimmed.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = trimmed.slice(0, eqIdx).trim();
      const val = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, "");
      if (key && process.env[key] === undefined) {
        process.env[key] = val;
      }
    }
  }
}

function parseCliArgs(argv = process.argv.slice(2)) {
  const opts = {
    floor: "",
    file: "",
    category: "",
    detailType: "",
    staff: "Admin Import",
    apply: false,
    restoreInactive: false,
    moveFrom: [],
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || "").trim();
    if (!arg) continue;
    if (!arg.startsWith("-")) {
      if (!opts.floor && /^(L[12]|TEST_[A-Z0-9_]+)$/i.test(arg)) {
        opts.floor = arg.toUpperCase();
      } else if (!opts.file) {
        opts.file = arg;
      }
      continue;
    }

    const eqIdx = arg.indexOf("=");
    const flag = eqIdx > -1 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx > -1 ? arg.slice(eqIdx + 1) : null;
    const readVal = () => (inlineVal !== null ? inlineVal : argv[++i] || "");

    if (flag === "--floor") opts.floor = String(readVal()).trim().toUpperCase();
    else if (flag === "--file") opts.file = String(readVal()).trim();
    else if (flag === "--category") opts.category = String(readVal()).trim().toUpperCase();
    else if (flag === "--detail-type") opts.detailType = String(readVal()).trim().toUpperCase();
    else if (flag === "--staff") opts.staff = String(readVal()).trim() || "Admin Import";
    else if (flag === "--apply") opts.apply = true;
    else if (flag === "--dry-run") opts.apply = false;
    else if (flag === "--restore-inactive") opts.restoreInactive = true;
    else if (flag === "--move-from") {
      const vals = String(readVal())
        .split(",")
        .map((v) => getCanonicalLocationKey(v))
        .filter(Boolean);
      opts.moveFrom.push(...vals);
    } else if (flag === "--help" || flag === "-h") opts.help = true;
  }

  opts.moveFrom = [...new Set(opts.moveFrom)];
  return opts;
}

function getCanonicalLocationKey(locKey) {
  const clean = String(locKey || "").trim().toLowerCase();
  if (clean === "barang-display" || clean === "display") return "barang-display";
  if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return "posting";
  if (clean === "sudah-posting" || clean === "sudah_posting") return "sudah-posting";
  if (clean === "barang-rusak" || clean === "rusak") return "barang-rusak";
  if (clean === "dp") return "DP";
  return clean || "";
}

function getLocationVariants(locKey) {
  const clean = getCanonicalLocationKey(locKey);
  if (clean === "barang-display") return ["barang-display", "display"];
  if (clean === "posting") return ["posting", "belum-posting", "belum_posting"];
  if (clean === "sudah-posting") return ["sudah-posting", "sudah_posting"];
  if (clean === "barang-rusak") return ["barang-rusak", "rusak"];
  return [clean];
}

function parseBarcodesFromText(rawText) {
  const clean = String(rawText || "").replace(/^\uFEFF/, "");
  const tokens = clean
    .split(/\r?\n/)
    .filter((line) => !line.trim().startsWith("#"))
    .join(" ")
    .split(/[\s,;]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);

  const unique = [];
  const seen = new Set();
  for (const bc of tokens) {
    if (seen.has(bc)) continue;
    seen.add(bc);
    unique.push(bc);
  }

  return {
    totalTokens: tokens.length,
    duplicateCount: tokens.length - unique.length,
    barcodes: unique,
  };
}

function normalizeCategoryInput(rawCategory, settingsCards = []) {
  const clean = String(rawCategory || "").trim().toUpperCase();
  if (!clean) return "";
  if (DEFAULT_CATEGORY_ALIASES[clean]) return DEFAULT_CATEGORY_ALIASES[clean];
  for (const card of settingsCards || []) {
    const id = String(card?.id || "").trim().toUpperCase();
    const label = String(card?.label || "").trim().toUpperCase();
    if (clean === id || clean === label) return id;
  }
  return clean;
}

function detectCategoryFromPrefix(code, settingsCards = []) {
  const cleanCode = String(code || "").trim().toUpperCase();
  const prefixByDash = cleanCode.includes("-") ? cleanCode.split("-")[0].trim() : "";
  const lettersOnly = cleanCode.replace(/[^A-Z]/g, "");
  const candidates = [prefixByDash, lettersOnly.slice(0, 3), lettersOnly.slice(0, 2), lettersOnly.slice(0, 1)].filter(Boolean);

  for (const card of settingsCards || []) {
    if (card?.type === "computer" || card?.enabled === false) continue;
    const cardId = String(card?.id || "").trim().toUpperCase();
    const prefixes = Array.isArray(card?.prefixes) ? card.prefixes.map((p) => String(p).trim().toUpperCase()) : [];
    for (const cand of candidates) {
      if (prefixes.includes(cand)) return cardId;
    }
  }

  if (cleanCode.startsWith("HL")) return "HALA & SDW";
  if (cleanCode.startsWith("KL")) return "KENDARI & EMAS BALI";
  if (cleanCode.startsWith("BL")) return "BERLIAN";
  for (const [cat, prefixes] of Object.entries(DEFAULT_PREFIX_MAP)) {
    if (candidates.some((cand) => prefixes.includes(cand))) return cat;
  }
  return DEFAULT_PREFIX_TO_CATEGORY[cleanCode.charAt(0)] || "CINCIN";
}

function resolveDetailMode(category, floorId, settingsCards = []) {
  const card = (settingsCards || []).find((c) => String(c?.id || "").trim().toUpperCase() === category);
  if (card) {
    const mode = String(card.detailMode || "").trim().toLowerCase();
    if (mode === "color" || mode === "hala" || mode === "default") return mode;
    if (card.type === "color" || card.type === "hala") return card.type;
    return "default";
  }
  if (String(floorId).toUpperCase() === "L1") {
    return DEFAULT_DETAIL_MODES[category] || "default";
  }
  return "default";
}

function inferDetailType(code, detailMode, explicitDetailType = "") {
  const explicit = String(explicitDetailType || "").trim().toUpperCase();
  if (explicit) return explicit;
  if (detailMode !== "color" && detailMode !== "hala") return null;

  const cleanCode = String(code || "").trim().toUpperCase();
  if (cleanCode.includes("-")) {
    const parts = cleanCode.split("-");
    if (parts.length >= 3) {
      const mid = parts[parts.length - 2];
      if (detailMode === "color" && DEFAULT_COLOR_KEYS.includes(mid)) return mid;
      if (detailMode === "hala" && DEFAULT_HALA_KEYS.includes(mid)) return mid;
    }
  }

  if (detailMode === "color") {
    for (const key of DEFAULT_COLOR_KEYS) {
      if (cleanCode.includes(key)) return key;
    }
    return "PUTIH";
  }

  for (const key of DEFAULT_HALA_KEYS) {
    if (cleanCode.includes(`-${key}-`) || cleanCode.includes(key)) return key;
  }
  return "KA";
}

/**
 * Build a set of barcodes sold in recent daily sync docs whose latest status is not voided.
 */
function extractRecentlySoldSet(statsDocs = []) {
  const latestStatus = new Map();
  for (const docData of statsDocs) {
    const items = Array.isArray(docData?.items) ? docData.items : [];
    for (const item of items) {
      const bc = String(item?.barcode || "").trim().toUpperCase();
      if (!bc) continue;
      latestStatus.set(bc, String(item?.status || "").trim().toLowerCase());
    }
  }
  const soldSet = new Set();
  for (const [bc, status] of latestStatus.entries()) {
    if (status !== "voided") {
      soldSet.add(bc);
    }
  }
  return soldSet;
}

function classifyBarcodeAction({
  barcode,
  activeData,
  historyData,
  restoreInactive = false,
  moveFrom = [],
  recentlySoldSet = new Set(),
}) {
  const normalizedBarcode = String(barcode || "").trim().toUpperCase();
  const isRecentlySold = Boolean(normalizedBarcode && recentlySoldSet && recentlySoldSet.has(normalizedBarcode));
  const moveFromSet = new Set((moveFrom || []).map((l) => getCanonicalLocationKey(l)));
  const allowAllOther = moveFromSet.has("all") || moveFromSet.has("*");

  if (activeData) {
    const loc = getCanonicalLocationKey(activeData.location);
    if (loc === "barang-display") {
      return { action: "skip_already_display", currentLocation: "barang-display", source: "barcodes" };
    }
    if (isRecentlySold) {
      return {
        action: "skip_sold_recent",
        currentLocation: loc || "laku",
        source: "syncDailyStats",
      };
    }
    if (INACTIVE_LOCATIONS.has(loc) || activeData.in_mutasi) {
      return {
        action: restoreInactive ? "restore_to_display" : "skip_inactive",
        currentLocation: loc || "laku",
        source: "barcodes",
      };
    }
    if (allowAllOther || (loc && moveFromSet.has(loc))) {
      return {
        action: "move_to_display",
        currentLocation: loc || "unknown",
        source: "barcodes",
      };
    }
    return {
      action: "skip_other_location",
      currentLocation: loc || "unknown",
      source: "barcodes",
    };
  }

  if (isRecentlySold) {
    return {
      action: "skip_sold_recent",
      currentLocation: "recently_sold_sync",
      source: "syncDailyStats",
    };
  }

  if (historyData) {
    const loc = getCanonicalLocationKey(historyData.location) || "laku";
    if (loc === "barang-display") {
      return {
        action: "restore_from_history",
        currentLocation: "barang-display",
        source: "barcodesHistory",
      };
    }
    return {
      action: restoreInactive ? "restore_from_history" : "skip_history",
      currentLocation: loc,
      source: "barcodesHistory",
    };
  }

  return { action: "create_display", currentLocation: "sistem_baru", source: "none" };
}

function getWitaDateParts(date = new Date()) {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad2 = (n) => String(n).padStart(2, "0");
  const yyyy = shifted.getUTCFullYear();
  const mm = pad2(shifted.getUTCMonth() + 1);
  const dd = pad2(shifted.getUTCDate());
  const hh = pad2(shifted.getUTCHours());
  const mi = pad2(shifted.getUTCMinutes());
  const ss = pad2(shifted.getUTCSeconds());
  return {
    ymd: `${yyyy}-${mm}-${dd}`,
    stamp: `${yyyy}${mm}${dd}-${hh}${mi}${ss}`,
  };
}

function initFirebaseAdmin() {
  const keyPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, "serviceAccountKey.json");

  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `File kredensial Firebase tidak ditemukan di ${keyPath}. Letakkan serviceAccountKey.json di sync-agent/ atau set FIREBASE_SERVICE_ACCOUNT_PATH.`
    );
  }

  const admin = require("firebase-admin");
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.VITE_FIREBASE_STORAGE_BUCKET ||
    DEFAULT_BUCKET;
  if (!admin.apps.length) {
    const serviceAccount = JSON.parse(fs.readFileSync(keyPath, "utf8"));
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: bucketName,
    });
  }
  return { admin, db: admin.firestore(), bucket: admin.storage().bucket(bucketName) };
}

function csvEscape(val) {
  const str = String(val ?? "");
  return /[",\r\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

function writeAuditReport(floor, reportRows) {
  const outDir = path.join(__dirname, "_dry_run_out");
  fs.mkdirSync(outDir, { recursive: true });
  const { stamp } = getWitaDateParts();
  const outPath = path.join(outDir, `import-display-${floor}-${stamp}.csv`);
  const header = "barcode,action,current_location,source,target_category,target_detail_type,prefix_warning\n";
  const lines = reportRows.map((r) =>
    [r.barcode, r.action, r.currentLocation, r.source, r.category, r.detailType || "", r.prefixWarning || ""]
      .map(csvEscape)
      .join(",")
  );
  fs.writeFileSync(outPath, header + lines.join("\n"), "utf8");
  return outPath;
}

function printUsage() {
  console.log(`Penggunaan:
  node sync-agent/import-display-barcodes.cjs --floor=L1 --file=cincin.txt --category=CINCIN [--detail-type=PUTIH] [--apply] [--restore-inactive] [--move-from=keep-barang]

Opsi:
  --floor=L1|L2         Target lantai Firestore (wajib)
  --file=PATH           Path file .txt daftar barcode (wajib)
  --category=KATEGORI   Kategori target, mis. CINCIN, KALUNG, ANTING (opsional; otomatis dari prefix jika kosong)
  --detail-type=TIPE    Sub-kategori warna/hala, mis. PUTIH, HIJAU, KA, GA (opsional)
  --staff=NAMA          Nama petugas untuk log stok (default: Admin Import)
  --restore-inactive    Pulihkan juga barcode yang berstatus laku/mutasi/barcodesHistory ke Display
  --move-from=LOKASI    Pindahkan juga barcode dari lokasi aktif tertentu ke Display (pisah koma, mis. keep-barang atau all)
  --apply               Eksekusi tulis ke Firestore (tanpa flag ini berjalan mode DRY-RUN)`);
}

async function recalculateLocationStocks({
  admin,
  dbFloorRef,
  locKey,
  catCounts,
  actionType,
  opts,
  settingsData,
  settingsCards,
  requireExistingDoc = false,
}) {
  const stockRef = dbFloorRef.collection("stocks").doc(locKey);
  const stockSnap = await stockRef.get();
  if (requireExistingDoc && !stockSnap.exists) return [];

  const stockData = stockSnap.exists ? stockSnap.data() || {} : {};
  const updatedStockPayload = {};
  const dailyLogs = [];
  const nowIso = new Date().toISOString();
  const isDecrease = actionType === "Kurangi";

  for (const [cat, deltaCount] of catCounts.entries()) {
    const locSnap = await dbFloorRef
      .collection("barcodes")
      .where("category", "==", cat)
      .where("location", "in", getLocationVariants(locKey))
      .select("detailType")
      .get();

    const totalCount = locSnap.size;
    const existingCat = stockData[cat] || { quantity: 0, history: [] };
    const previousQty = parseInt(existingCat.quantity, 10) || 0;
    const detailMode = resolveDetailMode(cat, opts.floor, settingsCards);

    const history = Array.isArray(existingCat.history) ? [...existingCat.history] : [];
    history.unshift({
      date: nowIso,
      action: actionType,
      quantity: deltaCount,
      oldQuantity: previousQty,
      newQuantity: totalCount,
      petugas: opts.staff,
      keterangan: `Import Massal TXT Display (${deltaCount} Barcode)`,
      origin: isDecrease ? locKey : "sistem_baru",
      destination: "barang-display",
    });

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
    dailyLogs.push({
      timestamp: admin.firestore.Timestamp.now(),
      jenis: cat,
      lokasi: locKey,
      action: isDecrease ? "kurangi" : "tambah",
      before: previousQty,
      after: totalCount,
      quantity: deltaCount,
      userName: opts.staff,
      keterangan: `Import Massal TXT Display (${deltaCount} Barcode)`,
    });
  }

  await stockRef.set(updatedStockPayload, { merge: true });
  return dailyLogs;
}

async function run() {
  loadLocalEnv();
  const opts = parseCliArgs();
  if (opts.help || !opts.floor || !opts.file) {
    printUsage();
    process.exit(opts.help ? 0 : 1);
  }
  if (!/^(L[12]|TEST_[A-Z0-9_]+)$/.test(opts.floor)) {
    throw new Error(`Floor tidak valid: "${opts.floor}". Gunakan L1 atau L2.`);
  }

  const filePath = path.resolve(opts.file);
  if (!fs.existsSync(filePath)) {
    throw new Error(`File .txt tidak ditemukan: ${filePath}`);
  }

  const parsedInput = parseBarcodesFromText(fs.readFileSync(filePath, "utf8"));
  if (parsedInput.barcodes.length === 0) {
    console.log("[INFO] File tidak berisi barcode.");
    return;
  }

  const { admin, db, bucket } = initFirebaseAdmin();
  const dbFloorRef = db.collection("floors").doc(opts.floor);

  const { ymd: todayYmd } = getWitaDateParts();
  const { ymd: yesterdayYmd } = getWitaDateParts(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const [settingsSnap, yesterdayStatsSnap, todayStatsSnap] = await Promise.all([
    dbFloorRef.collection("settings").doc("inventoryManajemen").get(),
    dbFloorRef.collection("syncDailyStats").doc(yesterdayYmd).get(),
    dbFloorRef.collection("syncDailyStats").doc(todayYmd).get(),
  ]);
  const settingsData = settingsSnap.exists ? settingsSnap.data() || {} : {};
  const settingsCards = Array.isArray(settingsData.cards) ? settingsData.cards : [];
  const recentlySoldSet = extractRecentlySoldSet([
    yesterdayStatsSnap.exists ? yesterdayStatsSnap.data() || {} : {},
    todayStatsSnap.exists ? todayStatsSnap.data() || {} : {},
  ]);

  const targetCategoryArg = normalizeCategoryInput(opts.category, settingsCards);
  if (targetCategoryArg) {
    const validCategories = new Set([
      ...Object.values(DEFAULT_CATEGORY_ALIASES),
      ...settingsCards.filter((c) => c?.type !== "computer").map((c) => String(c.id || "").trim().toUpperCase()),
    ]);
    if (!validCategories.has(targetCategoryArg)) {
      throw new Error(`Kategori "${opts.category}" tidak dikenal. Pilih salah satu: ${[...validCategories].join(", ")}`);
    }
  }

  if (opts.detailType) {
    const validDetailTypes = new Set([
      ...DEFAULT_COLOR_KEYS,
      ...DEFAULT_HALA_KEYS,
      ...(settingsData.colorTypes || []).map((c) => String(c?.key || "").trim().toUpperCase()),
      ...(settingsData.halaTypes || []).map((h) => String(h?.key || "").trim().toUpperCase()),
    ]);
    if (!validDetailTypes.has(opts.detailType)) {
      throw new Error(`--detail-type "${opts.detailType}" tidak dikenal. Contoh valid: ${[...validDetailTypes].join(", ")}`);
    }
  }

  // 1. Batch read active barcodes & fallback barcodesHistory for missing docs
  const activeMap = new Map();
  const missingFromActive = [];

  for (let i = 0; i < parsedInput.barcodes.length; i += READ_CHUNK_SIZE) {
    const chunk = parsedInput.barcodes.slice(i, i + READ_CHUNK_SIZE);
    const refs = chunk.map((bc) => dbFloorRef.collection("barcodes").doc(bc));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap, idx) => {
      const bc = chunk[idx];
      if (snap.exists) {
        activeMap.set(bc, snap.data() || {});
      } else {
        missingFromActive.push(bc);
      }
    });
  }

  const historyMap = new Map();
  for (let i = 0; i < missingFromActive.length; i += READ_CHUNK_SIZE) {
    const chunk = missingFromActive.slice(i, i + READ_CHUNK_SIZE);
    const refs = chunk.map((bc) => dbFloorRef.collection("barcodesHistory").doc(bc));
    const snaps = await db.getAll(...refs);
    snaps.forEach((snap, idx) => {
      if (snap.exists) {
        historyMap.set(chunk[idx], snap.data() || {});
      }
    });
  }

  // 2. Classify every barcode
  const counts = {
    create_display: 0,
    restore_to_display: 0,
    restore_from_history: 0,
    move_to_display: 0,
    skip_already_display: 0,
    skip_other_location: 0,
    skip_sold_recent: 0,
    skip_inactive: 0,
    skip_history: 0,
  };
  const otherLocBreakdown = {};
  const prefixMismatches = [];
  const toWrite = [];
  const reportRows = [];

  for (const bc of parsedInput.barcodes) {
    const activeData = activeMap.get(bc) || null;
    const historyData = historyMap.get(bc) || null;
    const detectedCat = detectCategoryFromPrefix(bc, settingsCards);
    const category = targetCategoryArg || detectedCat;
    const prefixWarning = targetCategoryArg && detectedCat !== targetCategoryArg ? `prefix:${detectedCat}` : "";
    if (prefixWarning) prefixMismatches.push(`${bc} (${detectedCat})`);

    const detailMode = resolveDetailMode(category, opts.floor, settingsCards);
    const existingDetailType = String((activeData || historyData)?.detailType || "").trim().toUpperCase();
    const detailType = opts.detailType || (detailMode !== "default" && existingDetailType ? existingDetailType : inferDetailType(bc, detailMode, ""));

    const decision = classifyBarcodeAction({
      barcode: bc,
      activeData,
      historyData,
      restoreInactive: opts.restoreInactive,
      moveFrom: opts.moveFrom,
      recentlySoldSet,
    });

    counts[decision.action]++;
    if (decision.action === "skip_other_location") {
      otherLocBreakdown[decision.currentLocation] = (otherLocBreakdown[decision.currentLocation] || 0) + 1;
    }

    reportRows.push({
      barcode: bc,
      action: decision.action,
      currentLocation: decision.currentLocation,
      source: decision.source,
      category,
      detailType,
      prefixWarning,
    });

    if (
      decision.action === "create_display" ||
      decision.action === "restore_to_display" ||
      decision.action === "restore_from_history" ||
      decision.action === "move_to_display"
    ) {
      toWrite.push({
        barcode: bc,
        category,
        detailType,
        isNewDoc: decision.action === "create_display" || decision.action === "restore_from_history",
        deleteHistory: decision.action === "restore_from_history",
        movedFromLoc: decision.action === "move_to_display" ? decision.currentLocation : "",
        originCategory: String(activeData?.category || category).trim().toUpperCase(),
      });
    }
  }

  const reportPath = writeAuditReport(opts.floor, reportRows);

  console.log(`\n=== RINGKASAN ${opts.apply ? "EKSEKUSI" : "DRY-RUN (SIMULASI)"}: ${opts.floor} ===`);
  console.log(`File sumber           : ${filePath}`);
  console.log(`Total baris/token     : ${parsedInput.totalTokens} (unik: ${parsedInput.barcodes.length}, duplikat di file: ${parsedInput.duplicateCount})`);
  console.log(`Siap tambah baru      : ${counts.create_display}`);
  console.log(`Pulih arsip/laku      : ${counts.restore_to_display + counts.restore_from_history} (arsip Display dipulihkan otomatis; laku butuh --restore-inactive)`);
  console.log(`Pindah ke Display     : ${counts.move_to_display}${opts.moveFrom.length ? ` (dari: ${opts.moveFrom.join(", ")})` : ""}`);
  console.log(`Skip sudah di Display : ${counts.skip_already_display}`);
  console.log(`Skip di lokasi lain   : ${counts.skip_other_location}${Object.keys(otherLocBreakdown).length ? ` ${JSON.stringify(otherLocBreakdown)}` : ""}`);
  console.log(`Skip terjual 2 hari   : ${counts.skip_sold_recent}`);
  console.log(`Skip laku/mutasi/arsip: ${counts.skip_inactive + counts.skip_history}`);
  if (prefixMismatches.length > 0) {
    console.log(`Peringatan prefix beda: ${prefixMismatches.length} item (contoh: ${prefixMismatches.slice(0, 5).join(", ")})`);
  }
  console.log(`Laporan CSV detail    : ${reportPath}`);

  if (!opts.apply) {
    console.log(`\n[DRY-RUN] Tidak ada perubahan ditulis ke Firestore. Tambahkan --apply untuk memproses ${toWrite.length} barcode.\n`);
    return;
  }

  if (toWrite.length === 0) {
    console.log("\n[SELESAI] Tidak ada barcode baru untuk ditulis.\n");
    return;
  }

  // 3. Write barcode documents in safe chunks
  const affectedCategories = new Map();
  const originMovesByLoc = new Map();
  for (let i = 0; i < toWrite.length; i += WRITE_ITEM_CHUNK_SIZE) {
    const chunk = toWrite.slice(i, i + WRITE_ITEM_CHUNK_SIZE);
    const batch = db.batch();
    for (const item of chunk) {
      const bcRef = dbFloorRef.collection("barcodes").doc(item.barcode);
      const payload = {
        barcode: item.barcode,
        category: item.category,
        detailType: item.detailType || null,
        location: "barang-display",
        in_display: true,
        in_mutasi: false,
        lastUpdated: admin.firestore.FieldValue.serverTimestamp(),
      };
      if (item.isNewDoc) {
        payload.createdAt = admin.firestore.FieldValue.serverTimestamp();
      }
      batch.set(bcRef, payload, { merge: true });
      if (item.deleteHistory) {
        batch.delete(dbFloorRef.collection("barcodesHistory").doc(item.barcode));
      }
      affectedCategories.set(item.category, (affectedCategories.get(item.category) || 0) + 1);
      if (item.movedFromLoc) {
        if (!originMovesByLoc.has(item.movedFromLoc)) originMovesByLoc.set(item.movedFromLoc, new Map());
        const locCatMap = originMovesByLoc.get(item.movedFromLoc);
        locCatMap.set(item.originCategory, (locCatMap.get(item.originCategory) || 0) + 1);
      }
    }
    await batch.commit();
    console.log(`[WRITE] ${Math.min(i + chunk.length, toWrite.length)}/${toWrite.length} barcode tersimpan ke barang-display...`);
  }

  // 4. Recalculate stocks/barang-display, affected origin locations, and append dailyStockLogs
  const { ymd } = getWitaDateParts();
  const dailyLogs = await recalculateLocationStocks({
    admin,
    dbFloorRef,
    locKey: "barang-display",
    catCounts: affectedCategories,
    actionType: "Tambah",
    opts,
    settingsData,
    settingsCards,
  });

  for (const [originLoc, originCatCounts] of originMovesByLoc.entries()) {
    const originLogs = await recalculateLocationStocks({
      admin,
      dbFloorRef,
      locKey: originLoc,
      catCounts: originCatCounts,
      actionType: "Kurangi",
      opts,
      settingsData,
      settingsCards,
      requireExistingDoc: true,
    });
    dailyLogs.push(...originLogs);
  }

  if (dailyLogs.length > 0) {
    await dbFloorRef
      .collection("dailyStockLogs")
      .doc(ymd)
      .set({ date: ymd, logs: admin.firestore.FieldValue.arrayUnion(...dailyLogs) }, { merge: true });
  }

  if (toWrite.length >= LOC_BASE_REFRESH_MIN_WRITES) {
    try {
      const locRes = await refreshLocBaseSnapshot({ admin, db, bucket, floorId: opts.floor });
      if (locRes.updated) {
        console.log(`[CATALOG LOC-BASE] loc-base.json.gz diperbarui ke v${locRes.locVersion} (${locRes.totalActiveLocations} aktif).`);
      }
    } catch (err) {
      console.warn(`[CATALOG LOC-BASE WARN] Gagal refresh loc-base.json.gz (non-fatal): ${err.message}`);
    }
  }

  console.log("\n[SUKSES] Import selesai dan counter stok sudah disinkronkan.\n");
}

if (require.main === module) {
  run().catch((err) => {
    console.error("[FATAL]", err.message);
    process.exit(1);
  });
}

module.exports = {
  DEFAULT_COLOR_KEYS,
  DEFAULT_HALA_KEYS,
  DEFAULT_DETAIL_MODES,
  INACTIVE_LOCATIONS,
  loadLocalEnv,
  initFirebaseAdmin,
  getLocationVariants,
  getWitaDateParts,
  parseCliArgs,
  parseBarcodesFromText,
  normalizeCategoryInput,
  detectCategoryFromPrefix,
  resolveDetailMode,
  inferDetailType,
  classifyBarcodeAction,
  extractRecentlySoldSet,
  getCanonicalLocationKey,
};
