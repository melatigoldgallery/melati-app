import { ref } from "vue";
import { collection, doc, getDoc, getDocs, orderBy, query, Timestamp, where } from "firebase/firestore";
import { db } from "@/config/firebase";
import { normalizeFloorId } from "@/config/floor-config";
import {
  applyRecentDeletedToMaps,
  buildCatalogItems,
  buildStorageDownloadUrl,
  canonicalizeLocation,
  collectArchiveCandidateMonths,
  countBarcodesByLocAndCat,
  countBarcodeDetailsByLocAndCat,
  filterBarcodesFromLocsMap,
  getBarcodePhotoUrl,
  getCatalogFilterOptions,
  INACTIVE_LOCATIONS,
  isActiveLocation,
  isStockStampSynced,
  normalizeDetailRecord,
  resolveCatalogSyncPlan,
  resolveSyncedLastCheckedAt,
  searchCatalogItems,
  toMillisSafe,
} from "@/utils/catalog-search";

const IDB_NAME = "melati_catalog_cache_v1";
const IDB_VERSION = 2;
const IDB_STORE = "floors";
const IDB_ARCHIVE_STORE = "archives";
const SYNC_COOLDOWN_MS = 5 * 60 * 1000;

export const catalogRevision = ref(0);
const syncMetaRevision = ref(0);

const memoryCache = new Map();
const archiveMemoryCache = new Map();
const lastMetaCache = new Map();
const ackedStockStamps = new Map();
const inFlightSyncs = new Map();
const inFlightArchiveSyncs = new Map();
const activeItemsCache = new Map();
const cachedOptionsByItems = new WeakMap();

function getStorageBucket() {
  return String(import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || "").trim();
}

