// sync-catalog-details.cjs - Worker sinkronisasi detail barang, size parser & foto WebP dari MySQL desktop
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const crypto = require("crypto");

const DEFAULT_BUCKET = "sistem-antrian-76aa8.firebasestorage.app";
const GOLD_PREFIX_REGEX = /^(C|K|L|A|G|S|Z|V|B|HL|KL|BL)/i;
const INACTIVE_LOCATIONS = new Set(["laku", "mutasi"]);
const INCREMENTAL_INTERVAL_MS = 5 * 60 * 1000;
const EDIT_SCAN_INTERVAL_MS = 2 * 60 * 60 * 1000;
const DAILY_REBUILD_WITA_HOUR = 2;
const DAILY_REBUILD_WITA_MINUTE = 30;
const DELTA_RETENTION_MS = 1 * 60 * 60 * 1000;
const LOC_BASE_DELTA_THRESHOLD = 50;
const DETAILS_DELTA_DOC_THRESHOLD = 15;
const MASTER_COLUMNS =
  "SELECT `Primary`, `ID Barang`, `Keterangan`, `Berat EK`, `Berat EP`, `Persen Kadar`, `Pabrik`, `No Nota Reg`, `AlamatFoto` FROM tblmasterbarang2";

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
    sourceFloor: "L1",
    targetFloor: "",
    dryRun: false,
    auditParser: false,
    backfill: false,
    once: false,
    cleanupTest: false,
    rebuildBase: false,
    backfillArchive: false,
    checkEdits: false,
    limit: 0,
    concurrency: 8,
    photoDirOverride: "",
  };
  let positionalFloorSet = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = String(argv[i] || "").trim();
    if (!arg) continue;
    if (!arg.startsWith("-") && !positionalFloorSet) {
      opts.sourceFloor = arg.toUpperCase();
      positionalFloorSet = true;
      continue;
    }

    const eqIdx = arg.indexOf("=");
    const flag = eqIdx > -1 ? arg.slice(0, eqIdx) : arg;
    const inlineVal = eqIdx > -1 ? arg.slice(eqIdx + 1) : null;
    const readVal = () => (inlineVal !== null ? inlineVal : argv[++i] || "");

    if (flag === "--dry-run") opts.dryRun = true;
    else if (flag === "--audit-parser") opts.auditParser = true;
    else if (flag === "--backfill") opts.backfill = true;
    else if (flag === "--once") opts.once = true;
    else if (flag === "--cleanup-test") opts.cleanupTest = true;
    else if (flag === "--rebuild-base") opts.rebuildBase = true;
    else if (flag === "--backfill-archive") opts.backfillArchive = true;
    else if (flag === "--check-edits") opts.checkEdits = true;
    else if (flag === "--limit") opts.limit = Math.max(0, parseInt(readVal(), 10) || 0);
    else if (flag === "--concurrency") opts.concurrency = Math.min(20, Math.max(1, parseInt(readVal(), 10) || 8));
    else if (flag === "--photo-dir-override") opts.photoDirOverride = String(readVal()).trim();
    else if (flag === "--target-floor") opts.targetFloor = String(readVal()).trim().toUpperCase();
  }

  if (!["L1", "L2"].includes(opts.sourceFloor)) {
    throw new Error(`Lantai sumber tidak valid: "${opts.sourceFloor}". Gunakan L1 atau L2.`);
  }
  if (!opts.targetFloor) {
    opts.targetFloor = opts.sourceFloor;
  }
  return opts;
}

