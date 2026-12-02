import { ref } from "vue";
import { collection, doc, getDoc, getDocs, orderBy, query, Timestamp, where } from "firebase/firestore";
import { db } from "@/config/firebase";
import { normalizeFloorId } from "@/config/floor-config";
import {
  buildCatalogItems,
  buildStorageDownloadUrl,
  canonicalizeLocation,
  getBarcodePhotoUrl,
  getCatalogFilterOptions,
  INACTIVE_LOCATIONS,
  isActiveLocation,
  normalizeDetailRecord,
  resolveSyncedLastCheckedAt,
  searchCatalogItems,
} from "@/utils/catalog-search";

const IDB_NAME = "melati_catalog_cache_v1";
const IDB_STORE = "floors";
const SYNC_COOLDOWN_MS = 5 * 60 * 1000;

export const catalogRevision = ref(0);
const syncMetaRevision = ref(0);

const memoryCache = new Map();
const inFlightSyncs = new Map();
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

function toMillisSafe(val) {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

function openCatalogDb() {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const database = req.result;
        if (!database.objectStoreNames.contains(IDB_STORE)) {
          database.createObjectStore(IDB_STORE, { keyPath: "floorId" });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readIdbFloorState(floorId) {
  const database = await openCatalogDb();
  if (!database) return null;
  return new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(floorId);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeIdbFloorState(record) {
  const database = await openCatalogDb();
  if (!database) return;
  await new Promise((resolve) => {
    try {
      const tx = database.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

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
    lastCheckedAt: 0,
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
    const normalized = {
      ...createEmptyFloorState(effectiveFloor),
      ...fromIdb,
      lastCheckedAt: resolveSyncedLastCheckedAt(fromIdb, readStoredLastCheckedAt(effectiveFloor)),
      details: fromIdb.details || {},
      locs: fromIdb.locs || {},
    };
    memoryCache.set(effectiveFloor, normalized);
    catalogRevision.value++;
    syncMetaRevision.value++;
    return normalized;
  }
  const empty = createEmptyFloorState(effectiveFloor);
  memoryCache.set(effectiveFloor, empty);
  return empty;
}

async function syncDryRunFloor(effectiveFloor, state) {
  const baseUrl = getDryRunBaseUrl(effectiveFloor);
  const metaResp = await fetch(`${baseUrl}/meta.json?t=${Date.now()}`);
  if (!metaResp.ok) {
    throw new Error(`Dry-run meta tidak ditemukan di ${baseUrl}/meta.json. Jalankan sync-catalog-details.cjs --dry-run dulu.`);
  }
  const meta = await metaResp.json();
  let changed = false;

  if (meta.detailsVersion && meta.detailsVersion !== state.detailsVersion) {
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
    changed = true;
  }

  state.lastCheckedAt = Date.now();
  memoryCache.set(effectiveFloor, state);
  if (state.detailsVersion || state.locVersion) {
    writeStoredLastCheckedAt(effectiveFloor, state.lastCheckedAt);
  }
  if (changed) {
    await writeIdbFloorState(state);
    catalogRevision.value++;
  }
  syncMetaRevision.value++;
  return state;
}

async function syncCloudFloor(effectiveFloor, state) {
  const bucket = getStorageBucket();
  const metaSnap = await getDoc(doc(db, "floors", effectiveFloor, "meta", "catalogIndex"));

  if (!metaSnap.exists()) {
    state.lastCheckedAt = Date.now();
    memoryCache.set(effectiveFloor, state);
    syncMetaRevision.value++;
    return state;
  }

  const meta = metaSnap.data() || {};
  let changed = false;

  if (meta.detailsVersion && meta.detailsVersion !== state.detailsVersion && meta.detailsPath && meta.detailsToken) {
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
    changed = true;
  }

  // Delta detail sejak details-base / delta terakhir
  if (state.lastDeltaAtMs > 0) {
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
        state.locs[bc] = [loc, String(d.category || "").trim().toUpperCase(), d.detailType || null];
        changed = true;
      }
    });
    if (maxBcMs > state.lastBarcodesAtMs) {
      state.lastBarcodesAtMs = maxBcMs;
      changed = true;
    }
  }

  state.lastCheckedAt = Date.now();
  memoryCache.set(effectiveFloor, state);
  if (state.detailsVersion || state.locVersion) {
    writeStoredLastCheckedAt(effectiveFloor, state.lastCheckedAt);
  }
  if (changed) {
    await writeIdbFloorState(state);
    catalogRevision.value++;
  }
  syncMetaRevision.value++;
  return state;
}

export async function syncCatalogIndex(floorId = "", { force = false } = {}) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = await getOrLoadFloorState(effectiveFloor);

  const checkAgeMs = Date.now() - state.lastCheckedAt;
  if (!force && state.lastCheckedAt > 0 && checkAgeMs >= 0 && checkAgeMs < SYNC_COOLDOWN_MS) {
    return state;
  }

  if (inFlightSyncs.has(effectiveFloor)) {
    return inFlightSyncs.get(effectiveFloor);
  }

  const task = (async () => {
    try {
      if (isDryRunCatalogMode()) {
        return await syncDryRunFloor(effectiveFloor, state);
      }
      return await syncCloudFloor(effectiveFloor, state);
    } finally {
      inFlightSyncs.delete(effectiveFloor);
    }
  })();

  inFlightSyncs.set(effectiveFloor, task);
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

export function getDryRunBarcodesByCategoryAndLocation(floorId, mainCat, locVariants = []) {
  const effectiveFloor = resolveCatalogFloor(floorId);
  const state = memoryCache.get(effectiveFloor);
  if (!state) return [];
  const catUpper = String(mainCat || "").trim().toUpperCase();
  const allowedLocs = new Set(locVariants.map((l) => canonicalizeLocation(l).toLowerCase()));
  const out = [];
  for (const [bc, tuple] of Object.entries(state.locs || {})) {
    const loc = canonicalizeLocation(tuple[0]);
    const cat = String(tuple[1] || "").trim().toUpperCase();
    if (cat === catUpper && allowedLocs.has(loc.toLowerCase())) {
      out.push({
        id: bc,
        barcode: bc,
        detailType: tuple[2] || null,
        category: cat,
        location: loc,
        lastUpdated: state.locAtMs || null,
      });
    }
  }
  return out.sort((a, b) => a.barcode.localeCompare(b.barcode));
}

export function resolveBarcodePhotoUrl(floorId, barcode, detail, location) {
  const opts = getCatalogPhotoOptions(floorId);
  return getBarcodePhotoUrl(opts.effectiveFloor, barcode, detail, location, opts);
}

export {
  searchCatalogItems,
  getCachedCatalogFilterOptions as getCatalogFilterOptions,
  isActiveLocation,
  normalizeDetailRecord,
  canonicalizeLocation,
};