export function isDryRunCatalogMode() {
  if (!import.meta.env.DEV || typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  const queryMode = params.get("catalogMode");
  if (queryMode === "reset" || queryMode === "cloud") {
    sessionStorage.removeItem("melati-catalog-source");
    localStorage.removeItem("melati-catalog-source");
    return false;
  }
  if (queryMode === "dry-run") {
    sessionStorage.setItem("melati-catalog-source", "dry-run");
    return true;
  }
  return (
    sessionStorage.getItem("melati-catalog-source") === "dry-run" ||
    localStorage.getItem("melati-catalog-source") === "dry-run"
  );
}

export function resolveCatalogFloor(requestedFloor = "") {
  if (import.meta.env.DEV && typeof window !== "undefined") {
    const params = new URLSearchParams(window.location.search);
    const queryFloor = String(params.get("catalogFloor") || "").trim().toUpperCase();
    if (queryFloor === "RESET") {
      sessionStorage.removeItem("melati-catalog-floor-override");
      localStorage.removeItem("melati-catalog-floor-override");
    } else if (/^(L[12]|TEST_[A-Z0-9_]+)$/.test(queryFloor)) {
      sessionStorage.setItem("melati-catalog-floor-override", queryFloor);
      return queryFloor;
    }

    const stored = String(
      sessionStorage.getItem("melati-catalog-floor-override") ||
        localStorage.getItem("melati-catalog-floor-override") ||
        ""
    )
      .trim()
      .toUpperCase();
    if (/^(L[12]|TEST_[A-Z0-9_]+)$/.test(stored)) {
      return stored;
    }
  }
  return normalizeFloorId(requestedFloor, "L1");
}

function getDryRunBaseUrl(floorId) {
  return `/__catalog_dry_run/${encodeURIComponent(floorId)}`;
}

function openCatalogDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: "floorId" });
        }
        if (!database.objectStoreNames.contains(IDB_ARCHIVE_STORE)) {
          database.createObjectStore(IDB_ARCHIVE_STORE, { keyPath: "shardKey" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbRecord(storeName, key) {
  const database = await openCatalogDb();
  if (!database || !database.objectStoreNames.contains(storeName)) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(storeName, "readonly");
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbRecord(storeName, record) {
  const database = await openCatalogDb();
  if (!database || !database.objectStoreNames.contains(storeName)) return;
  await new Promise((resolve) => {
    try {
      const tx = database.transaction(storeName, "readwrite");
      tx.objectStore(storeName).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

const readIdbFloorState = (floorId) => readIdbRecord(IDB_STORE, floorId);
const writeIdbFloorState = (record) => writeIdbRecord(IDB_STORE, record);
const readIdbArchiveShard = (shardKey) => readIdbRecord(IDB_ARCHIVE_STORE, shardKey);
const writeIdbArchiveShard = (record) => writeIdbRecord(IDB_ARCHIVE_STORE, record);

async function fetchGzipJson(url) {
  const resp = await fetch(url);
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} saat mengunduh index katalog`);
  }
  const buf = await resp.arrayBuffer();
  const bytes = new Uint8Array(buf);
  const isGzip = bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b;

  if (isGzip && typeof DecompressionStream !== "undefined") {
    const decompressedStream = new Response(bytes).body.pipeThrough(new DecompressionStream("gzip"));
    return new Response(decompressedStream).json();
  }
  return JSON.parse(new TextDecoder("utf-8").decode(bytes));
}

function createEmptyFloorState(floorId) {
  return {
    floorId,
    detailsVersion: "",
    locVersion: "",
    locAtMs: 0,
    lastDeltaAtMs: 0,
    lastBarcodesAtMs: 0,
    lastDeletedAtMs: 0,
    lastCheckedAt: 0,
    lastDetailsCheckedAt: 0,
    archiveShards: {},
    details: {},
    locs: {},
  };
}

function getCheckedStorageKey(effectiveFloor) {
  return `melati_catalog_checked_${isDryRunCatalogMode() ? "dry" : "cloud"}_${effectiveFloor}`;
}

function readStoredLastCheckedAt(effectiveFloor) {
  if (typeof localStorage === "undefined") return 0;
  try {
    const raw = Number(localStorage.getItem(getCheckedStorageKey(effectiveFloor)) || 0);
    return Number.isFinite(raw) && raw > 0 ? raw : 0;
  } catch {
    return 0;
  }
}

function writeStoredLastCheckedAt(effectiveFloor, ts) {
  if (typeof localStorage === "undefined" || !ts) return;
  try {
    localStorage.setItem(getCheckedStorageKey(effectiveFloor), String(ts));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

async function getOrLoadFloorState(effectiveFloor) {
  if (memoryCache.has(effectiveFloor)) {
    return memoryCache.get(effectiveFloor);
  }
  const fromIdb = await readIdbFloorState(effectiveFloor);
  if (fromIdb && typeof fromIdb === "object") {
    const resolvedCheckedAt = resolveSyncedLastCheckedAt(fromIdb, readStoredLastCheckedAt(effectiveFloor));
    const normalized = {
      ...createEmptyFloorState(effectiveFloor),
      ...fromIdb,
      lastCheckedAt: resolvedCheckedAt,
      lastDetailsCheckedAt: Number(fromIdb.lastDetailsCheckedAt) || (fromIdb.detailsVersion ? resolvedCheckedAt : 0),
      archiveShards: fromIdb.archiveShards || {},
      details: fromIdb.details || {},
      locs: fromIdb.locs || {},
    };
    memoryCache.set(effectiveFloor, normalized);
    if (Object.keys(normalized.archiveShards).length > 0 && !lastMetaCache.has(effectiveFloor)) {
      lastMetaCache.set(effectiveFloor, { archiveShards: normalized.archiveShards });
    }
    catalogRevision.value++;
    syncMetaRevision.value++;
    return normalized;
  }
  const empty = createEmptyFloorState(effectiveFloor);
  memoryCache.set(effectiveFloor, empty);
  return empty;
}

async function finalizeFloorSync(effectiveFloor, state, { syncDetails = true, prevDetailsCheckedAt = 0, changed = false } = {}) {
  const now = Date.now();
  state.lastCheckedAt = now;
  if (syncDetails) state.lastDetailsCheckedAt = now;
  memoryCache.set(effectiveFloor, state);
  if (state.detailsVersion || state.locVersion) {
    writeStoredLastCheckedAt(effectiveFloor, state.lastCheckedAt);
  }
  if (changed || (syncDetails && !prevDetailsCheckedAt && (state.detailsVersion || state.locVersion))) {
    await writeIdbFloorState(state);
    if (changed) catalogRevision.value++;
  }
  syncMetaRevision.value++;
  return state;
}

async function syncDryRunFloor(effectiveFloor, state, { syncDetails = true } = {}) {
  const baseUrl = getDryRunBaseUrl(effectiveFloor);
  const metaResp = await fetch(`${baseUrl}/meta.json?t=${Date.now()}`);
  if (!metaResp.ok) {
    throw new Error(`Dry-run meta tidak ditemukan di ${baseUrl}/meta.json. Jalankan sync-catalog-details.cjs --dry-run dulu.`);
  }
  const meta = await metaResp.json();
  lastMetaCache.set(effectiveFloor, meta);
  const prevDetailsCheckedAt = state.lastDetailsCheckedAt || 0;
  let changed = false;

  if (syncDetails && meta.detailsVersion && meta.detailsVersion !== state.detailsVersion) {
    const detailsPayload = await fetchGzipJson(`${baseUrl}/details-base.json.gz?v=${encodeURIComponent(meta.detailsVersion)}`);
    state.details = detailsPayload?.items || {};
    state.detailsVersion = meta.detailsVersion;
    state.lastDeltaAtMs = meta.detailsAtMs || detailsPayload?.generatedAt || Date.now();
    changed = true;
  }

  if (meta.locVersion && meta.locVersion !== state.locVersion) {
    const locPayload = await fetchGzipJson(`${baseUrl}/loc-base.json.gz?v=${encodeURIComponent(meta.locVersion)}`);
    state.locs = locPayload?.items || {};
    state.locVersion = meta.locVersion;
    state.locAtMs = meta.locAtMs || locPayload?.generatedAt || Date.now();
    state.lastBarcodesAtMs = state.locAtMs;
    state.lastDeletedAtMs = state.locAtMs;
    changed = true;
  }

  if (meta.archiveShards && JSON.stringify(meta.archiveShards) !== JSON.stringify(state.archiveShards || {})) {
    state.archiveShards = meta.archiveShards;
    changed = true;
  }

  return finalizeFloorSync(effectiveFloor, state, { syncDetails, prevDetailsCheckedAt, changed });
}

async function syncCloudFloor(effectiveFloor, state, { syncDetails = true } = {}) {
  const bucket = getStorageBucket();
  const prevDetailsCheckedAt = state.lastDetailsCheckedAt || 0;
  const metaSnap = await getDoc(doc(db, "floors", effectiveFloor, "meta", "catalogIndex"));

  if (!metaSnap.exists()) {
    state.lastCheckedAt = Date.now();
    if (syncDetails) state.lastDetailsCheckedAt = state.lastCheckedAt;
    memoryCache.set(effectiveFloor, state);
    syncMetaRevision.value++;
    return state;
  }

  const meta = metaSnap.data() || {};
  lastMetaCache.set(effectiveFloor, meta);
  let changed = false;

  const nextArchiveShards = meta.archiveShards && typeof meta.archiveShards === "object" ? meta.archiveShards : {};
  if (JSON.stringify(nextArchiveShards) !== JSON.stringify(state.archiveShards || {})) {
    state.archiveShards = nextArchiveShards;
    changed = true;
  }

  if (syncDetails && meta.detailsVersion && meta.detailsVersion !== state.detailsVersion && meta.detailsPath && meta.detailsToken) {
    const url = buildStorageDownloadUrl(bucket, meta.detailsPath, meta.detailsToken, meta.detailsVersion);
    const payload = await fetchGzipJson(url);
    state.details = payload?.items || {};
    state.detailsVersion = meta.detailsVersion;
    state.lastDeltaAtMs = toMillisSafe(meta.detailsAt) || Number(payload?.generatedAt) || 0;
    changed = true;
  }

  if (meta.locVersion && meta.locVersion !== state.locVersion && meta.locPath && meta.locToken) {
    const url = buildStorageDownloadUrl(bucket, meta.locPath, meta.locToken, meta.locVersion);
    const payload = await fetchGzipJson(url);
    state.locs = payload?.items || {};
    state.locVersion = meta.locVersion;
    state.locAtMs = toMillisSafe(meta.locAt) || Number(payload?.generatedAt) || 0;
    state.lastBarcodesAtMs = state.locAtMs;
    state.lastDeletedAtMs = state.locAtMs;
    changed = true;
  }

  // Apply recentDeleted BEFORE barcode delta so permanently deleted items disappear immediately,
  // while items deleted and re-created afterward are restored by the delta query below.
  if (meta.recentDeleted && typeof meta.recentDeleted === "object") {
    const delSince = state.lastDeletedAtMs || state.locAtMs || 0;
    const { removedCount, maxDeletedMs } = applyRecentDeletedToMaps(state.locs, state.details, meta.recentDeleted, delSince);
    if (removedCount > 0) changed = true;
    if (maxDeletedMs > (state.lastDeletedAtMs || 0)) {
      state.lastDeletedAtMs = maxDeletedMs;
      changed = true;
    }
  }

  // Delta detail sejak details-base / delta terakhir
  if (syncDetails && state.lastDeltaAtMs > 0) {
    const qDeltas = query(
      collection(db, "floors", effectiveFloor, "catalogDeltas"),
      where("createdAt", ">", Timestamp.fromMillis(state.lastDeltaAtMs)),
      orderBy("createdAt", "asc")
    );
    const deltaSnap = await getDocs(qDeltas);
    let maxDeltaMs = state.lastDeltaAtMs;
    deltaSnap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      const createdMs = toMillisSafe(data.createdAt);
      if (createdMs > maxDeltaMs) maxDeltaMs = createdMs;
      if (data.items && typeof data.items === "object") {
        Object.assign(state.details, data.items);
        changed = true;
      }
    });
    if (maxDeltaMs > state.lastDeltaAtMs) {
      state.lastDeltaAtMs = maxDeltaMs;
      changed = true;
    }
  }

  // Delta lokasi dari koleksi barcodes sejak loc-base / delta terakhir
  if (state.lastBarcodesAtMs > 0) {
    const qBarcodes = query(
      collection(db, "floors", effectiveFloor, "barcodes"),
      where("lastUpdated", ">", Timestamp.fromMillis(state.lastBarcodesAtMs)),
      orderBy("lastUpdated", "asc")
    );
    const bcSnap = await getDocs(qBarcodes);
    let maxBcMs = state.lastBarcodesAtMs;
    bcSnap.forEach((docSnap) => {
      const d = docSnap.data() || {};
      const updatedMs = toMillisSafe(d.lastUpdated);
      if (updatedMs > maxBcMs) maxBcMs = updatedMs;
      const bc = docSnap.id.trim().toUpperCase();
      const loc = canonicalizeLocation(d.location || "");
      if (!loc) {
        if (state.locs[bc]) {
          delete state.locs[bc];
          changed = true;
        }
      } else {
        const updatedSec = updatedMs > 0 ? Math.floor(updatedMs / 1000) : 0;
        state.locs[bc] = [loc, String(d.category || "").trim().toUpperCase(), d.detailType || null, updatedSec];
        changed = true;
      }
    });
    if (maxBcMs > state.lastBarcodesAtMs) {
      state.lastBarcodesAtMs = maxBcMs;
      changed = true;
    }
  }

  return finalizeFloorSync(effectiveFloor, state, { syncDetails, prevDetailsCheckedAt, changed });
}

export function markCatalogLocDirty(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (state) {
    state.lastCheckedAt = 0;
  }
  for (const key of ackedStockStamps.keys()) {
    if (key.startsWith(`${effectiveFloor}:`)) {
      ackedStockStamps.delete(key);
    }
  }
}

function acknowledgeStockStamp(stampFullKey, stockStampValue) {
  if (!stampFullKey || !stockStampValue) return;
  if (ackedStockStamps.get(stampFullKey) !== stockStampValue) {
    ackedStockStamps.set(stampFullKey, stockStampValue);
    syncMetaRevision.value++;
  }
}

export function isCatalogStockStampSynced(floorId = "", stockStampKey = "", stockStampValue = "", expectedMinAtMs = 0) {
  syncMetaRevision.value;
  const effectiveFloor = resolveCatalogFloor(floorId);
  const stampFullKey = stockStampKey ? `${effectiveFloor}:${stockStampKey}` : "";
  const state = memoryCache.get(effectiveFloor);
  return isStockStampSynced({
    stampValue: stockStampValue,
    expectedMinAtMs,
    hasAckedKey: Boolean(stampFullKey && ackedStockStamps.has(stampFullKey)),
    ackedStampValue: stampFullKey ? ackedStockStamps.get(stampFullKey) || "" : "",
    lastBarcodesAtMs: state?.lastBarcodesAtMs || 0,
  });
}

export async function syncCatalogIndex(
  floorId = "",
  { force = false, expectedMinAtMs = 0, stockStampKey = "", stockStampValue = "", syncDetails = true } = {}
) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = await getOrLoadFloorState(effectiveFloor);

  const stampFullKey = stockStampKey ? `${effectiveFloor}:${stockStampKey}` : "";
  const alreadyAckedStamp = Boolean(stampFullKey && stockStampValue && ackedStockStamps.get(stampFullKey) === stockStampValue);
  const stampChanged = Boolean(stampFullKey && stockStampValue && ackedStockStamps.has(stampFullKey) && !alreadyAckedStamp);
  const needsEventSync =
    Boolean(expectedMinAtMs > 0 && !alreadyAckedStamp && (expectedMinAtMs > (state.lastBarcodesAtMs || 0) || stampChanged));

  const { shouldSync, effectiveSyncDetails } = resolveCatalogSyncPlan(state, {
    force,
    needsEventSync,
    syncDetails,
    cooldownMs: SYNC_COOLDOWN_MS,
  });

  if (!shouldSync) {
    acknowledgeStockStamp(stampFullKey, stockStampValue);
    return state;
  }

  if (inFlightSyncs.has(effectiveFloor)) {
    const pending = inFlightSyncs.get(effectiveFloor);
    const res = await pending.promise;
    if (!effectiveSyncDetails || pending.syncDetails) {
      acknowledgeStockStamp(stampFullKey, stockStampValue);
      return res;
    }
  }

  const task = (async () => {
    try {
      const result = isDryRunCatalogMode()
        ? await syncDryRunFloor(effectiveFloor, state, { syncDetails: effectiveSyncDetails })
        : await syncCloudFloor(effectiveFloor, state, { syncDetails: effectiveSyncDetails });
      acknowledgeStockStamp(stampFullKey, stockStampValue);
      return result;
    } finally {
      inFlightSyncs.delete(effectiveFloor);
    }
  })();

  inFlightSyncs.set(effectiveFloor, { promise: task, syncDetails: effectiveSyncDetails });
  return task;
}

export function getCatalogPhotoOptions(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  if (isDryRunCatalogMode()) {
    return { effectiveFloor, dryRunBaseUrl: getDryRunBaseUrl(effectiveFloor) };
  }
  return { effectiveFloor, bucket: getStorageBucket() };
}

export function getCatalogDetail(floorId, barcode) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const cleanBc = String(barcode || "").trim().toUpperCase();
  if (!cleanBc) return null;
  const state = memoryCache.get(effectiveFloor);
  return state?.details?.[cleanBc] || null;
}

export function getCatalogLocationEntry(floorId, barcode) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const cleanBc = String(barcode || "").trim().toUpperCase();
  if (!cleanBc) return null;
  const state = memoryCache.get(effectiveFloor);
  return state?.locs?.[cleanBc] || null;
}

export function getCatalogSyncMeta(floorId = "") {
  syncMetaRevision.value;
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  let totalActiveCount = 0;
  if (state?.locs) {
    for (const tuple of Object.values(state.locs)) {
      if (Array.isArray(tuple) && isActiveLocation(tuple[0])) totalActiveCount++;
    }
  }
  return {
    effectiveFloor,
    isDryRun: isDryRunCatalogMode(),
    lastCheckedAt: state?.lastCheckedAt || 0,
    detailsVersion: state?.detailsVersion || "",
    locVersion: state?.locVersion || "",
    totalActiveCount,
  };
}

export function getActiveCatalogItems(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (!state) return [];
  const opts = getCatalogPhotoOptions(effectiveFloor);
  const modeKey = opts.dryRunBaseUrl ? "dry" : opts.bucket;
  const cacheKey = `${effectiveFloor}:${modeKey}:${catalogRevision.value}`;
  const cached = activeItemsCache.get(effectiveFloor);
  if (cached && cached.key === cacheKey) {
    return cached.items;
  }
  const items = buildCatalogItems(state.details, state.locs, effectiveFloor, opts);
  activeItemsCache.set(effectiveFloor, { key: cacheKey, items });
  cachedOptionsByItems.set(items, null);
  return items;
}

function getCachedCatalogFilterOptions(items = []) {
  if (!Array.isArray(items) || !cachedOptionsByItems.has(items)) {
    return getCatalogFilterOptions(items);
  }
  let cached = cachedOptionsByItems.get(items);
  if (!cached) {
    cached = getCatalogFilterOptions(items);
    cachedOptionsByItems.set(items, cached);
  }
  return cached;
}

export function hasCatalogLocationIndex(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (!state) return false;
  if (isDryRunCatalogMode()) return Object.keys(state.locs || {}).length > 0;
  return Boolean(state.locVersion);
}

export function getBarcodesByCategoryAndLocation(floorId, mainCat, locVariants = []) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (!state) return [];
  return filterBarcodesFromLocsMap(state.locs, mainCat, locVariants, state.locAtMs || 0);
}

export function getBarcodeCountsByLocationAndCategory(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (!state) return {};
  return countBarcodesByLocAndCat(state.locs);
}

export function getBarcodeDetailCountsByLocationAndCategory(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (!state) return {};
  return countBarcodeDetailsByLocAndCat(state.locs);
}

export const getDryRunBarcodesByCategoryAndLocation = getBarcodesByCategoryAndLocation;

export async function reconcileLocalCategoryLocations(floorId, mainCat, locVariants = [], serverItems = []) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = await getOrLoadFloorState(effectiveFloor);
  const catUpper = String(mainCat || "").trim().toUpperCase();
  const allowedLocs = new Set((locVariants || []).map((l) => canonicalizeLocation(l).toLowerCase()).filter(Boolean));
  let changed = false;

  const nextMap = new Map();
  for (const item of serverItems || []) {
    const bc = String(item.barcode || item.id || "").trim().toUpperCase();
    if (bc) nextMap.set(bc, item);
  }

  for (const [bc, tuple] of Object.entries(state.locs || {})) {
    if (!Array.isArray(tuple)) continue;
    const loc = canonicalizeLocation(tuple[0]).toLowerCase();
    const cat = String(tuple[1] || "").trim().toUpperCase();
    if (cat === catUpper && allowedLocs.has(loc) && !nextMap.has(bc)) {
      delete state.locs[bc];
      changed = true;
    }
  }

  for (const [bc, item] of nextMap.entries()) {
    const loc = canonicalizeLocation(item.location || "");
    if (!loc) continue;
    const updatedMs = toMillisSafe(item.lastUpdated);
    const updatedSec = updatedMs > 0 ? Math.floor(updatedMs / 1000) : 0;
    state.locs[bc] = [loc, catUpper, item.detailType || null, updatedSec];
    changed = true;
  }

  if (changed) {
    memoryCache.set(effectiveFloor, state);
    await writeIdbFloorState(state);
    catalogRevision.value++;
  }
}

export function getAvailableArchiveMonths(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const metaShards = lastMetaCache.get(effectiveFloor)?.archiveShards || memoryCache.get(effectiveFloor)?.archiveShards || {};
  return Object.keys(metaShards).sort((a, b) => b.localeCompare(a));
}

export function getCatalogDetailAny(floorId, barcode) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const cleanBc = String(barcode || "").trim().toUpperCase();
  if (!cleanBc) return null;
  const active = memoryCache.get(effectiveFloor)?.details?.[cleanBc];
  if (active) {
    return { ...active, isArchived: false };
  }
  const prefix = `${effectiveFloor}:`;
  for (const [shardKey, shardRec] of archiveMemoryCache.entries()) {
    if (!shardKey.startsWith(prefix)) continue;
    const entry = shardRec?.items?.[cleanBc];
    if (entry) {
      return { ...entry, pv: 0, pt: "", isArchived: true };
    }
  }
  return null;
}

async function ensureArchiveShardsMeta(effectiveFloor, forceMeta = false) {
  const cachedMeta = lastMetaCache.get(effectiveFloor);
  if (!forceMeta && cachedMeta && cachedMeta.archiveShards) {
    return cachedMeta.archiveShards;
  }
  const state = await getOrLoadFloorState(effectiveFloor);
  if (!forceMeta && state.archiveShards && Object.keys(state.archiveShards).length > 0) {
    lastMetaCache.set(effectiveFloor, { ...(cachedMeta || {}), archiveShards: state.archiveShards });
    return state.archiveShards;
  }
  if (isDryRunCatalogMode()) {
    const resp = await fetch(`${getDryRunBaseUrl(effectiveFloor)}/meta.json?t=${Date.now()}`);
    if (resp.ok) {
      const meta = await resp.json();
      lastMetaCache.set(effectiveFloor, meta);
      return meta.archiveShards || {};
    }
    return {};
  }
  const metaSnap = await getDoc(doc(db, "floors", effectiveFloor, "meta", "catalogIndex"));
  if (!metaSnap.exists()) return {};
  const meta = metaSnap.data() || {};
  lastMetaCache.set(effectiveFloor, meta);
  state.archiveShards = meta.archiveShards && typeof meta.archiveShards === "object" ? meta.archiveShards : {};
  await writeIdbFloorState(state);
  return state.archiveShards;
}

export async function syncCatalogArchiveShards(floorId = "", months = [], { forceMeta = false } = {}) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const archiveShardsMeta = await ensureArchiveShardsMeta(effectiveFloor, forceMeta);
  const bucket = getStorageBucket();
  const isDry = isDryRunCatalogMode();
  const loaded = [];

  for (const rawMonth of months || []) {
    const monthStr = String(rawMonth || "").trim();
    if (!monthStr) continue;
    const shardKey = `${effectiveFloor}:${monthStr}`;
    const shardMeta = archiveShardsMeta[monthStr] || null;
    const expectedVer = shardMeta?.v || "";

    const mem = archiveMemoryCache.get(shardKey);
    if (mem) {
      if (expectedVer && mem.version === expectedVer) {
        loaded.push(mem);
        continue;
      }
      if (!expectedVer && Date.now() - mem.lastCheckedAt < SYNC_COOLDOWN_MS) {
        loaded.push(mem);
        continue;
      }
    }

    if (inFlightArchiveSyncs.has(shardKey)) {
      loaded.push(await inFlightArchiveSyncs.get(shardKey));
      continue;
    }

    const task = (async () => {
      try {
        const idbRec = await readIdbArchiveShard(shardKey);
        if (idbRec && expectedVer && idbRec.version === expectedVer) {
          archiveMemoryCache.set(shardKey, idbRec);
          catalogRevision.value++;
          return idbRec;
        }
        if (!shardMeta) {
          const emptyRec = {
            shardKey,
            floorId: effectiveFloor,
            month: monthStr,
            version: "",
            lastCheckedAt: Date.now(),
            items: idbRec?.items || {},
          };
          archiveMemoryCache.set(shardKey, emptyRec);
          return emptyRec;
        }

        const url = isDry
          ? `${getDryRunBaseUrl(effectiveFloor)}/details-archive-${monthStr}.json.gz?v=${encodeURIComponent(expectedVer)}`
          : buildStorageDownloadUrl(bucket, shardMeta.p, shardMeta.t, expectedVer);
        if (!url) return null;

        const payload = await fetchGzipJson(url);
        const rec = {
          shardKey,
          floorId: effectiveFloor,
          month: monthStr,
          version: expectedVer,
          lastCheckedAt: Date.now(),
          items: payload?.items || {},
        };
        archiveMemoryCache.set(shardKey, rec);
        await writeIdbArchiveShard(rec);
        catalogRevision.value++;
        return rec;
      } finally {
        inFlightArchiveSyncs.delete(shardKey);
      }
    })();

    inFlightArchiveSyncs.set(shardKey, task);
    const res = await task;
    if (res) loaded.push(res);
  }
  return loaded;
}

export function getUncheckedArchiveMonths(floorId = "") {
  const effectiveFloor = resolveCatalogFloor(floorId);
  return getAvailableArchiveMonths(effectiveFloor).filter((m) => !archiveMemoryCache.has(`${effectiveFloor}:${m}`));
}

export async function resolveCatalogDetailsForBarcodes(
  floorId = "",
  barcodes = [],
  { hintTimestamps = [], skipArchiveIfLikelyNew = false, isInactiveLog = false, searchOlderMonths = false } = {}
) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  await getOrLoadFloorState(effectiveFloor);

  const uniqueBarcodes = [...new Set((barcodes || []).map((b) => String(b || "").trim().toUpperCase()).filter(Boolean))];
  const foundMap = new Map();
  let missing = [];

  for (const bc of uniqueBarcodes) {
    const det = getCatalogDetailAny(effectiveFloor, bc);
    if (det) foundMap.set(bc, det);
    else missing.push(bc);
  }

  if (missing.length === 0) {
    return {
      foundMap,
      missingBarcodes: [],
      remainingOlderMonthsCount: getUncheckedArchiveMonths(effectiveFloor).length,
    };
  }

  if (skipArchiveIfLikelyNew && !isInactiveLog) {
    const state = memoryCache.get(effectiveFloor);
    const hasKnownInactive = missing.some((bc) => {
      const tuple = state?.locs?.[bc];
      return Array.isArray(tuple) && !isActiveLocation(tuple[0]);
    });
    if (!hasKnownInactive) {
      return {
        foundMap,
        missingBarcodes: missing,
        remainingOlderMonthsCount: getUncheckedArchiveMonths(effectiveFloor).length,
      };
    }
  }

  await ensureArchiveShardsMeta(effectiveFloor, false);
  const availableMonths = getAvailableArchiveMonths(effectiveFloor);
  const candidateMonths = searchOlderMonths
    ? getUncheckedArchiveMonths(effectiveFloor)
    : collectArchiveCandidateMonths(hintTimestamps, availableMonths);

  for (const monthStr of candidateMonths) {
    await syncCatalogArchiveShards(effectiveFloor, [monthStr]);
    const stillMissing = [];
    for (const bc of missing) {
      const det = getCatalogDetailAny(effectiveFloor, bc);
      if (det) foundMap.set(bc, det);
      else stillMissing.push(bc);
    }
    missing = stillMissing;
    if (missing.length === 0) break;
  }

  return {
    foundMap,
    missingBarcodes: missing,
    remainingOlderMonthsCount: getUncheckedArchiveMonths(effectiveFloor).length,
  };
}

export function resolveBarcodePhotoUrl(floorId, barcode, detail, location) {
  const opts = getCatalogPhotoOptions(floorId);
  return getBarcodePhotoUrl(opts.effectiveFloor, barcode, detail, location, opts);
}

export {
  searchCatalogItems,
  getCachedCatalogFilterOptions as getCatalogFilterOptions,
  isActiveLocation,
  isStockStampSynced,
  normalizeDetailRecord,
  canonicalizeLocation,
};