function getWitaParts(date = new Date()) {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(shifted.getUTCDate()).padStart(2, "0");
  const hh = String(shifted.getUTCHours()).padStart(2, "0");
  const mi = String(shifted.getUTCMinutes()).padStart(2, "0");
  const ss = String(shifted.getUTCSeconds()).padStart(2, "0");
  return {
    dateStr: `${yyyy}-${mm}-${dd}`,
    monthStr: `${yyyy}-${mm}`,
    versionStr: `${yyyy}${mm}${dd}-${hh}${mi}${ss}`,
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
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

function formatNum(num) {
  if (!Number.isFinite(num)) return "";
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

/**
 * Ekstraksi ukuran/diameter perhiasan dari kolom Pabrik (dan fallback Keterangan eksplisit):
 * Lapis 1: panjang CM / rentang (P 43CM, UBS 35 CM, MJJ 16-17CM, BTG 5.4 CM)
 * Lapis 2: keyword SIZE / SZ / S (SIZE 19, LG SIZE 17, ILY S10) & DIAMETER / DIA / D / Ø (UBS D5.4, KH D 5.4)
 * Lapis 3: fallback angka/rentang ekor tanpa CM & $ (LG 15, UBS 5.4, LG 3.5, CP 14-17, UBS 50)
 */
function extractSize(pabrik, keterangan = "") {
  const parseText = (rawText, fromPabrik) => {
    const clean = String(rawText ?? "").trim();
    if (!clean || clean === "-") return null;

    // Lapis 1: CM / Range CM
    const cmMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:-\s*(\d+(?:[.,]\d+)?))?\s*CM\b/i);
    if (cmMatch) {
      const a = parseFloat(cmMatch[1].replace(",", "."));
      const b = cmMatch[2] ? parseFloat(cmMatch[2].replace(",", ".")) : null;
      const minVal = fromPabrik ? 0.01 : 3;
      if (Number.isFinite(a) && a >= minVal && (fromPabrik || a <= 90)) {
        if (b !== null && Number.isFinite(b) && b >= minVal && (fromPabrik || b <= 90)) {
          const sm = Math.min(a, b);
          const sx = Math.max(a, b);
          return { s: `${formatNum(sm)}-${formatNum(sx)}cm`, sm, sx, layer: fromPabrik ? 1 : 4 };
        }
        return { s: `${formatNum(a)}cm`, sm: a, sx: a, layer: fromPabrik ? 1 : 4 };
      }
    }

    // Lapis 2a: Keyword Diameter (DIAMETER / DIAM / DIA / D / Ø)
    if (!/\$/.test(clean)) {
      const diamPattern = fromPabrik
        ? /(?:\b(?:DIAMETER|DIAM|DIA)\s*[:.-]?|\bD\s*[:.-]?|Ø\s*)\s*(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\b/i
        : /(?:\b(?:DIAMETER|DIAM|DIA)\s*[:.-]?|Ø\s*)\s*(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\b|\bD\s*[:.-]?\s*(\d+[.,]\d+)(?:\s*-\s*(\d+(?:[.,]\d+)?))?\b/i;
      const diamMatch = clean.match(diamPattern);
      if (diamMatch) {
        const rawA = diamMatch[1] ?? diamMatch[3];
        const rawB = diamMatch[2] ?? diamMatch[4];
        const a = parseFloat(String(rawA).replace(",", "."));
        const b = rawB ? parseFloat(String(rawB).replace(",", ".")) : null;
        if (Number.isFinite(a) && a >= 2 && a <= 20) {
          if (b !== null && Number.isFinite(b) && b >= 2 && b <= 20) {
            const sm = Math.min(a, b);
            const sx = Math.max(a, b);
            return { s: `D${formatNum(sm)}-${formatNum(sx)}cm`, sm, sx, layer: fromPabrik ? 2 : 4 };
          }
          return { s: `D${formatNum(a)}cm`, sm: a, sx: a, layer: fromPabrik ? 2 : 4 };
        }
      }
    }

    // Lapis 2b: Keyword SIZE / SZ / S (fallback Keterangan hanya SIZE / SZ)
    const sizePattern = fromPabrik
      ? /(?:SIZE|SZ|\bS)\s*[:.-]?\s*(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?/i
      : /\b(?:SIZE|SZ)\s*[:.-]?\s*(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?/i;
    const sizeMatch = clean.match(sizePattern);
    if (sizeMatch) {
      const a = parseFloat(sizeMatch[1].replace(",", "."));
      const b = sizeMatch[2] ? parseFloat(sizeMatch[2].replace(",", ".")) : null;
      if (Number.isFinite(a) && a > 0 && a <= 100) {
        if (b !== null && Number.isFinite(b) && b > 0 && b <= 100) {
          const sm = Math.min(a, b);
          const sx = Math.max(a, b);
          return { s: `${formatNum(sm)}-${formatNum(sx)}`, sm, sx, layer: fromPabrik ? 2 : 4 };
        }
        return { s: formatNum(a), sm: a, sx: a, layer: fromPabrik ? 2 : 4 };
      }
    }

    // Lapis 3: Fallback kode pabrik + angka/rentang ekor tanpa CM & tanpa $ (batas 3..90)
    if (fromPabrik && !/\bCM\b/i.test(clean) && !/\$/.test(clean)) {
      const tailMatch = clean.match(
        /^(?:[A-Z]{1,12}(?:\s+[A-Z]{1,12})?(?:\s*[:.]\s*|\s+))?(\d{1,2}(?:[.,]\d+)?)(?:\s*-\s*(\d{1,2}(?:[.,]\d+)?))?\s*$/i
      );
      if (tailMatch) {
        const a = parseFloat(tailMatch[1].replace(",", "."));
        const b = tailMatch[2] ? parseFloat(tailMatch[2].replace(",", ".")) : null;
        if (Number.isFinite(a) && a >= 3 && a <= 90) {
          if (b !== null) {
            if (Number.isFinite(b) && b >= 3 && b <= 90) {
              const sm = Math.min(a, b);
              const sx = Math.max(a, b);
              return { s: `${formatNum(sm)}-${formatNum(sx)}`, sm, sx, layer: 3 };
            }
          } else {
            return { s: formatNum(a), sm: a, sx: a, layer: 3 };
          }
        }
      }
    }

    return null;
  };

  return parseText(pabrik, true) || parseText(keterangan, false) || { s: "", sm: null, sx: null, layer: 0 };
}

function parseFiniteOrNull(val) {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(typeof val === "string" ? val.trim().replace(",", ".") : val);
  if (!Number.isFinite(num)) return null;
  return Math.round(num * 10000) / 10000;
}

function normalizeMasterRow(row = {}) {
  const barcode = String(row["ID Barang"] ?? "").trim().toUpperCase();
  const pr = Number.isFinite(Number(row["Primary"])) ? Number(row["Primary"]) : 0;
  const n = String(row["Keterangan"] ?? "").trim();
  const b = parseFiniteOrNull(row["Berat EK"]);
  const ep = parseFiniteOrNull(row["Berat EP"]) ?? 0;
  const k = parseFiniteOrNull(row["Persen Kadar"]);
  const p = String(row["Pabrik"] ?? "").trim();
  const nr = String(row["No Nota Reg"] ?? "").trim();
  const alamatFoto = String(row["AlamatFoto"] ?? "").trim();
  const { s, sm, sx } = extractSize(p, n);

  return { barcode, pr, n, b, ep, k, s, sm, sx, p, nr, alamatFoto };
}

function computeItemHash(norm) {
  return crypto
    .createHash("sha1")
    .update(JSON.stringify([norm.n, norm.b, norm.ep, norm.k, norm.p, norm.nr, norm.alamatFoto]))
    .digest("hex")
    .slice(0, 12);
}

function extractRelativePhotoTail(rawAlamatFoto) {
  const clean = String(rawAlamatFoto ?? "").trim();
  if (!clean) return [];
  const normalized = clean.replace(/\\/g, "/");
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length === 0) return [];

  const shareIdx = parts.findIndex((seg) => /FotoBarangJanganDihapus/i.test(seg));
  if (shareIdx !== -1 && shareIdx + 1 < parts.length) {
    return parts.slice(shareIdx + 1);
  }
  if (normalized.startsWith("//") && parts.length > 2) {
    return parts.slice(2);
  }
  if (/^[A-Za-z]:$/.test(parts[0]) && parts.length > 1) {
    return parts.slice(1);
  }
  return parts;
}

function getDefaultLocalPhotoDirs(sourceFloor) {
  const folderName = sourceFloor === "L2" ? "FotoBarangJanganDihapus(Atas)" : "FotoBarangJanganDihapus(Bawah)";
  const envDir = sourceFloor === "L2" ? process.env.PHOTO_DIR_L2 : process.env.PHOTO_DIR_L1;
  const dirs = [];
  if (envDir && envDir.trim()) dirs.push(envDir.trim());
  for (const drive of ["D:", "C:", "E:"]) {
    dirs.push(path.join(`${drive}${path.sep}`, folderName));
  }
  return [...new Set(dirs)];
}

function getExistingLocalPhotoDirs(sourceFloor) {
  return getDefaultLocalPhotoDirs(sourceFloor).filter((dir) => {
    try {
      return fs.existsSync(dir);
    } catch {
      return false;
    }
  });
}

function buildPhotoPathOpts(opts) {
  return {
    sourceFloor: opts.sourceFloor,
    photoDirOverride: opts.photoDirOverride,
    localDirs: opts.photoDirOverride ? null : getExistingLocalPhotoDirs(opts.sourceFloor),
  };
}

function buildPhotoCandidatePaths(rawAlamatFoto, { sourceFloor = "L1", photoDirOverride = "", localDirs = null } = {}) {
  const raw = String(rawAlamatFoto ?? "").trim();
  if (!raw) return [];

  const tail = extractRelativePhotoTail(raw);
  const fileName = tail.length > 0 ? tail[tail.length - 1] : path.win32.basename(raw);
  const candidates = [];

  if (photoDirOverride) {
    if (tail.length > 0) candidates.push(path.join(photoDirOverride, ...tail));
    if (fileName) candidates.push(path.join(photoDirOverride, fileName));
    return [...new Set(candidates)];
  }

  const dirs = Array.isArray(localDirs) ? localDirs : getDefaultLocalPhotoDirs(sourceFloor);
  for (const baseDir of dirs) {
    if (tail.length > 0) candidates.push(path.join(baseDir, ...tail));
    if (fileName) candidates.push(path.join(baseDir, fileName));
  }

  // Skip raw UNC fallback (\\M3200\...) when verified local photo dirs already exist for that folder.
  if (!Array.isArray(localDirs) || dirs.length === 0 || tail.length === 0) {
    candidates.push(raw);
  }
  return [...new Set(candidates)];
}

async function resolvePhotoFile(rawAlamatFoto, pathOpts) {
  const candidates = buildPhotoCandidatePaths(rawAlamatFoto, pathOpts);
  for (const candidate of candidates) {
    try {
      const st = await fs.promises.stat(candidate);
      if (st.isFile()) {
        return {
          filePath: candidate,
          mtimeMs: Math.round(st.mtimeMs),
          size: st.size,
        };
      }
    } catch {
      // ignore ENOENT / EACCES and try next fallback
    }
  }
  return null;
}

let cachedSharp = null;
function getSharp() {
  if (!cachedSharp) {
    cachedSharp = require("sharp");
  }
  return cachedSharp;
}

async function compressToWebp(filePath) {
  const sharp = getSharp();
  return sharp(filePath)
    .rotate()
    .resize({ width: 600, height: 600, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();
}

function resolveStateDir(baseDir = __dirname, rawEnvDir = process.env.STATE_DIR) {
  const trimmed = String(rawEnvDir || "").trim();
  return trimmed ? path.resolve(baseDir, trimmed) : baseDir;
}

function getStateFilePath(targetFloor, dryRun = false) {
  if (dryRun) {
    return path.join(__dirname, "_dry_run_out", targetFloor, `catalog_state_${targetFloor}.json`);
  }
  return path.join(resolveStateDir(), `catalog_state_${targetFloor}.json`);
}

function loadState(stateFile, targetFloor) {
  const legacyFile = path.join(__dirname, path.basename(stateFile));
  const candidates = fs.existsSync(stateFile) ? [stateFile] : [stateFile, legacyFile];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.items) {
        if (candidate !== stateFile) {
          console.log(`[STATE MIGRATE] Membaca state katalog dari lokasi lama: ${candidate}`);
        }
        return {
          floorId: parsed.floorId || targetFloor,
          lastPrimary: Number(parsed.lastPrimary) || 0,
          lastWebScanAt: Number(parsed.lastWebScanAt) || 0,
          lastBaseRebuildDate: parsed.lastBaseRebuildDate || "",
          items: parsed.items || {},
        };
      }
    } catch (err) {
      console.warn(`[STATE WARN] Gagal baca ${candidate}, inisialisasi ulang:`, err.message);
    }
  }
  return {
    floorId: targetFloor,
    lastPrimary: 0,
    lastWebScanAt: 0,
    lastBaseRebuildDate: "",
    items: {},
  };
}

function saveStateAtomic(stateFile, state) {
  const dir = path.dirname(stateFile);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmpFile = `${stateFile}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(state));
  fs.renameSync(tmpFile, stateFile);
}

function buildBaseIndexPayload(targetFloor, stateItems, maxPrimary, generatedAt = Date.now()) {
  const { versionStr } = getWitaParts(new Date(generatedAt));
  const items = {};
  for (const [barcode, entry] of Object.entries(stateItems || {})) {
    if (!entry || !entry.d) continue;
    const detail = entry.d;
    const enrichedSize = !detail.s && (detail.p || detail.n) ? extractSize(detail.p, detail.n) : null;
    items[barcode] = {
      ...detail,
      ...(enrichedSize?.s ? { s: enrichedSize.s, sm: enrichedSize.sm, sx: enrichedSize.sx } : {}),
      pv: entry.pv || 0,
      pt: entry.pt || "",
    };
  }
  return {
    version: versionStr,
    floorId: targetFloor,
    generatedAt,
    maxPrimary: Number(maxPrimary) || 0,
    items,
  };
}

function createDbConnection(sourceFloor) {
  const mysql = require("mysql2/promise");
  return mysql.createConnection({
    host: process.env.DB_HOST || "192.168.18.180",
    port: parseInt(process.env.DB_PORT, 10) || 3307,
    user: process.env.DB_USER || "root",
    password: process.env.DB_PASSWORD || "123",
    database: sourceFloor === "L2" ? "core_dbtokomasmelatiatas" : "core_dbtokomasmelatibawah",
    insecureAuth: true,
  });
}

function initFirebaseAdmin() {
  const keyPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, "serviceAccountKey.json");

  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `File kredensial Firebase tidak ditemukan di ${keyPath}. Letakkan serviceAccountKey.json di sync-agent/ atau gunakan --dry-run.`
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

  return {
    admin,
    db: admin.firestore(),
    bucket: admin.storage().bucket(bucketName),
    bucketName,
  };
}

async function hasIdBarangIndex(conn) {
  try {
    const [rows] = await conn.execute("SHOW INDEX FROM tblmasterbarang2 WHERE Column_name = 'ID Barang'");
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

function pickLatestByBarcode(rows, targetSet = null) {
  const map = new Map();
  let maxPrimary = 0;
  for (const row of rows) {
    const norm = normalizeMasterRow(row);
    if (norm.pr > maxPrimary) maxPrimary = norm.pr;
    if (!norm.barcode) continue;
    if (targetSet && !targetSet.has(norm.barcode)) continue;
    const prev = map.get(norm.barcode);
    if (!prev || norm.pr >= prev.pr) {
      map.set(norm.barcode, norm);
    }
  }
  return { map, maxPrimary };
}

async function fetchMasterRowsForBarcodes(conn, barcodes) {
  const unique = [...new Set(barcodes.map((b) => String(b || "").trim().toUpperCase()).filter(Boolean))];
  if (unique.length === 0) return { map: new Map(), maxPrimary: 0 };

  const targetSet = new Set(unique);
  const indexed = await hasIdBarangIndex(conn);
  const merged = new Map();
  let maxPrimary = 0;

  // Gunakan keyset scan tunggal untuk dataset besar atau kolom belum terindeks agar tidak memicu N full table scan
  if (indexed && unique.length <= 2000) {
    for (let i = 0; i < unique.length; i += 500) {
      const chunk = unique.slice(i, i + 500);
      const placeholders = chunk.map(() => "?").join(",");
      const [rows] = await conn.execute(
        `${MASTER_COLUMNS} WHERE \`ID Barang\` IN (${placeholders}) ORDER BY \`Primary\` DESC`,
        chunk
      );
      const res = pickLatestByBarcode(rows, targetSet);
      if (res.maxPrimary > maxPrimary) maxPrimary = res.maxPrimary;
      for (const [k, v] of res.map.entries()) {
        const prev = merged.get(k);
        if (!prev || v.pr >= prev.pr) merged.set(k, v);
      }
    }
    return { map: merged, maxPrimary };
  }

  let cursor = 0;
  while (true) {
    const [rows] = await conn.execute(
      `${MASTER_COLUMNS} WHERE \`Primary\` > ? ORDER BY \`Primary\` ASC LIMIT 10000`,
      [cursor]
    );
    if (!rows || rows.length === 0) break;
    const res = pickLatestByBarcode(rows, targetSet);
    if (res.maxPrimary > maxPrimary) maxPrimary = res.maxPrimary;
    for (const [k, v] of res.map.entries()) {
      const prev = merged.get(k);
      if (!prev || v.pr >= prev.pr) merged.set(k, v);
    }
    cursor = Number(rows[rows.length - 1]["Primary"]) || cursor + rows.length;
    if (rows.length < 10000) break;
  }

  return { map: merged, maxPrimary };
}

