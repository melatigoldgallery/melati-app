// Pure catalog search, filtering, and photo URL helpers (browser & Node test safe)

export const INACTIVE_LOCATIONS = new Set(["laku", "mutasi"]);

export function canonicalizeLocation(locKey) {
  const clean = String(locKey || "").trim().toLowerCase();
  if (!clean) return "";
  if (clean === "barang-display" || clean === "display") return "barang-display";
  if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return "posting";
  if (clean === "sudah-posting" || clean === "sudah_posting") return "sudah-posting";
  if (clean === "barang-rusak" || clean === "rusak") return "barang-rusak";
  if (clean === "dp") return "DP";
  return String(locKey).trim();
}

export function isActiveLocation(location) {
  const clean = canonicalizeLocation(location).toLowerCase();
  return Boolean(clean) && !INACTIVE_LOCATIONS.has(clean);
}

export function formatWeight(val) {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return "-";
  return `${Number(val.toFixed(2))} gr`;
}

/**
 * Convert gold purity percentage (e.g. 33.33, 37.5, 70.83) to nearest integer karat (8, 9, 17).
 */
export function kadarPercentToKarat(val) {
  if (typeof val !== "number" || !Number.isFinite(val) || val <= 0) return null;
  const karat = Math.round((val * 24) / 100);
  return karat > 0 ? karat : null;
}

export function formatKadar(val) {
  const karat = kadarPercentToKarat(val);
  if (karat === null) return "-";
  return `${karat}K`;
}

export function buildStorageDownloadUrl(bucket, storagePath, token, version = "") {
  if (!bucket || !storagePath || !token) return "";
  const encodedPath = encodeURIComponent(storagePath);
  const vParam = version ? `&v=${encodeURIComponent(String(version))}` : "";
  return `https://firebasestorage.googleapis.com/v0/b/${bucket}/o/${encodedPath}?alt=media&token=${encodeURIComponent(token)}${vParam}`;
}

export function getBarcodePhotoUrl(floorId, barcode, detail, location, options = {}) {
  const cleanBc = String(barcode || "").trim().toUpperCase();
  if (!cleanBc || !isActiveLocation(location)) return "";

  const pv = Number(detail?.pv) || 0;
  if (pv <= 0) return "";

  if (options.dryRunBaseUrl) {
    return `${options.dryRunBaseUrl}/barcode-photos/${encodeURIComponent(cleanBc)}.webp?v=${pv}`;
  }

  const pt = String(detail?.pt || "").trim();
  const bucket = String(options.bucket || "").trim();
  if (!bucket || !pt || !floorId) return "";

  return buildStorageDownloadUrl(bucket, `floors/${floorId}/barcode-photos/${cleanBc}.webp`, pt, pv);
}

export function normalizeDetailRecord(detail) {
  if (!detail || typeof detail !== "object") {
    return {
      hasDetail: false,
      n: "",
      b: null,
      ep: null,
      k: null,
      s: "",
      sm: null,
      sx: null,
      p: "",
      nr: "",
      pv: 0,
      pt: "",
    };
  }
  const b = typeof detail.b === "number" && Number.isFinite(detail.b) ? detail.b : null;
  const ep = typeof detail.ep === "number" && Number.isFinite(detail.ep) ? detail.ep : null;
  const k = typeof detail.k === "number" && Number.isFinite(detail.k) ? detail.k : null;
  const sm = typeof detail.sm === "number" && Number.isFinite(detail.sm) ? detail.sm : null;
  const sx = typeof detail.sx === "number" && Number.isFinite(detail.sx) ? detail.sx : null;

  return {
    hasDetail: true,
    n: String(detail.n ?? "").trim(),
    b,
    ep,
    k,
    s: String(detail.s ?? "").trim(),
    sm,
    sx,
    p: String(detail.p ?? "").trim(),
    nr: String(detail.nr ?? "").trim(),
    pv: Number(detail.pv) || 0,
    pt: String(detail.pt ?? "").trim(),
  };
}