async function runPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let nextIdx = 0;
  const workerCount = Math.min(concurrency, Math.max(1, items.length));

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= items.length) break;
        results[idx] = await fn(items[idx], idx);
      }
    })
  );
  return results;
}

async function runAuditParser(conn, opts) {
  console.log(`[AUDIT PARSER] Memulai audit kolom Pabrik pada ${opts.sourceFloor}...`);
  const stats = { total: 0, nonEmptyPabrik: 0, layer1: 0, layer2: 0, layer3: 0, unmatched: 0 };
  const unmatchedFreq = new Map();
  let cursor = 0;
  const maxRows = opts.limit > 0 ? opts.limit : Infinity;

  while (stats.total < maxRows) {
    const batchLimit = Math.max(1, Math.floor(Math.min(10000, maxRows - stats.total)));
    const [rows] = await conn.execute(
      `SELECT \`Primary\`, \`ID Barang\`, \`Pabrik\` FROM tblmasterbarang2 WHERE \`Primary\` > ? ORDER BY \`Primary\` ASC LIMIT ${batchLimit}`,
      [cursor]
    );
    if (!rows || rows.length === 0) break;

    for (const row of rows) {
      stats.total++;
      const pabrik = String(row["Pabrik"] ?? "").trim();
      if (!pabrik || pabrik === "-") continue;
      stats.nonEmptyPabrik++;
      const parsed = extractSize(pabrik);
      if (parsed.layer === 1) stats.layer1++;
      else if (parsed.layer === 2) stats.layer2++;
      else if (parsed.layer === 3) stats.layer3++;
      else {
        stats.unmatched++;
        unmatchedFreq.set(pabrik, (unmatchedFreq.get(pabrik) || 0) + 1);
      }
    }

    cursor = Number(rows[rows.length - 1]["Primary"]) || cursor + rows.length;
    if (rows.length < batchLimit) break;
  }

  const matchedTotal = stats.layer1 + stats.layer2 + stats.layer3;
  const pct = stats.nonEmptyPabrik > 0 ? ((matchedTotal / stats.nonEmptyPabrik) * 100).toFixed(1) : "0.0";

  console.log("\n=== HASIL AUDIT PARSER SIZE ===");
  console.log(`Total baris diperiksa   : ${stats.total.toLocaleString("id-ID")}`);
  console.log(`Pabrik non-kosong       : ${stats.nonEmptyPabrik.toLocaleString("id-ID")}`);
  console.log(`Berhasil ekstrak size   : ${matchedTotal.toLocaleString("id-ID")} (${pct}%)`);
  console.log(`  - Lapis 1 (CM/Range)  : ${stats.layer1.toLocaleString("id-ID")}`);
  console.log(`  - Lapis 2 (SIZE/SZ/S) : ${stats.layer2.toLocaleString("id-ID")}`);
  console.log(`  - Lapis 3 (Ekor Angka): ${stats.layer3.toLocaleString("id-ID")}`);
  console.log(`Tidak memiliki pola size: ${stats.unmatched.toLocaleString("id-ID")}`);

  const topUnmatched = [...unmatchedFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
  if (topUnmatched.length > 0) {
    console.log("\nTop 30 nilai Pabrik tanpa ukuran terdeteksi (periksa bila ada pola baru):");
    topUnmatched.forEach(([val, cnt], idx) => {
      console.log(`  ${String(idx + 1).padStart(2, " ")}. (${cnt}x) "${val}"`);
    });
  }
  console.log("===============================\n");
}

async function processItemsBatch(rowsList, state, opts, firebaseCtx) {
  const pathOpts = buildPhotoPathOpts(opts);
  const dryOutDir = opts.dryRun ? path.join(__dirname, "_dry_run_out", opts.targetFloor) : "";
  const dryPhotoDir = dryOutDir ? path.join(dryOutDir, "barcode-photos") : "";
  if (dryPhotoDir && !fs.existsSync(dryPhotoDir)) {
    fs.mkdirSync(dryPhotoDir, { recursive: true });
  }

  // Filter hanya item yang benar-benar berubah (text hash, Primary, atau stat file foto)
  const candidates = [];
  for (const norm of rowsList) {
    if (!norm.barcode) continue;
    const prev = state.items[norm.barcode];
    const hash = computeItemHash(norm);
    const photoFile = await resolvePhotoFile(norm.alamatFoto, pathOpts);

    const textChanged = !prev || prev.h !== hash || prev.pr !== norm.pr;
    const photoChanged =
      Boolean(photoFile) &&
      (!prev || prev.pv === 0 || prev.fm !== photoFile.mtimeMs || prev.fs !== photoFile.size);
    const photoCleared = !photoFile && Boolean(prev && prev.pv > 0);

    if (!textChanged && !photoChanged && !photoCleared) continue;
    candidates.push({ norm, prev, hash, photoFile, photoChanged, photoCleared });
  }

  if (candidates.length === 0) {
    return { updatedItems: {}, failedItems: [], webpStats: { count: 0, totalBytes: 0 } };
  }

  const webpStats = { count: 0, totalBytes: 0 };
  const results = await runPool(candidates, opts.concurrency, async (item) => {
    const { norm, prev, hash, photoFile, photoChanged, photoCleared } = item;
    let pv = prev?.pv || 0;
    let pt = prev?.pt || "";
    let fm = photoFile ? photoFile.mtimeMs : 0;
    let fsSize = photoFile ? photoFile.size : 0;

    if (photoCleared) {
      pv = 0;
      pt = "";
      fm = 0;
      fsSize = 0;
    } else if (photoChanged && photoFile) {
      try {
        const webpBuf = await compressToWebp(photoFile.filePath);
        pv = (prev?.pv || 0) + 1;
        pt = crypto.randomBytes(4).toString("hex");
        webpStats.count++;
        webpStats.totalBytes += webpBuf.length;

        if (opts.dryRun) {
          await fs.promises.writeFile(path.join(dryPhotoDir, `${norm.barcode}.webp`), webpBuf);
        } else {
          const storagePath = `floors/${opts.targetFloor}/barcode-photos/${norm.barcode}.webp`;
          await firebaseCtx.bucket.file(storagePath).save(webpBuf, {
            resumable: false,
            contentType: "image/webp",
            metadata: {
              cacheControl: "public, max-age=31536000",
              metadata: { firebaseStorageDownloadTokens: pt },
            },
          });
        }
      } catch (err) {
        console.warn(`[PHOTO WARN] Gagal proses/upload foto ${norm.barcode}: ${err.message}`);
        return { ok: false, item };
      }
    }

    const detail = {
      n: norm.n,
      b: norm.b,
      ep: norm.ep,
      k: norm.k,
      s: norm.s,
      sm: norm.sm,
      sx: norm.sx,
      p: norm.p,
      nr: norm.nr,
    };

    return {
      ok: true,
      barcode: norm.barcode,
      pr: norm.pr,
      h: hash,
      fm,
      fs: fsSize,
      pv,
      pt,
      detail,
    };
  });

  const updatedItems = {};
  const failedItems = [];
  for (const res of results) {
    if (!res.ok) {
      failedItems.push(res.item.norm);
      continue;
    }
    updatedItems[res.barcode] = {
      pr: res.pr,
      h: res.h,
      fm: res.fm,
      fs: res.fs,
      pv: res.pv,
      pt: res.pt,
      d: res.detail,
    };
  }

  return { updatedItems, failedItems, webpStats };
}

async function deleteDocRefsInSmallBatches(db, refs = [], batchSize = 5) {
  for (let i = 0; i < refs.length; i += batchSize) {
    const chunk = refs.slice(i, i + batchSize);
    const batch = db.batch();
    chunk.forEach((ref) => batch.delete(ref));
    try {
      await batch.commit();
    } catch (err) {
      const msg = String(err?.message || "");
      if (chunk.length > 1 && (/Transaction too big/i.test(msg) || err?.code === 3)) {
        for (const ref of chunk) {
          await ref.delete();
        }
      } else {
        throw err;
      }
    }
  }
}

async function uploadDetailsBase(opts, state, firebaseCtx, dryLocMap = null) {
  const generatedAt = Date.now();
  const payload = buildBaseIndexPayload(opts.targetFloor, state.items, state.lastPrimary, generatedAt);
  const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
  const detailsToken = crypto.randomBytes(4).toString("hex");
  const detailsPath = `floors/${opts.targetFloor}/catalog/details-base.json.gz`;
  const totalActiveDetails = Object.keys(payload.items).length;

  if (opts.dryRun) {
    const dryOutDir = path.join(__dirname, "_dry_run_out", opts.targetFloor);
    fs.mkdirSync(dryOutDir, { recursive: true });
    fs.writeFileSync(path.join(dryOutDir, "details-base.json.gz"), gzBuffer);

    let locPayload = null;
    if (dryLocMap) {
      locPayload = {
        version: payload.version,
        generatedAt,
        items: dryLocMap,
      };
      fs.writeFileSync(
        path.join(dryOutDir, "loc-base.json.gz"),
        zlib.gzipSync(Buffer.from(JSON.stringify(locPayload), "utf8"))
      );
    }

    const meta = {
      detailsVersion: payload.version,
      detailsAtMs: generatedAt,
      detailsPath,
      detailsToken,
      locVersion: locPayload ? locPayload.version : payload.version,
      locAtMs: generatedAt,
      locPath: `floors/${opts.targetFloor}/catalog/loc-base.json.gz`,
      locToken: crypto.randomBytes(4).toString("hex"),
      totalActiveDetails,
    };
    fs.writeFileSync(path.join(dryOutDir, "meta.json"), JSON.stringify(meta, null, 2));
    console.log(
      `[DRY-RUN BASE] details-base.json.gz (${(gzBuffer.length / 1024).toFixed(1)} KB, ${totalActiveDetails} item) tersimpan di ${dryOutDir}`
    );
    return;
  }

  await firebaseCtx.bucket.file(detailsPath).save(gzBuffer, {
    resumable: false,
    contentType: "application/gzip",
    metadata: {
      cacheControl: "public, max-age=86400",
      metadata: { firebaseStorageDownloadTokens: detailsToken },
    },
  });

  const metaRef = firebaseCtx.db.collection("floors").doc(opts.targetFloor).collection("meta").doc("catalogIndex");
  await metaRef.set(
    {
      detailsVersion: payload.version,
      detailsAt: firebaseCtx.admin.firestore.Timestamp.fromMillis(generatedAt),
      detailsPath,
      detailsToken,
      totalActiveDetails,
    },
    { merge: true }
  );

  // Hapus seluruh dokumen delta lama (> 1 jam sebelum base.generatedAt)
  const cutoffTs = firebaseCtx.admin.firestore.Timestamp.fromMillis(generatedAt - DELTA_RETENTION_MS);
  const DELETE_DELTA_QUERY_LIMIT = 200;
  const DELETE_DELTA_BATCH_SIZE = 5;
  let deletedDeltas = 0;
  while (true) {
    const oldDeltasSnap = await firebaseCtx.db
      .collection("floors")
      .doc(opts.targetFloor)
      .collection("catalogDeltas")
      .where("createdAt", "<", cutoffTs)
      .select()
      .limit(DELETE_DELTA_QUERY_LIMIT)
      .get();
    if (oldDeltasSnap.empty) break;

    const refs = oldDeltasSnap.docs.map((d) => d.ref);
    await deleteDocRefsInSmallBatches(firebaseCtx.db, refs, DELETE_DELTA_BATCH_SIZE);
    deletedDeltas += refs.length;
    if (refs.length < DELETE_DELTA_QUERY_LIMIT) break;
  }
  if (deletedDeltas > 0) {
    console.log(`[RETENTION] Menghapus ${deletedDeltas} dokumen catalogDeltas lama.`);
  }

  state.lastBaseRebuildDate = getWitaParts(new Date(generatedAt)).dateStr;
  console.log(
    `[BASE UPLOAD] details-base.json.gz v${payload.version} (${(gzBuffer.length / 1024).toFixed(1)} KB, ${totalActiveDetails} item) selesai.`
  );
}

async function ensureLocBaseInitialized(opts, activeEntries, firebaseCtx) {
  const metaRef = firebaseCtx.db.collection("floors").doc(opts.targetFloor).collection("meta").doc("catalogIndex");
  const metaSnap = await metaRef.get();
  if (metaSnap.exists && metaSnap.data()?.locVersion && metaSnap.data()?.locPath) {
    return;
  }

  const generatedAt = Date.now();
  const { versionStr } = getWitaParts(new Date(generatedAt));
  const locItems = {};
  for (const [barcode, entry] of activeEntries.entries()) {
    locItems[barcode] = [entry.location, entry.category, entry.detailType, entry.updatedSec || 0];
  }

  const gzBuffer = zlib.gzipSync(
    Buffer.from(JSON.stringify({ version: versionStr, generatedAt, items: locItems }), "utf8")
  );
  const locToken = crypto.randomBytes(4).toString("hex");
  const locPath = `floors/${opts.targetFloor}/catalog/loc-base.json.gz`;

  await firebaseCtx.bucket.file(locPath).save(gzBuffer, {
    resumable: false,
    contentType: "application/gzip",
    metadata: {
      cacheControl: "public, max-age=86400",
      metadata: { firebaseStorageDownloadTokens: locToken },
    },
  });

  await metaRef.set(
    {
      locVersion: versionStr,
      locAt: firebaseCtx.admin.firestore.Timestamp.fromMillis(generatedAt),
      locPath,
      locToken,
      totalActiveLocations: Object.keys(locItems).length,
    },
    { merge: true }
  );
  console.log(`[LOC BASE INIT] loc-base.json.gz v${versionStr} (${Object.keys(locItems).length} item aktif) dibuat.`);
}

function getArchiveStateFilePath(targetFloor, monthStr, { dryRun = false, stateDir = "" } = {}) {
  if (stateDir) {
    return path.join(stateDir, `catalog_archive_state_${targetFloor}_${monthStr}.json`);
  }
  if (dryRun) {
    return path.join(__dirname, "_dry_run_out", targetFloor, `catalog_archive_state_${targetFloor}_${monthStr}.json`);
  }
  return path.join(resolveStateDir(), `catalog_archive_state_${targetFloor}_${monthStr}.json`);
}

function loadArchiveState(archiveFile, targetFloor, monthStr) {
  const legacyFile = path.join(__dirname, path.basename(archiveFile));
  const candidates = fs.existsSync(archiveFile) ? [archiveFile] : [archiveFile, legacyFile];
  for (const candidate of candidates) {
    if (!fs.existsSync(candidate)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
      if (parsed && typeof parsed === "object" && parsed.items && typeof parsed.items === "object") {
        return {
          floorId: parsed.floorId || targetFloor,
          month: parsed.month || monthStr,
          version: String(parsed.version || ""),
          digest: String(parsed.digest || ""),
          token: String(parsed.token || ""),
          items: { ...parsed.items },
        };
      }
    } catch (err) {
      console.warn(`[ARCHIVE STATE WARN] Gagal baca ${candidate}:`, err.message);
    }
  }
  return {
    floorId: targetFloor,
    month: monthStr,
    version: "",
    digest: "",
    token: "",
    items: {},
  };
}

function toArchiveItemRecord(entry) {
  const src = entry && entry.d && typeof entry.d === "object" ? entry.d : entry || {};
  return {
    n: String(src.n ?? "").trim(),
    b: typeof src.b === "number" && Number.isFinite(src.b) ? src.b : null,
    ep: typeof src.ep === "number" && Number.isFinite(src.ep) ? src.ep : 0,
    k: typeof src.k === "number" && Number.isFinite(src.k) ? src.k : null,
    s: String(src.s ?? "").trim(),
    p: String(src.p ?? "").trim(),
    nr: String(src.nr ?? "").trim(),
  };
}

function computeArchiveDigest(itemsMap = {}) {
  const sortedKeys = Object.keys(itemsMap || {}).sort();
  const h = crypto.createHash("sha1");
  for (const bc of sortedKeys) {
    h.update(bc);
    h.update("\t");
    h.update(JSON.stringify(itemsMap[bc]));
    h.update("\n");
  }
  return h.digest("hex");
}

function buildArchiveShardPayload(targetFloor, monthStr, itemsMap = {}, generatedAt = Date.now()) {
  const { versionStr } = getWitaParts(new Date(generatedAt));
  return {
    version: versionStr,
    floorId: targetFloor,
    month: monthStr,
    generatedAt,
    items: itemsMap || {},
  };
}

function getPreviousWitaMonth(date = new Date()) {
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const year = shifted.getUTCFullYear();
  const monthIdx = shifted.getUTCMonth(); // 0-based
  const prev = new Date(Date.UTC(year, monthIdx - 1, 1));
  return `${prev.getUTCFullYear()}-${String(prev.getUTCMonth() + 1).padStart(2, "0")}`;
}

/**
 * Sync pruned or backfilled inactive items into per-month immutable archive shards (SHA-1 zero-change suppressed).
 */
async function syncArchiveShards({
  opts,
  prunedByMonth = {},
  activeBarcodeSet = null,
  firebaseCtx = null,
  stateDir = "",
  nowMs = Date.now(),
}) {
  const targetFloor = opts.targetFloor;
  const touchedMonths = new Set(
    Object.entries(prunedByMonth)
      .filter(([, map]) => map && Object.keys(map).length > 0)
      .map(([m]) => m)
  );

  // Also check current & previous WITA month archive files if active items returned (void / --restore-inactive)
  if (activeBarcodeSet instanceof Set && activeBarcodeSet.size > 0) {
    const curMonth = getWitaParts(new Date(nowMs)).monthStr;
    const prevMonth = getPreviousWitaMonth(new Date(nowMs));
    for (const m of [curMonth, prevMonth]) {
      const fPath = getArchiveStateFilePath(targetFloor, m, { dryRun: opts.dryRun, stateDir });
      if (fs.existsSync(fPath)) touchedMonths.add(m);
    }
  }

  if (touchedMonths.size === 0) {
    return { uploadedMonths: [], removedFromArchive: 0 };
  }

  const changedMetaShards = {};
  const uploadedMonths = [];
  let removedFromArchive = 0;

  for (const monthStr of [...touchedMonths].sort()) {
    const archiveFile = getArchiveStateFilePath(targetFloor, monthStr, { dryRun: opts.dryRun, stateDir });
    const archiveState = loadArchiveState(archiveFile, targetFloor, monthStr);

    const incomingMap = prunedByMonth[monthStr] || {};
    for (const [rawBc, entry] of Object.entries(incomingMap)) {
      const bc = String(rawBc || "").trim().toUpperCase();
      if (!bc) continue;
      if (activeBarcodeSet instanceof Set && activeBarcodeSet.has(bc)) continue;
      archiveState.items[bc] = toArchiveItemRecord(entry);
    }

    if (activeBarcodeSet instanceof Set && activeBarcodeSet.size > 0) {
      for (const bc of Object.keys(archiveState.items)) {
        if (activeBarcodeSet.has(bc)) {
          delete archiveState.items[bc];
          removedFromArchive++;
        }
      }
    }

    const nextDigest = computeArchiveDigest(archiveState.items);
    if (nextDigest === archiveState.digest) {
      continue;
    }

    const payload = buildArchiveShardPayload(targetFloor, monthStr, archiveState.items, nowMs);
    const gzBuffer = zlib.gzipSync(Buffer.from(JSON.stringify(payload), "utf8"));
    const storagePath = `floors/${targetFloor}/catalog/details-archive-${monthStr}.json.gz`;
    const token = crypto.randomBytes(4).toString("hex");
    const count = Object.keys(archiveState.items).length;

    if (opts.dryRun) {
      const dryOutDir = stateDir || path.join(__dirname, "_dry_run_out", targetFloor);
      fs.mkdirSync(dryOutDir, { recursive: true });
      fs.writeFileSync(path.join(dryOutDir, `details-archive-${monthStr}.json.gz`), gzBuffer);
    } else if (firebaseCtx) {
      await firebaseCtx.bucket.file(storagePath).save(gzBuffer, {
        resumable: false,
        contentType: "application/gzip",
        metadata: {
          cacheControl: "public, max-age=86400",
          metadata: { firebaseStorageDownloadTokens: token },
        },
      });
    }

    archiveState.version = payload.version;
    archiveState.digest = nextDigest;
    archiveState.token = token;
    saveStateAtomic(archiveFile, archiveState);

    changedMetaShards[monthStr] = {
      v: payload.version,
      p: storagePath,
      t: token,
      c: count,
    };
    uploadedMonths.push(monthStr);
    console.log(
      `[ARCHIVE SHARD] details-archive-${monthStr}.json.gz v${payload.version} (${(gzBuffer.length / 1024).toFixed(1)} KB, ${count} item).`
    );
  }

  if (uploadedMonths.length > 0 && !opts.dryRun && firebaseCtx) {
    const metaRef = firebaseCtx.db.collection("floors").doc(targetFloor).collection("meta").doc("catalogIndex");
    await metaRef.set({ archiveShards: changedMetaShards }, { merge: true });
  }

  return { uploadedMonths, removedFromArchive, changedMetaShards };
}

/**
 * Remove inactive (sold/mutated/archived) barcodes from local catalog state before base rebuild.
 */
function pruneInactiveStateItems(state, activeBarcodeSet, prunedOut = null) {
  if (!state?.items || !(activeBarcodeSet instanceof Set) || activeBarcodeSet.size === 0) return 0;
  let removed = 0;
  for (const bc of Object.keys(state.items)) {
    if (!activeBarcodeSet.has(bc)) {
      if (prunedOut && typeof prunedOut === "object") {
        prunedOut[bc] = state.items[bc];
      }
      delete state.items[bc];
      removed++;
    }
  }
  return removed;
}

/**
 * Load loc-base.json.gz from Storage and merge Firestore barcode mutations after locAt.
 */
async function loadLocBaseWithDelta({ db, bucket, floorId }) {
  const metaRef = db.collection("floors").doc(floorId).collection("meta").doc("catalogIndex");
  const metaSnap = await metaRef.get();
  const metaData = metaSnap.exists ? metaSnap.data() || {} : {};
  const locPath = metaData.locPath || `floors/${floorId}/catalog/loc-base.json.gz`;

  if (!metaData.locAt || !metaData.locVersion) {
    return { exists: false, metaRef, metaData, locPath, items: null, deltaCount: 0, maxDeltaAtMs: 0 };
  }

  let items = null;
  try {
    const [buf] = await bucket.file(locPath).download();
    const parsed = JSON.parse(zlib.gunzipSync(buf).toString("utf8"));
    if (parsed && parsed.items && typeof parsed.items === "object") {
      items = { ...parsed.items };
    }
  } catch (err) {
    console.warn(`[LOC BASE WARN] Gagal membaca ${locPath}:`, err.message);
    return { exists: false, metaRef, metaData, locPath, items: null, deltaCount: 0, maxDeltaAtMs: 0 };
  }

  if (!items) {
    return {
      exists: false,
      metaRef,
      metaData,
      locPath,
      items: null,
      deltaCount: 0,
      maxDeltaAtMs: 0,
      recentDeleted: {},
      recentDeletedApplied: 0,
    };
  }

  const recentDeleted =
    metaData.recentDeleted && typeof metaData.recentDeleted === "object" ? metaData.recentDeleted : {};
  let recentDeletedApplied = 0;
  for (const [rawBc, delVal] of Object.entries(recentDeleted)) {
    const bc = String(rawBc || "").trim().toUpperCase();
    if (!bc || !Object.prototype.hasOwnProperty.call(items, bc)) continue;
    const delMs = toMillisSafe(delVal);
    const tuple = items[bc];
    const itemUpdatedSec = Array.isArray(tuple) ? Number(tuple[3]) || 0 : 0;
    if (!delMs || !itemUpdatedSec || Math.floor(delMs / 1000) >= itemUpdatedSec) {
      delete items[bc];
      recentDeletedApplied++;
    }
  }

  const deltaSnap = await db
    .collection("floors")
    .doc(floorId)
    .collection("barcodes")
    .where("lastUpdated", ">", metaData.locAt)
    .select("location", "category", "detailType", "lastUpdated")
    .get();

  let maxDeltaAtMs = 0;
  deltaSnap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    const luMs = d.lastUpdated && typeof d.lastUpdated.toMillis === "function" ? d.lastUpdated.toMillis() : 0;
    if (luMs > maxDeltaAtMs) maxDeltaAtMs = luMs;
    const bc = docSnap.id.trim().toUpperCase();
    const loc = String(d.location || "").trim();
    if (!loc || INACTIVE_LOCATIONS.has(loc.toLowerCase())) {
      delete items[bc];
    } else {
      items[bc] = [loc, String(d.category || "").trim().toUpperCase(), d.detailType || null, toEpochSeconds(luMs)];
    }
  });

  return {
    exists: true,
    metaRef,
    metaData,
    locPath,
    items,
    deltaCount: deltaSnap.size,
    maxDeltaAtMs,
    recentDeleted,
    recentDeletedApplied,
  };
}

async function fetchActiveBarcodeSetForPrune(opts, firebaseCtx) {
  const res = await loadLocBaseWithDelta({
    db: firebaseCtx.db,
    bucket: firebaseCtx.bucket,
    floorId: opts.targetFloor,
  });
  if (res.exists && res.items) {
    return new Set(Object.keys(res.items));
  }
  const activeEntries = await fetchActiveBarcodesFromFirestore(opts, firebaseCtx);
  return new Set(activeEntries.keys());
}

/**
 * Refresh loc-base.json.gz and meta/catalogIndex after bulk imports to avoid full Firestore delta replays in browsers.
 */
async function refreshLocBaseSnapshot({ admin, db, bucket, floorId }) {
  const capturedAtMs = Date.now();
  const res = await loadLocBaseWithDelta({ db, bucket, floorId });
  if (!res.exists || !res.items) {
    return { updated: false, reason: "no_loc_base" };
  }

  const fieldDelete = admin?.firestore?.FieldValue?.delete;
  const staleDeletedKeys = [];
  for (const [rawBc, delVal] of Object.entries(res.recentDeleted || {})) {
    if (toMillisSafe(delVal) <= capturedAtMs) {
      staleDeletedKeys.push(rawBc);
    }
  }

  if (res.deltaCount === 0 && (res.recentDeletedApplied || 0) === 0) {
    if (staleDeletedKeys.length > 0 && typeof fieldDelete === "function") {
      const recentDeletedPatch = {};
      for (const k of staleDeletedKeys) recentDeletedPatch[k] = fieldDelete();
      await res.metaRef.set({ recentDeleted: recentDeletedPatch }, { merge: true });
    }
    return { updated: false, reason: "no_delta" };
  }

  const prevLocAtMs =
    res.metaData.locAt && typeof res.metaData.locAt.toMillis === "function" ? res.metaData.locAt.toMillis() : 0;
  // Step back 1s from the newest observed server timestamp so concurrent writes cannot be skipped.
  const safeBaseMs = (res.maxDeltaAtMs > 0 ? Math.min(capturedAtMs, res.maxDeltaAtMs) : capturedAtMs) - 1000;
  const nextLocAtMs = Math.max(prevLocAtMs, safeBaseMs);
  const { versionStr: locVersion } = getWitaParts(new Date(nextLocAtMs));
  const locToken = crypto.randomBytes(4).toString("hex");
  const gzBuffer = zlib.gzipSync(
    Buffer.from(JSON.stringify({ version: locVersion, generatedAt: nextLocAtMs, items: res.items }), "utf8")
  );

  await bucket.file(res.locPath).save(gzBuffer, {
    resumable: false,
    contentType: "application/gzip",
    metadata: {
      cacheControl: "public, max-age=86400",
      metadata: { firebaseStorageDownloadTokens: locToken },
    },
  });

  const totalActiveLocations = Object.keys(res.items).length;
  const metaPatch = {
    locVersion,
    locAt: admin.firestore.Timestamp.fromMillis(nextLocAtMs),
    locPath: res.locPath,
    locToken,
    totalActiveLocations,
  };
  if (staleDeletedKeys.length > 0 && typeof fieldDelete === "function") {
    metaPatch.recentDeleted = {};
    for (const k of staleDeletedKeys) metaPatch.recentDeleted[k] = fieldDelete();
  }
  await res.metaRef.set(metaPatch, { merge: true });

  return {
    updated: true,
    locVersion,
    totalActiveLocations,
    deltaApplied: res.deltaCount,
    recentDeletedApplied: res.recentDeletedApplied || 0,
  };
}