export function buildCatalogItems(detailsMap = {}, locsMap = {}, floorId = "", options = {}) {
  const items = [];
  for (const [rawBarcode, locTuple] of Object.entries(locsMap || {})) {
    const barcode = String(rawBarcode || "").trim().toUpperCase();
    if (!barcode || !Array.isArray(locTuple)) continue;

    const location = canonicalizeLocation(locTuple[0]);
    if (!isActiveLocation(location)) continue;

    const category = String(locTuple[1] || "").trim().toUpperCase();
    const detailType = locTuple[2] ? String(locTuple[2]).trim().toUpperCase() : null;
    const norm = normalizeDetailRecord(detailsMap?.[barcode]);
    const karat = kadarPercentToKarat(norm.k);
    const photoUrl = getBarcodePhotoUrl(floorId, barcode, norm, location, options);

    items.push({
      barcode,
      location,
      category,
      detailType,
      ...norm,
      karat,
      photoUrl,
      _searchBlob: `${barcode} ${norm.n} ${norm.p} ${norm.nr} ${norm.s} ${karat !== null ? `${karat}k` : ""}`.toLowerCase(),
    });
  }

  items.sort((a, b) => a.barcode.localeCompare(b.barcode));
  return items;
}

export function searchCatalogItems(items = [], filters = {}) {
  const targetLoc =
    filters.location && filters.location !== "all_active"
      ? canonicalizeLocation(filters.location)
      : "";
  const targetCat = String(filters.category || "").trim().toUpperCase();

  const rawKadar = String(filters.kadar ?? "").trim().toUpperCase().replace(/K$/, "");
  const hasKadar = rawKadar !== "" && Number.isFinite(Number(rawKadar));
  const targetKadar = hasKadar ? Math.round(Number(rawKadar)) : null;

  const hasBeratMin =
    filters.beratMin !== "" &&
    filters.beratMin !== null &&
    filters.beratMin !== undefined &&
    Number.isFinite(Number(filters.beratMin));
  const minBerat = hasBeratMin ? Number(filters.beratMin) : null;

  const hasBeratMax =
    filters.beratMax !== "" &&
    filters.beratMax !== null &&
    filters.beratMax !== undefined &&
    Number.isFinite(Number(filters.beratMax));
  const maxBerat = hasBeratMax ? Number(filters.beratMax) : null;

  const sizeQuery = String(filters.sizeQuery ?? "").trim().toLowerCase();
  const sizeNumMatch = sizeQuery ? sizeQuery.match(/^(\d+(?:[.,]\d+)?)\s*(?:cm)?$/i) : null;
  const targetSizeNum = sizeNumMatch ? parseFloat(sizeNumMatch[1].replace(",", ".")) : null;

  const tokens = String(filters.query ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  return items.filter((item) => {
    if (!isActiveLocation(item.location)) return false;
    if (targetLoc && item.location !== targetLoc) return false;
    if (targetCat && item.category !== targetCat) return false;

    if (hasKadar) {
      const itemKarat = typeof item.karat === "number" ? item.karat : kadarPercentToKarat(item.k);
      if (itemKarat === null || itemKarat !== targetKadar) return false;
    }

    if (hasBeratMin || hasBeratMax) {
      if (typeof item.b !== "number" || !Number.isFinite(item.b)) return false;
      if (hasBeratMin && item.b < minBerat) return false;
      if (hasBeratMax && item.b > maxBerat) return false;
    }

    if (sizeQuery) {
      if (!item.s) return false;
      const textHit = item.s.toLowerCase().includes(sizeQuery);
      const rangeHit =
        targetSizeNum !== null &&
        Number.isFinite(targetSizeNum) &&
        typeof item.sm === "number" &&
        typeof item.sx === "number" &&
        targetSizeNum >= item.sm &&
        targetSizeNum <= item.sx;
      if (!textHit && !rangeHit) return false;
    }

    if (tokens.length > 0) {
      const blob =
        item._searchBlob ||
        `${item.barcode || ""} ${item.n || ""} ${item.p || ""} ${item.nr || ""} ${item.s || ""}`.toLowerCase();
      for (const tok of tokens) {
        if (!blob.includes(tok)) return false;
      }
    }

    return true;
  });
}

export function getCatalogFilterOptions(items = []) {
  const kaderSet = new Set();
  const sizeSet = new Set();
  const categorySet = new Set();

  for (const item of items) {
    const karat = typeof item.karat === "number" ? item.karat : kadarPercentToKarat(item.k);
    if (karat !== null) {
      kaderSet.add(karat);
    }
    if (item.s) sizeSet.add(item.s);
    if (item.category) categorySet.add(item.category);
  }

  return {
    kadars: [...kaderSet].sort((a, b) => a - b),
    sizes: [...sizeSet].sort((a, b) => a.localeCompare(b, "id", { numeric: true })),
    categories: [...categorySet].sort((a, b) => a.localeCompare(b, "id")),
  };
}

export function matchesRincianSearch(row, detail, rawQuery) {
  const tokens = String(rawQuery ?? "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (tokens.length === 0) return true;

  const norm = normalizeDetailRecord(detail);
  const karat = kadarPercentToKarat(norm.k);
  const parts = [
    row?.barcode || "",
    norm.n,
    norm.p,
    norm.s,
    norm.nr,
    norm.b !== null ? String(norm.b) : "",
    norm.k !== null ? String(norm.k) : "",
    karat !== null ? `${karat}k` : "",
  ]
    .join(" ")
    .toLowerCase();

  return tokens.every((tok) => parts.includes(tok));
}

/**
 * Summarize matched catalog items for desktop results summary display.
 */
export function summarizeCatalogResults(items = []) {
  const list = Array.isArray(items) ? items : [];
  let totalWeight = 0;
  let weighedCount = 0;

  for (const item of list) {
    if (typeof item?.b === "number" && Number.isFinite(item.b) && item.b > 0) {
      totalWeight += item.b;
      weighedCount += 1;
    }
  }

  const totalCount = list.length;
  return {
    totalCount,
    totalWeightGrams: Number(totalWeight.toFixed(2)),
    weighedCount,
    hasPartialWeight: weighedCount > 0 && weighedCount < totalCount,
  };
}

/**
 * Only trust a persisted check timestamp when IndexedDB actually holds a synced index base.
 */
export function resolveSyncedLastCheckedAt(idbRecord, storedCheckedAt = 0) {
  if (!idbRecord || typeof idbRecord !== "object") return 0;
  const idbTs = Number(idbRecord.lastCheckedAt);
  const safeIdbTs = Number.isFinite(idbTs) && idbTs > 0 ? idbTs : 0;
  if (!idbRecord.detailsVersion && !idbRecord.locVersion) return safeIdbTs;
  const storedTs = Number(storedCheckedAt);
  const safeStoredTs = Number.isFinite(storedTs) && storedTs > 0 ? storedTs : 0;
  return Math.max(safeIdbTs, safeStoredTs);
}

const WITA_OFFSET_MS = 8 * 60 * 60 * 1000;

export function toMillisSafe(val) {
  if (!val) return 0;
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (typeof val.toMillis === "function") return val.toMillis();
  if (typeof val.seconds === "number") return val.seconds * 1000;
  if (val instanceof Date) return Number.isFinite(val.getTime()) ? val.getTime() : 0;
  const parsed = Date.parse(val);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getWitaDateParts(val = Date.now()) {
  const ms = toMillisSafe(val);
  if (!ms) return null;
  const shifted = new Date(ms + WITA_OFFSET_MS);
  const year = shifted.getUTCFullYear();
  const month = shifted.getUTCMonth() + 1;
  const day = shifted.getUTCDate();
  return {
    year,
    month,
    day,
    monthStr: `${year}-${String(month).padStart(2, "0")}`,
  };
}

export function shiftMonthStr(monthStr, deltaMonths = 0) {
  const match = String(monthStr || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return "";
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const d = new Date(Date.UTC(year, monthIdx + deltaMonths, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function collectArchiveCandidateMonths(hintTimestamps = [], availableMonths = [], fallbackNowMs = Date.now()) {
  const ordered = [];
  const seen = new Set();
  const addMonth = (m) => {
    if (m && !seen.has(m)) {
      seen.add(m);
      ordered.push(m);
    }
  };

  const hints = (Array.isArray(hintTimestamps) ? hintTimestamps : [hintTimestamps])
    .map((t) => toMillisSafe(t))
    .filter((ms) => ms > 0)
    .sort((a, b) => b - a);

  for (const ms of hints) {
    const parts = getWitaDateParts(ms);
    if (!parts) continue;
    addMonth(parts.monthStr);
    if (parts.day <= 3) addMonth(shiftMonthStr(parts.monthStr, -1));
    if (parts.day >= 28) addMonth(shiftMonthStr(parts.monthStr, 1));
  }

  if (ordered.length === 0) {
    const nowParts = getWitaDateParts(fallbackNowMs);
    if (nowParts) {
      addMonth(nowParts.monthStr);
      if (nowParts.day <= 3) addMonth(shiftMonthStr(nowParts.monthStr, -1));
    }
  }

  if (Array.isArray(availableMonths) && availableMonths.length > 0) {
    const allowed = new Set(availableMonths);
    return ordered.filter((m) => allowed.has(m));
  }
  return ordered;
}

export function resolveTupleLastUpdatedMs(tuple, fallbackMs = 0) {
  if (Array.isArray(tuple)) {
    const sec = Number(tuple[3]);
    if (Number.isFinite(sec) && sec > 0) return sec * 1000;
  }
  return Number.isFinite(Number(fallbackMs)) && Number(fallbackMs) > 0 ? Number(fallbackMs) : null;
}

export function filterBarcodesFromLocsMap(locsMap = {}, mainCat = "", locVariants = [], fallbackLastUpdatedMs = 0) {
  const catUpper = String(mainCat || "").trim().toUpperCase();
  const allowedLocs = new Set((locVariants || []).map((l) => canonicalizeLocation(l).toLowerCase()).filter(Boolean));
  const out = [];
  for (const [rawBc, tuple] of Object.entries(locsMap || {})) {
    if (!Array.isArray(tuple)) continue;
    const bc = String(rawBc || "").trim().toUpperCase();
    const loc = canonicalizeLocation(tuple[0]);
    const cat = String(tuple[1] || "").trim().toUpperCase();
    if (!bc || cat !== catUpper || !allowedLocs.has(loc.toLowerCase())) continue;
    out.push({
      id: bc,
      barcode: bc,
      detailType: tuple[2] ? String(tuple[2]).trim().toUpperCase() : null,
      category: cat,
      location: loc,
      lastUpdated: resolveTupleLastUpdatedMs(tuple, fallbackLastUpdatedMs),
    });
  }
  return out.sort((a, b) => a.barcode.localeCompare(b.barcode));
}

export function applyRecentDeletedToMaps(locsMap, detailsMap, recentDeleted, sinceMs = 0) {
  if (!recentDeleted || typeof recentDeleted !== "object") {
    return { removedCount: 0, maxDeletedMs: sinceMs };
  }
  let removedCount = 0;
  let maxDeletedMs = Number(sinceMs) || 0;
  for (const [rawBc, rawDelVal] of Object.entries(recentDeleted)) {
    const delMs = toMillisSafe(rawDelVal);
    if (!delMs || delMs <= (Number(sinceMs) || 0)) continue;
    if (delMs > maxDeletedMs) maxDeletedMs = delMs;
    const bc = String(rawBc || "").trim().toUpperCase();
    if (!bc) continue;
    if (locsMap && Object.prototype.hasOwnProperty.call(locsMap, bc)) {
      delete locsMap[bc];
      removedCount++;
    }
    if (detailsMap && Object.prototype.hasOwnProperty.call(detailsMap, bc)) {
      delete detailsMap[bc];
      removedCount++;
    }
  }
  return { removedCount, maxDeletedMs };
}

/**
 * Check whether userRole (Supervisor always allowed) or user's username/email is granted access.
 */
export function hasFeatureUserAccess(allowedUsers = [], userRole = "", user = null) {
  const role = String(userRole || "").trim().toLowerCase();
  const username = String(user?.username || "").trim().toLowerCase();
  if (role === "supervisor" || username === "supervisor") return true;
  if (!Array.isArray(allowedUsers) || allowedUsers.length === 0) return false;
  const candidates = [username, String(user?.email || "").trim().toLowerCase()].filter(Boolean);
  if (candidates.length === 0) return false;
  const allowed = new Set(allowedUsers.map((u) => String(u || "").trim().toLowerCase()).filter(Boolean));
  return candidates.some((c) => allowed.has(c));
}

/**
 * Determine whether catalog index sync should run and whether heavy detail payloads should be fetched.
 */
export function resolveCatalogSyncPlan(
  state,
  { force = false, needsEventSync = false, syncDetails = true, cooldownMs = 5 * 60 * 1000, nowMs = Date.now() } = {}
) {
  const lastCheckedAt = Number(state?.lastCheckedAt) || 0;
  const checkAgeMs = nowMs - lastCheckedAt;
  const withinCooldown = lastCheckedAt > 0 && checkAgeMs >= 0 && checkAgeMs < cooldownMs;
  const detailsCheckedAt = Number(state?.lastDetailsCheckedAt) || 0;
  const detailsAgeMs = nowMs - detailsCheckedAt;
  const needDetailsCatchup = Boolean(syncDetails && !detailsCheckedAt);

  return {
    shouldSync: Boolean(force || needsEventSync || needDetailsCatchup || !withinCooldown),
    effectiveSyncDetails:
      Boolean(syncDetails) && (Boolean(force) || !detailsCheckedAt || detailsAgeMs < 0 || detailsAgeMs >= cooldownMs),
  };
}

/**
 * Build reconciled category details map from server per-type counts so
 * Object.values(details) always sums to totalCount.
 */
export function reconcileCategoryDetailsCounts(totalCount, countsByType = {}) {
  const safeTotal = Math.max(0, parseInt(totalCount, 10) || 0);
  const details = {};
  let sum = 0;
  for (const [key, rawCount] of Object.entries(countsByType || {})) {
    const val = Math.max(0, parseInt(rawCount, 10) || 0);
    details[key] = val;
    sum += val;
  }
  const remainder = safeTotal - sum;
  if (remainder > 0) {
    details.LAINNYA = remainder;
  }
  return details;
}

/**
 * Compute updated category stock object after decrementing quantity and per-type details.
 */
export function applyCategoryDecrementUpdate(
  existingCat = {},
  { count = 1, detailCounts = {}, petugas = "Supervisor", keterangan = "", origin = "", destination = "laku", barcodes = null, timestampIso = new Date().toISOString() } = {}
) {
  const decQty = Math.max(0, parseInt(count, 10) || 0);
  const currentQty = parseInt(existingCat?.quantity, 10) || 0;
  const newQty = Math.max(0, currentQty - decQty);
  const nextDetails = { ...(existingCat?.details || {}) };

  for (const [type, rawDec] of Object.entries(detailCounts || {})) {
    if (!type) continue;
    const decType = Math.max(0, parseInt(rawDec, 10) || 0);
    if (decType === 0) continue;
    const curTypeQty = parseInt(nextDetails[type], 10) || 0;
    nextDetails[type] = Math.max(0, curTypeQty - decType);
  }

  const history = Array.isArray(existingCat?.history) ? [...existingCat.history] : [];
  const historyEntry = {
    date: timestampIso,
    action: "Kurangi",
    quantity: decQty,
    oldQuantity: currentQty,
    newQuantity: newQty,
    petugas,
    keterangan,
    origin,
    destination,
  };
  if (Array.isArray(barcodes) && barcodes.length > 0) {
    historyEntry.barcodes = barcodes;
    historyEntry.totalBarcodesCount = barcodes.length;
  }
  history.unshift(historyEntry);

  return {
    currentQty,
    newQty,
    updatedCategory: {
      quantity: newQty,
      lastUpdated: timestampIso,
      history: history.slice(0, 25),
      details: nextDetails,
    },
  };
}

/**
 * Compute max physical stock update timestamp & compact digest, ignoring `stok-komputer`.
 */
export function extractLatestPhysicalStockStamp(stockData = {}) {
  let maxMs = 0;
  let digest = 0;

  for (const [locKey, locDoc] of Object.entries(stockData || {})) {
    if (locKey === "stok-komputer" || !locDoc || typeof locDoc !== "object") continue;
    for (const catObj of Object.values(locDoc)) {
      if (!catObj || typeof catObj !== "object" || !catObj.lastUpdated) continue;
      const ms = toMillisSafe(catObj.lastUpdated);
      if (ms > 0) {
        if (ms > maxMs) maxMs = ms;
        digest = (digest + ms) % 1_000_000_000_000;
      }
    }
  }

  return {
    expectedMinAtMs: maxMs,
    stampValue: maxMs > 0 ? `${maxMs}:${digest}` : "",
  };
}

/**
 * Evaluate whether local barcode index already covers the given stock stamp without clock-skew false positives.
 */
export function isStockStampSynced({
  stampValue = "",
  expectedMinAtMs = 0,
  ackedStampValue = "",
  hasAckedKey = false,
  lastBarcodesAtMs = 0,
} = {}) {
  if (!stampValue && !(expectedMinAtMs > 0)) return true;
  if (stampValue && hasAckedKey && ackedStampValue === stampValue) return true;
  if (expectedMinAtMs > 0 && lastBarcodesAtMs >= expectedMinAtMs) {
    return !(stampValue && hasAckedKey && ackedStampValue !== stampValue);
  }
  return false;
}

/**
 * Require both Category and specific Location unless free-text Name/Barcode query is provided.
 */
export function validateCatalogSearchFilters(state = {}) {
  const queryText = String(state?.query || "").trim();
  if (queryText.length > 0) {
    return { valid: true, reason: "" };
  }
  const hasCategory = Boolean(String(state?.category || "").trim());
  const loc = String(state?.location || "").trim();
  const hasLocation = Boolean(loc && loc !== "all_active");
  if (hasCategory && hasLocation) {
    return { valid: true, reason: "" };
  }
  return {
    valid: false,
    reason: "Pilih Kategori dan Lokasi Fisik terlebih dahulu, atau isi kolom Nama Barang / Barcode.",
  };
}