async function fetchActiveBarcodesFromFirestore(opts, firebaseCtx) {
  const targetDbFloor = firebaseCtx.db.collection("floors").doc(opts.targetFloor);
  let snap = await targetDbFloor.collection("barcodes").select("location", "category", "detailType", "lastUpdated").get();

  // Untuk floor canary (TEST_*), seed otomatis dari floor sumber jika masih kosong saat backfill
  if (snap.empty && opts.targetFloor !== opts.sourceFloor && opts.targetFloor.startsWith("TEST_")) {
    const seedLimit = opts.limit > 0 ? opts.limit : 100;
    console.log(`[CANARY SEED] Mengambil max ${seedLimit} barcode aktif dari floors/${opts.sourceFloor}/barcodes -> ${opts.targetFloor}...`);
    const srcSnap = await firebaseCtx.db
      .collection("floors")
      .doc(opts.sourceFloor)
      .collection("barcodes")
      .select("barcode", "location", "category", "detailType")
      .limit(seedLimit * 2)
      .get();

    const batch = firebaseCtx.db.batch();
    let seeded = 0;
    srcSnap.forEach((docSnap) => {
      if (seeded >= seedLimit) return;
      const d = docSnap.data() || {};
      const loc = String(d.location || "").trim();
      if (!loc || INACTIVE_LOCATIONS.has(loc)) return;
      const bc = (d.barcode || docSnap.id).trim().toUpperCase();
      batch.set(targetDbFloor.collection("barcodes").doc(bc), {
        barcode: bc,
        category: d.category || "CINCIN",
        detailType: d.detailType || null,
        location: loc,
        in_display: loc === "barang-display",
        in_mutasi: false,
        lastUpdated: firebaseCtx.admin.firestore.FieldValue.serverTimestamp(),
      });
      seeded++;
    });
    if (seeded > 0) {
      await batch.commit();
      console.log(`[CANARY SEED] ${seeded} barcode sample ditulis ke floors/${opts.targetFloor}/barcodes.`);
      snap = await targetDbFloor.collection("barcodes").select("location", "category", "detailType", "lastUpdated").get();
    }
  }

  const activeMap = new Map();
  snap.forEach((docSnap) => {
    const d = docSnap.data() || {};
    const loc = String(d.location || "").trim();
    if (!loc || INACTIVE_LOCATIONS.has(loc)) return;
    const bc = docSnap.id.trim().toUpperCase();
    activeMap.set(bc, {
      location: loc,
      category: String(d.category || "").trim().toUpperCase(),
      detailType: d.detailType || null,
      updatedSec: toEpochSeconds(d.lastUpdated),
    });
  });

  if (opts.limit > 0 && activeMap.size > opts.limit) {
    const sliced = new Map();
    for (const [k, v] of activeMap.entries()) {
      sliced.set(k, v);
      if (sliced.size >= opts.limit) break;
    }
    return sliced;
  }
  return activeMap;
}

async function runDryRunSample(conn, state, stateFile, opts) {
  const limit = Math.max(1, Math.floor(opts.limit > 0 ? opts.limit : 100));
  console.log(`[DRY-RUN] Mengambil ${limit} item terbaru dari MySQL ${opts.sourceFloor} (0 request Firebase)...`);
  const [rows] = await conn.execute(`${MASTER_COLUMNS} ORDER BY \`Primary\` DESC LIMIT ${limit}`);

  const dedup = pickLatestByBarcode(rows);
  const itemsList = [...dedup.map.values()];
  if (dedup.maxPrimary > state.lastPrimary) state.lastPrimary = dedup.maxPrimary;

  const { updatedItems, webpStats } = await processItemsBatch(itemsList, state, opts, null);
  Object.assign(state.items, updatedItems);

  const avgKb = webpStats.count > 0 ? (webpStats.totalBytes / webpStats.count / 1024).toFixed(1) : "0.0";
  console.log(`[DRY-RUN] Item diproses: ${Object.keys(updatedItems).length} | Foto WebP: ${webpStats.count} (rata-rata ${avgKb} KB)`);

  // Bangun loc-base simulasi untuk preview UI offline (fase 2.2)
  const dryLocMap = {};
  const sampleLocs = ["brankas", "barang-display", "posting"];
  const nowSec = Math.floor(Date.now() / 1000);
  let idx = 0;
  for (const bc of Object.keys(state.items)) {
    const cat = guessCategoryFromBarcode(bc, opts.targetFloor);
    dryLocMap[bc] = [sampleLocs[idx % sampleLocs.length], cat, null, nowSec];
    idx++;
  }

  await uploadDetailsBase(opts, state, null, dryLocMap);
  saveStateAtomic(stateFile, state);
}

function guessCategoryFromBarcode(code, floorId = "") {
  const bc = String(code || "").toUpperCase();
  if (bc.startsWith("HL") || bc.startsWith("Z") || bc.startsWith("V")) {
    return String(floorId || "").toUpperCase() === "L2" ? "HALA" : "HALA & SDW";
  }
  if (bc.startsWith("KL")) return "KENDARI & EMAS BALI";
  if (bc.startsWith("BL") || bc.startsWith("B")) return "BERLIAN";
  const prefixMap = {
    C: "CINCIN",
    K: "KALUNG",
    L: "LIONTIN",
    A: "ANTING",
    G: "GELANG",
    S: "GIWANG",
  };
  return prefixMap[bc.charAt(0)] || "CINCIN";
}

async function writeCatalogDeltas(opts, updatedItems, firebaseCtx) {
  const entries = Object.entries(updatedItems);
  if (entries.length === 0 || opts.dryRun) return;

  const colRef = firebaseCtx.db.collection("floors").doc(opts.targetFloor).collection("catalogDeltas");
  for (let i = 0; i < entries.length; i += 500) {
    const chunk = entries.slice(i, i + 500);
    const itemsObj = {};
    for (const [bc, entry] of chunk) {
      itemsObj[bc] = {
        ...entry.d,
        pv: entry.pv || 0,
        pt: entry.pt || "",
      };
    }
    await colRef.doc().set({
      floorId: opts.targetFloor,
      createdAt: firebaseCtx.admin.firestore.FieldValue.serverTimestamp(),
      count: chunk.length,
      items: itemsObj,
    });
  }
}

async function runBackfill(conn, state, stateFile, opts, firebaseCtx) {
  const startedAt = Date.now();
  const activeEntries = await fetchActiveBarcodesFromFirestore(opts, firebaseCtx);
  console.log(`[BACKFILL] Ditemukan ${activeEntries.size} barcode aktif di floors/${opts.targetFloor}/barcodes.`);

  const barcodes = [...activeEntries.keys()];
  const { map, maxPrimary } = await fetchMasterRowsForBarcodes(conn, barcodes);
  console.log(`[BACKFILL] Cocok dengan MySQL tblmasterbarang2: ${map.size} item.`);

  const rowsList = [...map.values()];
  let totalUpdated = 0;
  let totalWebp = 0;
  let totalWebpBytes = 0;

  for (let i = 0; i < rowsList.length; i += 500) {
    const chunk = rowsList.slice(i, i + 500);
    const { updatedItems, webpStats } = await processItemsBatch(chunk, state, opts, firebaseCtx);
    const count = Object.keys(updatedItems).length;
    if (count > 0) {
      Object.assign(state.items, updatedItems);
      saveStateAtomic(stateFile, state);
      totalUpdated += count;
    }
    totalWebp += webpStats.count;
    totalWebpBytes += webpStats.totalBytes;
    console.log(`[BACKFILL PROGRESS] ${Math.min(i + 500, rowsList.length)}/${rowsList.length} diproses (berubah: ${totalUpdated})...`);
  }

  if (maxPrimary > state.lastPrimary) state.lastPrimary = maxPrimary;
  if (!state.lastWebScanAt) state.lastWebScanAt = startedAt;
  if (!opts.limit) {
    const pruned = pruneInactiveStateItems(state, new Set(activeEntries.keys()));
    if (pruned > 0) {
      console.log(`[PRUNE] Menghapus ${pruned} item non-aktif dari catalog_state_${opts.targetFloor}.json.`);
    }
  }
  saveStateAtomic(stateFile, state);

  await ensureLocBaseInitialized(opts, activeEntries, firebaseCtx);
  await uploadDetailsBase(opts, state, firebaseCtx);
  saveStateAtomic(stateFile, state);

  const avgKb = totalWebp > 0 ? (totalWebpBytes / totalWebp / 1024).toFixed(1) : "0.0";
  console.log(`[BACKFILL SELESAI] Diupdate: ${totalUpdated}, WebP baru: ${totalWebp} (rata-rata ${avgKb} KB).`);
}

/**
 * Paginate active Firestore barcodes updated since sinceMs in ascending lastUpdated order.
 */
async function fetchWebUpdatedBarcodes({ db, targetFloor, sinceMs, stateItems = {}, Timestamp, pageSize = 500 }) {
  const barcodesCol = db.collection("floors").doc(targetFloor).collection("barcodes");
  const sinceTs = Timestamp.fromMillis(sinceMs);
  const seen = new Set();
  const missingDetailBarcodes = [];
  let maxWebUpdatedMs = sinceMs;
  let cursorDoc = null;

  while (true) {
    let q = barcodesCol
      .where("lastUpdated", ">", sinceTs)
      .orderBy("lastUpdated", "asc")
      .select("location", "lastUpdated")
      .limit(pageSize);
    if (cursorDoc) {
      q = q.startAfter(cursorDoc);
    }
    const snap = await q.get();
    if (snap.empty) break;

    snap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const luMs = d.lastUpdated && typeof d.lastUpdated.toMillis === "function" ? d.lastUpdated.toMillis() : 0;
      if (luMs > maxWebUpdatedMs) maxWebUpdatedMs = luMs;
      const loc = String(d.location || "").trim().toLowerCase();
      const bc = docSnap.id.trim().toUpperCase();
      if (loc && !INACTIVE_LOCATIONS.has(loc) && !stateItems[bc] && !seen.has(bc)) {
        seen.add(bc);
        missingDetailBarcodes.push(bc);
      }
    });

    if (snap.size < pageSize) break;
    cursorDoc = snap.docs[snap.docs.length - 1];
  }

  return { missingDetailBarcodes, maxWebUpdatedMs };
}

async function runIncrementalCycle(conn, state, stateFile, opts, firebaseCtx) {
  const newRowsByBarcode = new Map();
  let candidateMaxPrimary = state.lastPrimary;

  // 1. Cek baris baru di MySQL (Primary > lastPrimary)
  const [mysqlNewRows] = await conn.execute(
    `${MASTER_COLUMNS} WHERE \`Primary\` > ? ORDER BY \`Primary\` ASC LIMIT 500`,
    [state.lastPrimary]
  );

  if (mysqlNewRows.length > 0) {
    const parsedNew = mysqlNewRows.map(normalizeMasterRow).filter((r) => r.barcode && GOLD_PREFIX_REGEX.test(r.barcode));
    const uniqueBarcodes = [...new Set(parsedNew.map((r) => r.barcode))];

    if (uniqueBarcodes.length > 0) {
      const refs = uniqueBarcodes.map((bc) =>
        firebaseCtx.db.collection("floors").doc(opts.targetFloor).collection("barcodes").doc(bc)
      );
      const snaps = await firebaseCtx.db.getAll(...refs);
      const activeInWeb = new Set();
      snaps.forEach((snap, idx) => {
        if (!snap.exists) return;
        const loc = String(snap.data()?.location || "").trim().toLowerCase();
        if (loc && !INACTIVE_LOCATIONS.has(loc)) {
          activeInWeb.add(uniqueBarcodes[idx]);
        }
      });

      for (const r of parsedNew) {
        if (activeInWeb.has(r.barcode)) {
          const prev = newRowsByBarcode.get(r.barcode);
          if (!prev || r.pr >= prev.pr) newRowsByBarcode.set(r.barcode, r);
        }
      }
    }

    for (const row of mysqlNewRows) {
      const pr = Number(row["Primary"]) || 0;
      if (pr > candidateMaxPrimary) candidateMaxPrimary = pr;
    }
  }

  // 2. Cek barcode baru discan/import di web secara terurut & terpaginasi agar tidak terlewat saat bulk import
  const webScanSince = state.lastWebScanAt || Date.now() - 24 * 60 * 60 * 1000;
  const { missingDetailBarcodes: webMissing, maxWebUpdatedMs } = await fetchWebUpdatedBarcodes({
    db: firebaseCtx.db,
    targetFloor: opts.targetFloor,
    sinceMs: webScanSince,
    stateItems: state.items,
    Timestamp: firebaseCtx.admin.firestore.Timestamp,
  });
  const missingDetailBarcodes = webMissing.filter((bc) => !newRowsByBarcode.has(bc));

  if (missingDetailBarcodes.length > 0) {
    const { map } = await fetchMasterRowsForBarcodes(conn, missingDetailBarcodes);
    for (const [bc, norm] of map.entries()) {
      newRowsByBarcode.set(bc, norm);
    }
  }

  const batchList = [...newRowsByBarcode.values()];
  if (batchList.length === 0) {
    let dirtyState = false;
    if (candidateMaxPrimary > state.lastPrimary) {
      state.lastPrimary = candidateMaxPrimary;
      dirtyState = true;
    }
    if (maxWebUpdatedMs > state.lastWebScanAt) {
      state.lastWebScanAt = maxWebUpdatedMs;
      dirtyState = true;
    }
    if (dirtyState) saveStateAtomic(stateFile, state);
    console.log("[INCREMENTAL] 0 perubahan baru (Zero-Change Suppression).");
    return 0;
  }

  let updatedCount = 0;
  const failedItems = [];
  for (let i = 0; i < batchList.length; i += 500) {
    const chunk = batchList.slice(i, i + 500);
    const { updatedItems, failedItems: chunkFailed } = await processItemsBatch(chunk, state, opts, firebaseCtx);
    const count = Object.keys(updatedItems).length;
    if (count > 0) {
      await writeCatalogDeltas(opts, updatedItems, firebaseCtx);
      Object.assign(state.items, updatedItems);
      saveStateAtomic(stateFile, state);
      updatedCount += count;
    }
    if (chunkFailed.length > 0) {
      failedItems.push(...chunkFailed);
    }
  }

  if (failedItems.length === 0) {
    state.lastPrimary = Math.max(state.lastPrimary, candidateMaxPrimary);
    state.lastWebScanAt = Math.max(state.lastWebScanAt, maxWebUpdatedMs);
  } else {
    const minFailedPr = Math.min(...failedItems.map((f) => f.pr).filter((n) => n > 0));
    if (Number.isFinite(minFailedPr) && minFailedPr - 1 > state.lastPrimary) {
      state.lastPrimary = minFailedPr - 1;
    }
    console.warn(`[INCREMENTAL WARN] ${failedItems.length} item gagal diproses, watermark ditahan di ${state.lastPrimary}.`);
  }

  saveStateAtomic(stateFile, state);
  console.log(`[INCREMENTAL] Selesai: ${updatedCount} item di-sync ke catalogDeltas.`);
  return updatedCount;
}

async function runEditDetector(conn, state, stateFile, opts, firebaseCtx) {
  const entries = Object.entries(state.items);
  if (entries.length === 0) return 0;

  const pathOpts = buildPhotoPathOpts(opts);
  const limitEntries = opts.limit > 0 ? entries.slice(0, opts.limit) : entries;
  const primaryIds = [...new Set(limitEntries.map(([, v]) => v.pr).filter((pr) => pr > 0))];
  const editedRows = [];

  for (let i = 0; i < primaryIds.length; i += 500) {
    const chunk = primaryIds.slice(i, i + 500);
    const placeholders = chunk.map(() => "?").join(",");
    const [rows] = await conn.execute(`${MASTER_COLUMNS} WHERE \`Primary\` IN (${placeholders})`, chunk);

    await runPool(rows, Math.max(opts.concurrency || 8, 8), async (row) => {
      const norm = normalizeMasterRow(row);
      const prev = state.items[norm.barcode];
      if (!prev) return;
      const hash = computeItemHash(norm);
      const photoFile = await resolvePhotoFile(norm.alamatFoto, pathOpts);
      const photoChanged =
        Boolean(photoFile) && (prev.pv === 0 || prev.fm !== photoFile.mtimeMs || prev.fs !== photoFile.size);
      const photoCleared = !photoFile && prev.pv > 0;
      if (prev.h !== hash || photoChanged || photoCleared) {
        editedRows.push(norm);
      }
    });
  }

  if (editedRows.length === 0) {
    console.log("[EDIT DETECTOR] 0 perubahan terdeteksi (Zero-Change Suppression).");
    return 0;
  }

  const { updatedItems } = await processItemsBatch(editedRows, state, opts, firebaseCtx);
  const count = Object.keys(updatedItems).length;
  if (count > 0) {
    await writeCatalogDeltas(opts, updatedItems, firebaseCtx);
    Object.assign(state.items, updatedItems);
    saveStateAtomic(stateFile, state);
  }
  console.log(`[EDIT DETECTOR] ${count} item edit terdeteksi & dikirim ke catalogDeltas.`);
  return count;
}

async function collectInactiveBarcodesByMonth(floorRef, limitCount = 0) {
  const byMonth = new Map();
  const seen = new Set();
  const pageSize = 2000;
  const fallbackMonth = getWitaParts(new Date()).monthStr;

  const queries = [
    () => floorRef.collection("barcodes").where("location", "in", ["laku", "mutasi"]).select("lastUpdated"),
    () => floorRef.collection("barcodesHistory").select("lastUpdated"),
  ];

  for (const buildBaseQuery of queries) {
    let cursor = null;
    while (true) {
      let q = buildBaseQuery().limit(pageSize);
      if (cursor) q = q.startAfter(cursor);
      const snap = await q.get();
      if (snap.empty) break;

      for (const docSnap of snap.docs) {
        const bc = docSnap.id.trim().toUpperCase();
        if (!bc || seen.has(bc)) continue;
        seen.add(bc);
        const d = docSnap.data() || {};
        const luMs = toMillisSafe(d.lastUpdated);
        const monthStr = luMs > 0 ? getWitaParts(new Date(luMs)).monthStr : fallbackMonth;
        if (!byMonth.has(monthStr)) byMonth.set(monthStr, []);
        byMonth.get(monthStr).push(bc);
        if (limitCount > 0 && seen.size >= limitCount) {
          return { byMonth, totalFound: seen.size };
        }
      }

      if (snap.size < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
  }
  return { byMonth, totalFound: seen.size };
}

async function runBackfillArchive(conn, state, opts, firebaseCtx, { stateDir = "" } = {}) {
  const floorRef = firebaseCtx.db.collection("floors").doc(opts.targetFloor);
  const { byMonth, totalFound } = await collectInactiveBarcodesByMonth(floorRef, opts.limit);
  console.log(`[BACKFILL ARCHIVE] Ditemukan ${totalFound} barcode laku/mutasi/arsip across ${byMonth.size} bulan.`);

  const missingBarcodes = [];
  const monthOfBarcode = new Map();
  for (const [monthStr, list] of byMonth.entries()) {
    const archiveFile = getArchiveStateFilePath(opts.targetFloor, monthStr, { dryRun: opts.dryRun, stateDir });
    const archiveState = loadArchiveState(archiveFile, opts.targetFloor, monthStr);
    for (const bc of list) {
      if (state.items?.[bc] || archiveState.items?.[bc]) continue;
      missingBarcodes.push(bc);
      monthOfBarcode.set(bc, monthStr);
    }
  }

  if (missingBarcodes.length === 0) {
    console.log("[BACKFILL ARCHIVE] Semua item arsip sudah sinkron (0 item baru).");
    return { totalFound, missingCount: 0, uploadedMonths: [] };
  }

  console.log(`[BACKFILL ARCHIVE] Menarik metadata teks untuk ${missingBarcodes.length} item dari MySQL (tanpa WebP)...`);
  const { map } = await fetchMasterRowsForBarcodes(conn, missingBarcodes);
  console.log(`[BACKFILL ARCHIVE] Cocok dengan MySQL tblmasterbarang2: ${map.size} item.`);

  const prunedByMonth = {};
  for (const [bc, norm] of map.entries()) {
    const monthStr = monthOfBarcode.get(bc) || getWitaParts(new Date()).monthStr;
    if (!prunedByMonth[monthStr]) prunedByMonth[monthStr] = {};
    prunedByMonth[monthStr][bc] = norm;
  }

  const res = await syncArchiveShards({ opts, prunedByMonth, firebaseCtx, stateDir });
  console.log(`[BACKFILL ARCHIVE SELESAI] Shard diunggah: ${res.uploadedMonths.length} bulan.`);
  return { totalFound, missingCount: missingBarcodes.length, matchedCount: map.size, ...res };
}

async function cleanupTestFloor(opts, firebaseCtx) {
  if (!opts.targetFloor.startsWith("TEST_")) {
    throw new Error(`--cleanup-test hanya diizinkan untuk floor uji TEST_* (diterima: ${opts.targetFloor}).`);
  }

  console.log(`[CLEANUP TEST] Membersihkan data uji floors/${opts.targetFloor}...`);
  const floorRef = firebaseCtx.db.collection("floors").doc(opts.targetFloor);
  const subcollections = [
    "barcodes",
    "barcodesHistory",
    "catalogDeltas",
    "meta",
    "stocks",
    "settings",
    "barcodeMutationLogs",
    "desktopSyncLogs",
    "barcodeDiscrepancies",
    "dailyStockLogs",
    "syncDailyStats",
  ];

  for (const colName of subcollections) {
    while (true) {
      const snap = await floorRef.collection(colName).limit(400).get();
      if (snap.empty) break;
      const batch = firebaseCtx.db.batch();
      snap.forEach((doc) => batch.delete(doc.ref));
      await batch.commit();
    }
  }
  await floorRef.delete().catch(() => {});

  try {
    await firebaseCtx.bucket.deleteFiles({ prefix: `floors/${opts.targetFloor}/`, force: true });
  } catch (err) {
    console.warn(`[CLEANUP WARN] Hapus file Storage prefix floors/${opts.targetFloor}/:`, err.message);
  }

  const stateDir = resolveStateDir();
  const stateFile = getStateFilePath(opts.targetFloor);
  if (fs.existsSync(stateFile)) fs.unlinkSync(stateFile);
  const archivePrefix = `catalog_archive_state_${opts.targetFloor}_`;
  if (fs.existsSync(stateDir)) {
    for (const fname of fs.readdirSync(stateDir)) {
      if (fname.startsWith(archivePrefix) && fname.endsWith(".json")) {
        fs.unlinkSync(path.join(stateDir, fname));
      }
    }
  }
  console.log(`[CLEANUP TEST] Selesai membersihkan floors/${opts.targetFloor}.`);
}

async function maybeCompactCatalogSnapshots(opts, state, stateFile, firebaseCtx, { detailsRebuilt = false } = {}) {
  const floorRef = firebaseCtx.db.collection("floors").doc(opts.targetFloor);
  const metaSnap = await floorRef.collection("meta").doc("catalogIndex").get();
  if (!metaSnap.exists) return;

  const metaData = metaSnap.data() || {};
  if (metaData.locAt && metaData.locVersion) {
    const locDeltaSnap = await floorRef.collection("barcodes").where("lastUpdated", ">", metaData.locAt).count().get();
    const pendingLocDeltas = Number(locDeltaSnap.data()?.count || 0);
    const pendingDeletes = Object.keys(metaData.recentDeleted || {}).length;
    if (pendingLocDeltas >= LOC_BASE_DELTA_THRESHOLD || pendingDeletes >= 20) {
      const refreshRes = await refreshLocBaseSnapshot({
        admin: firebaseCtx.admin,
        db: firebaseCtx.db,
        bucket: firebaseCtx.bucket,
        floorId: opts.targetFloor,
      });
      if (refreshRes?.updated) {
        console.log(
          `[LOC COMPACT] loc-base.json.gz diperbarui lebih awal (${refreshRes.deltaApplied} delta, ${refreshRes.recentDeletedApplied} deleted).`
        );
      }
    }
  }

  if (!detailsRebuilt && metaData.detailsAt) {
    const detailsDeltaSnap = await floorRef
      .collection("catalogDeltas")
      .where("createdAt", ">", metaData.detailsAt)
      .count()
      .get();
    const pendingDeltaDocs = Number(detailsDeltaSnap.data()?.count || 0);
    if (pendingDeltaDocs >= DETAILS_DELTA_DOC_THRESHOLD) {
      console.log(`[BASE COMPACT] ${pendingDeltaDocs} catalogDeltas menumpuk, membangun ulang details-base lebih awal...`);
      await uploadDetailsBase(opts, state, firebaseCtx);
      saveStateAtomic(stateFile, state);
    }
  }
}

async function executeSingleCycle(opts, { includeEditCheck = false } = {}) {
  let conn;
  try {
    const firebaseCtx = opts.dryRun ? null : initFirebaseAdmin();
    if (opts.cleanupTest) {
      await cleanupTestFloor(opts, firebaseCtx);
      return;
    }

    conn = await createDbConnection(opts.sourceFloor);
    console.log(`[DB] Terhubung ke MySQL (${opts.sourceFloor} -> target ${opts.targetFloor}).`);

    if (opts.auditParser) {
      await runAuditParser(conn, opts);
      return;
    }

    const stateFile = getStateFilePath(opts.targetFloor, opts.dryRun);
    const state = loadState(stateFile, opts.targetFloor);

    if (opts.dryRun) {
      await runDryRunSample(conn, state, stateFile, opts);
      return;
    }

    if (opts.backfill) {
      await runBackfill(conn, state, stateFile, opts, firebaseCtx);
      return;
    }

    if (opts.backfillArchive) {
      await runBackfillArchive(conn, state, opts, firebaseCtx);
      return;
    }

    await runIncrementalCycle(conn, state, stateFile, opts, firebaseCtx);

    if (includeEditCheck || opts.checkEdits) {
      await runEditDetector(conn, state, stateFile, opts, firebaseCtx);
    }

    const wita = getWitaParts(new Date());
    const pastDailyRebuild =
      wita.hour > DAILY_REBUILD_WITA_HOUR ||
      (wita.hour === DAILY_REBUILD_WITA_HOUR && wita.minute >= DAILY_REBUILD_WITA_MINUTE);

    let detailsRebuilt = false;
    if (
      opts.rebuildBase ||
      (pastDailyRebuild && state.lastBaseRebuildDate !== wita.dateStr && Object.keys(state.items).length > 0)
    ) {
      if (!opts.limit) {
        const activeBarcodeSet = await fetchActiveBarcodeSetForPrune(opts, firebaseCtx);
        const prunedEntries = {};
        const pruned = pruneInactiveStateItems(state, activeBarcodeSet, prunedEntries);
        if (pruned > 0) {
          console.log(`[PRUNE] Memindahkan ${pruned} item non-aktif dari catalog_state_${opts.targetFloor}.json ke arsip bulanan.`);
        }
        const pruneMonth = getWitaParts(new Date(Date.now() - 4 * 60 * 60 * 1000)).monthStr;
        await syncArchiveShards({
          opts,
          prunedByMonth: { [pruneMonth]: prunedEntries },
          activeBarcodeSet,
          firebaseCtx,
        });
      }
      await uploadDetailsBase(opts, state, firebaseCtx);
      saveStateAtomic(stateFile, state);
      detailsRebuilt = true;
    }

    if (!opts.limit && Object.keys(state.items).length > 0) {
      await maybeCompactCatalogSnapshots(opts, state, stateFile, firebaseCtx, { detailsRebuilt });
    }
  } finally {
    if (conn) {
      await conn.end().catch(() => {});
    }
  }
}

async function main() {
  loadLocalEnv();
  const opts = parseCliArgs();

  if (opts.targetFloor !== opts.sourceFloor && !opts.targetFloor.startsWith("TEST_")) {
    throw new Error(`--target-floor berbeda dari lantai sumber wajib diawali TEST_ (diterima: ${opts.targetFloor}).`);
  }

  if (opts.once || opts.dryRun || opts.auditParser || opts.cleanupTest || opts.rebuildBase || opts.backfill || opts.backfillArchive) {
    await executeSingleCycle(opts, { includeEditCheck: opts.checkEdits || opts.once });
    return;
  }

  console.log(`[DAEMON] Memulai layanan katalog ${opts.sourceFloor} -> ${opts.targetFloor} (inc 5m, edit 2h, rebuild 02:30 WITA).`);
  let isBusy = false;
  let lastEditCheckAt = 0;

  const tick = async () => {
    if (isBusy) return;
    isBusy = true;
    try {
      const needEditCheck = Date.now() - lastEditCheckAt >= EDIT_SCAN_INTERVAL_MS;
      await executeSingleCycle(opts, { includeEditCheck: needEditCheck });
      if (needEditCheck) lastEditCheckAt = Date.now();
    } catch (err) {
      console.error("[DAEMON ERROR]", err.message);
    } finally {
      isBusy = false;
    }
  };

  await tick();
  const timer = setInterval(tick, INCREMENTAL_INTERVAL_MS);
  const shutdown = () => {
    clearInterval(timer);
    console.log("[DAEMON] Menghentikan worker katalog...");
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

if (require.main === module) {
  main().catch((err) => {
    console.error("[FATAL]", err.message);
    process.exit(1);
  });
}

module.exports = {
  resolveStateDir,
  extractSize,
  normalizeMasterRow,
  computeItemHash,
  extractRelativePhotoTail,
  getExistingLocalPhotoDirs,
  buildPhotoCandidatePaths,
  resolvePhotoFile,
  EDIT_SCAN_INTERVAL_MS,
  parseCliArgs,
  buildBaseIndexPayload,
  getWitaParts,
  pruneInactiveStateItems,
  fetchWebUpdatedBarcodes,
  loadLocBaseWithDelta,
  refreshLocBaseSnapshot,
  toArchiveItemRecord,
  computeArchiveDigest,
  buildArchiveShardPayload,
  syncArchiveShards,
  runBackfillArchive,
  deleteDocRefsInSmallBatches,
};
