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

function formatCompactSizeNum(num) {
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

/**
 * Extract size/diameter (`s`, `sm`, `sx`) from `Pabrik` (and explicit size/diameter markers in `Keterangan` as fallback).
 */
export function extractCatalogSize(pabrik, keterangan = "") {
  const parseFromText = (rawText, allowBareTail) => {
    const clean = String(rawText ?? "").trim();
    if (!clean || clean === "-") return null;

    // 1. CM / Range CM (skip tiny stone measurements < 3cm in Keterangan fallback)
    const cmMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*(?:-\s*(\d+(?:[.,]\d+)?))?\s*CM\b/i);
    if (cmMatch) {
      const a = parseFloat(cmMatch[1].replace(",", "."));
      const b = cmMatch[2] ? parseFloat(cmMatch[2].replace(",", ".")) : null;
      const minBound = allowBareTail ? 0.1 : 3;
      if (Number.isFinite(a) && a >= minBound && a <= 90) {
        if (b !== null && Number.isFinite(b) && b >= minBound && b <= 90) {
          const sm = Math.min(a, b);
          const sx = Math.max(a, b);
          return { s: `${formatCompactSizeNum(sm)}-${formatCompactSizeNum(sx)}cm`, sm, sx };
        }
        return { s: `${formatCompactSizeNum(a)}cm`, sm: a, sx: a };
      }
    }

    // 2a. Diameter keywords: DIAMETER / DIAM / DIA / D / Ø (e.g. UBS D5.4, KH D 5.4, UBS D5)
    if (!/\$/.test(clean)) {
      const diamPattern = allowBareTail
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
            return { s: `D${formatCompactSizeNum(sm)}-${formatCompactSizeNum(sx)}cm`, sm, sx };
          }
          return { s: `D${formatCompactSizeNum(a)}cm`, sm: a, sx: a };
        }
      }
    }

    // 2b. Size keywords: SIZE / SZ / S (in Keterangan fallback only allow SIZE / SZ)
    const sizePattern = allowBareTail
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
          return { s: `${formatCompactSizeNum(sm)}-${formatCompactSizeNum(sx)}`, sm, sx };
        }
        return { s: formatCompactSizeNum(a), sm: a, sx: a };
      }
    }

    // 3. Fallback factory code + trailing size/diameter/range without CM (e.g. UBS 5.4, LG 3.5, CP 14-17, UBS 50)
    if (allowBareTail && !/\bCM\b/i.test(clean) && !/\$/.test(clean)) {
      const tailMatch = clean.match(
        /^(?:[A-Z]{1,12}(?:\s+[A-Z]{1,12})?(?:\s*[:.]\s*|\s+))?(\d{1,2}(?:[.,]\d+)?)(?:\s*-\s*(\d{1,2}(?:[.,]\d+)?))?\s*$/i
      );
      if (tailMatch) {
        const a = parseFloat(tailMatch[1].replace(",", "."));
        const b = tailMatch[2] ? parseFloat(tailMatch[2].replace(",", ".")) : null;
        if (Number.isFinite(a) && a >= 3 && a <= 90) {
          if (b !== null && Number.isFinite(b) && b >= 3 && b <= 90) {
            const sm = Math.min(a, b);
            const sx = Math.max(a, b);
            return { s: `${formatCompactSizeNum(sm)}-${formatCompactSizeNum(sx)}`, sm, sx };
          }
          if (b === null) {
            return { s: formatCompactSizeNum(a), sm: a, sx: a };
          }
        }
      }
    }

    return null;
  };

  return parseFromText(pabrik, true) || parseFromText(keterangan, false) || { s: "", sm: null, sx: null };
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
  const n = String(detail.n ?? "").trim();
  const p = String(detail.p ?? "").trim();
  const b = typeof detail.b === "number" && Number.isFinite(detail.b) ? detail.b : null;
  const ep = typeof detail.ep === "number" && Number.isFinite(detail.ep) ? detail.ep : null;
  const k = typeof detail.k === "number" && Number.isFinite(detail.k) ? detail.k : null;
  let s = String(detail.s ?? "").trim();
  let sm = typeof detail.sm === "number" && Number.isFinite(detail.sm) ? detail.sm : null;
  let sx = typeof detail.sx === "number" && Number.isFinite(detail.sx) ? detail.sx : null;

  if (!s && (p || n)) {
    const derived = extractCatalogSize(p, n);
    if (derived.s) {
      s = derived.s;
      sm = derived.sm;
      sx = derived.sx;
    }
  } else if (s && (sm === null || sx === null)) {
    const derived = extractCatalogSize(s);
    if (derived.sm !== null && derived.sx !== null) {
      sm = derived.sm;
      sx = derived.sx;
    }
  }

  return {
    hasDetail: true,
    n,
    b,
    ep,
    k,
    s,
    sm,
    sx,
    p,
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
  const normalizedSizeQuery = sizeQuery.replace(/,/g, ".").replace(/\s*-\s*/g, "-");
  const sizeNumMatch = normalizedSizeQuery
    ? normalizedSizeQuery.match(/^(?:diameter|diam|dia|size|sz|uk|s|d|ø)?\s*[:.-]?\s*(\d+(?:\.\d+)?)\s*(?:cm)?$/i)
    : null;
  const targetSizeNum = sizeNumMatch ? parseFloat(sizeNumMatch[1]) : null;
  const sizeRangeMatch =
    !sizeNumMatch && normalizedSizeQuery
      ? normalizedSizeQuery.match(/^(?:diameter|diam|dia|size|sz|uk|s|d|ø)?\s*[:.-]?\s*(\d+(?:\.\d+)?)\s*(?:cm)?-(\d+(?:\.\d+)?)\s*(?:cm)?$/i)
      : null;
  const targetSizeMin = sizeRangeMatch ? Math.min(parseFloat(sizeRangeMatch[1]), parseFloat(sizeRangeMatch[2])) : null;
  const targetSizeMax = sizeRangeMatch ? Math.max(parseFloat(sizeRangeMatch[1]), parseFloat(sizeRangeMatch[2])) : null;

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
      let itemS = String(item.s || "").trim();
      let itemSm = item.sm;
      let itemSx = item.sx;
      if (!itemS && (item.p || item.n)) {
        const derived = extractCatalogSize(item.p, item.n);
        itemS = derived.s;
        itemSm = derived.sm;
        itemSx = derived.sx;
      } else if (itemS && (typeof itemSm !== "number" || typeof itemSx !== "number")) {
        const derived = extractCatalogSize(itemS);
        itemSm = derived.sm;
        itemSx = derived.sx;
      }
      if (!itemS) return false;
      const textHit = itemS.toLowerCase().replace(/,/g, ".").includes(normalizedSizeQuery);
      const rangeHit =
        targetSizeNum !== null &&
        Number.isFinite(targetSizeNum) &&
        typeof itemSm === "number" &&
        typeof itemSx === "number" &&
        targetSizeNum >= itemSm &&
        targetSizeNum <= itemSx;
      const rangeOverlapHit =
        targetSizeMin !== null &&
        targetSizeMax !== null &&
        typeof itemSm === "number" &&
        typeof itemSx === "number" &&
        itemSm <= targetSizeMax &&
        itemSx >= targetSizeMin;
      if (!textHit && !rangeHit && !rangeOverlapHit) return false;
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

export function countBarcodesByLocAndCat(locsMap = {}) {
  const counts = {};
  for (const [rawBc, tuple] of Object.entries(locsMap || {})) {
    if (!Array.isArray(tuple)) continue;
    const bc = String(rawBc || "").trim();
    const loc = canonicalizeLocation(tuple[0]).toLowerCase();
    const cat = String(tuple[1] || "").trim().toUpperCase();
    if (!bc || !loc || !cat) continue;
    if (!counts[loc]) counts[loc] = {};
    counts[loc][cat] = (counts[loc][cat] || 0) + 1;
  }
  return counts;
}

export function countBarcodeDetailsByLocAndCat(locsMap = {}) {
  const counts = {};
  for (const [rawBc, tuple] of Object.entries(locsMap || {})) {
    if (!Array.isArray(tuple)) continue;
    const bc = String(rawBc || "").trim();
    const loc = canonicalizeLocation(tuple[0]).toLowerCase();
    const cat = String(tuple[1] || "").trim().toUpperCase();
    if (!bc || !loc || !cat) continue;
    const dt = tuple[2] ? String(tuple[2]).trim().toUpperCase() : "__NONE__";
    if (!counts[loc]) counts[loc] = {};
    if (!counts[loc][cat]) counts[loc][cat] = {};
    counts[loc][cat][dt] = (counts[loc][cat][dt] || 0) + 1;
  }
  return counts;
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
 * Display uses manual stock edits, so barcode rincian is restricted to username "supervisor".
 */
export function isDisplayBarcodeRestricted(location, user = null) {
  if (canonicalizeLocation(location).toLowerCase() !== "barang-display") return false;
  const username = String(user?.username || "").trim().toLowerCase();
  return username !== "supervisor" && user?.uid !== "legacy_supervisor";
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
 * Apply normalized per-type detail deltas, falling back to LAINNYA on decrements when a subtype key is missing/zero.
 */
export function applyDetailsDeltas(existingDetails = {}, detailDeltas = {}, untypedDec = 0) {
  const updatedDetails = { ...(existingDetails || {}) };
  for (const [rawType, rawDiff] of Object.entries(detailDeltas || {})) {
    const diff = parseInt(rawDiff, 10) || 0;
    if (diff === 0) continue;
    const type = String(rawType || "").trim().toUpperCase();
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
  const negDeltas = {};
  let typedDecSum = 0;

  for (const [rawType, rawDec] of Object.entries(detailCounts || {})) {
    const type = String(rawType || "").trim().toUpperCase();
    const decType = Math.max(0, parseInt(rawDec, 10) || 0);
    if (!type || decType === 0) continue;
    negDeltas[type] = (negDeltas[type] || 0) - decType;
    typedDecSum += decType;
  }

  const untypedDec = Math.max(0, decQty - typedDecSum);
  const nextDetails = applyDetailsDeltas(existingCat?.details || {}, negDeltas, untypedDec);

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

const CATEGORY_PREFIX_RE = /^(?:CINCIN|KALUNG|GELANG|LIONTIN|ANTING|GIWANG)\b\s*/;
const MODEL_TYPO_RULES = [
  [/\bSOLIT(?:ARE|RE)\b|\bSLITAIRE\b/g, "SOLITAIRE"],
  [/\bVANCLEEF\b/g, "VAN CLEEF"],
  [/\bBOTEGA\b/g, "BOTTEGA"],
  [/\bBAZEL\b/g, "BEZEL"],
  [/\bCLIP\b/g, "KLIP"],
  [/\bENDLOOP\b/g, "END LOOP"],
  [/\bKERAWANG\b/g, "KARAWANG"],
  [/\bHELLOKIT+Y\b/g, "HELLO KITTY"],
  [/\bCLASIC\b/g, "CLASSIC"],
  [/\bTIFANY\b/g, "TIFFANY"],
  [/\bBRACLET\b/g, "BRACELET"],
  [/\bSUPER\s+THIN\b/g, "SUPERTHIN"],
  [/\b(?:HOLLOW|HOLOW|HOLO)\s+KOS(?:ONGAN)?\b|\b(?:HOLLOW|HOLOW|HOLO|KOS)\b/g, "KOSONGAN"],
  [/\bONG\s+KARA\b/g, "ONGKARA"],
  [/\b(?:2|TWO)\s*LAYERS?\b/g, "2 LAYER"],
  [/\bRANTAI\s+LILIT\b/g, "LILIT"],
  [/\bLISTRING\s+KLIP\b/g, "KLIP LISTRING"],
];
const MODEL_NOISE_RE =
  /\b(?:WHITE\s*GOLD|WHITEGOLD|RED\s*GOLD|ROSE\s*GOLD|GOLD|WG|WHITE|PTH|PUTIH|RED|ROSE|BT|AD|COR|KWTN|KWTAN|KWT|KAWATAN|ANAK|BABY|KIDS|(?:6|SIX|4|FOUR)\s*PRONGS?|SIX)\b|\b\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?\s*CM\b/g;
const LENGTH_CATEGORIES = new Set(["KALUNG", "GELANG"]);
const MODEL_CATEGORIES = new Set(["LIONTIN", "ANTING", "GIWANG"]);
const DETAIL_TYPE_CATEGORIES = new Set(["HALA & SDW", "HALA", "KENDARI & EMAS BALI"]);

function formatCompactLengthNum(num) {
  return Number.isInteger(num) ? String(num) : String(Number(num.toFixed(2)));
}

function compareLengthKeys(a, b) {
  const isSpecialA = a === "__none__" || a === "__kids__";
  const isSpecialB = b === "__none__" || b === "__kids__";
  if (isSpecialA && isSpecialB) return 0;
  if (isSpecialA) return 1;
  if (isSpecialB) return -1;
  const numA = parseFloat(String(a).replace(/^D/i, ""));
  const numB = parseFloat(String(b).replace(/^D/i, ""));
  if (Number.isFinite(numA) && Number.isFinite(numB) && numA !== numB) {
    return numA - numB;
  }
  return String(a).localeCompare(String(b), "id", { numeric: true });
}

function isChildOrEmptyRingSize(item = {}) {
  const rawS = String(item?.s || "").trim();
  if (!rawS) return true;
  const match = rawS.match(/^(\d+(?:[.,]\d+)?)(?:\s*-\s*(\d+(?:[.,]\d+)?))?$/);
  if (!match) return false;
  const minVal = parseFloat(match[1].replace(",", "."));
  const maxVal = match[2] ? parseFloat(match[2].replace(",", ".")) : minVal;
  return Number.isFinite(minVal) && Number.isFinite(maxVal) && minVal >= 1 && maxVal <= 6;
}

/**
 * Resolve normalized length/size label for summary breakdown, with client fallback for KALUNG/GELANG Pabrik codes lacking CM.
 */
export function resolveCatalogLengthLabel(item = {}) {
  const cat = String(item?.category || "").trim().toUpperCase();
  const rawS = String(item?.s || "").trim();
  if (rawS) {
    if (LENGTH_CATEGORIES.has(cat) && /^\d+(?:[.,]\d+)?(?:\s*-\s*\d+(?:[.,]\d+)?)?$/.test(rawS)) {
      return `${rawS.replace(/,/g, ".").replace(/\s+/g, "")}cm`;
    }
    return rawS;
  }

  if (!LENGTH_CATEGORIES.has(cat)) return "";
  const rawP = String(item?.p || "").trim();
  if (!rawP || rawP === "-") return "";

  const diamMatch = rawP.match(/\bD\s*(\d+(?:[.,]\d+)?)\s*(?:CM)?\b/i);
  if (diamMatch) {
    const d = parseFloat(diamMatch[1].replace(",", "."));
    if (Number.isFinite(d) && d >= 3 && d <= 15) {
      return `D${formatCompactLengthNum(d)}cm`;
    }
  }

  const rangeMatch = rawP.match(/\b(\d+(?:[.,]\d+)?)\s*-\s*(\d+(?:[.,]\d+)?)\s*$/);
  if (rangeMatch) {
    const a = parseFloat(rangeMatch[1].replace(",", "."));
    const b = parseFloat(rangeMatch[2].replace(",", "."));
    if (Number.isFinite(a) && Number.isFinite(b) && a >= 3 && b <= 90 && a <= b) {
      return `${formatCompactLengthNum(a)}-${formatCompactLengthNum(b)}cm`;
    }
  }

  const tailMatch = rawP.match(/\b(\d+(?:[.,]\d+)?)\s*$/);
  if (tailMatch) {
    const num = parseFloat(tailMatch[1].replace(",", "."));
    const minVal = cat === "KALUNG" ? 25 : 3;
    const maxVal = cat === "KALUNG" ? 90 : 30;
    if (Number.isFinite(num) && num >= minVal && num <= maxVal) {
      return `${formatCompactLengthNum(num)}cm`;
    }
  }

  return "";
}

/**
 * Normalize free-text item description (`n`) into a clean model label for stock breakdown grouping.
 */
export function extractCatalogModelLabel(item = {}) {
  let text = String(item?.n || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
  if (!text) return item?.hasDetail === false ? "Belum Sync Detail" : "Tanpa Nama";

  text = text.replace(CATEGORY_PREFIX_RE, "");
  for (const [pattern, replacement] of MODEL_TYPO_RULES) {
    text = text.replace(pattern, replacement);
  }
  text = text.replace(MODEL_NOISE_RE, " ").replace(/\s+/g, " ").trim();
  text = text.replace(/^[-X/\s]+|[-X/\s]+$/g, "").trim();

  if (!text) return "POLOS / UMUM";
  if (/\bHURUF\b|\bINISIAL\s+[A-Z]\b/.test(text)) return "HURUF";
  if (/\b(?:LOGAM MULIA|LM|ANTAM)\b/.test(text)) return "LOGAM MULIA";
  return text;
}

/**
 * Check whether an item matches an active breakdown summary filter chip/bar.
 */
export function matchesCatalogBreakdownFilter(item, activeFilter) {
  if (!activeFilter) return true;
  if (activeFilter.kind === "size") {
    if (activeFilter.key === "__kids__") return isChildOrEmptyRingSize(item);
    return !isChildOrEmptyRingSize(item) && String(item?.s || "").trim() === activeFilter.key;
  }
  if (activeFilter.kind === "model") {
    return extractCatalogModelLabel(item) === activeFilter.key;
  }
  if (activeFilter.kind === "modelSize") {
    return (
      extractCatalogModelLabel(item) === activeFilter.modelKey &&
      (resolveCatalogLengthLabel(item) || "__none__") === activeFilter.sizeKey
    );
  }
  if (activeFilter.kind === "detailType") {
    return (String(item?.detailType || "").trim().toUpperCase() || "__none__") === activeFilter.key;
  }
  if (activeFilter.kind === "otherModels") {
    return !activeFilter.excludedModels?.includes(extractCatalogModelLabel(item));
  }
  return true;
}

/**
 * Build client-side stock summary breakdown for the selected category (0 extra Firebase reads).
 */
export function buildCatalogBreakdown(items = [], category = "", { detailTypeLabels = {}, maxModels = 10 } = {}) {
  const cat = String(category || "").trim().toUpperCase();
  const list = Array.isArray(items) ? items : [];
  if (!cat || list.length === 0) return null;

  const totalItems = list.length;

  if (cat === "CINCIN") {
    const counts = new Map();
    for (const item of list) {
      const key = isChildOrEmptyRingSize(item) ? "__kids__" : String(item?.s || "").trim();
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const maxCount = Math.max(...counts.values(), 1);
    const rows = [...counts.entries()]
      .sort(([a], [b]) => compareLengthKeys(a, b))
      .map(([key, count]) => {
        const label = key === "__kids__" ? "Cincin Bayi / Anak" : `Uk ${key}`;
        return {
          key,
          label,
          count,
          pct: Math.round((count / totalItems) * 100),
          barPct: Math.max(4, Math.round((count / maxCount) * 100)),
          filter: { kind: "size", key, label },
        };
      });
    return { mode: "ring_size", category: cat, totalItems, rows };
  }

  if (LENGTH_CATEGORIES.has(cat)) {
    const modelMap = new Map();
    for (const item of list) {
      const mKey = extractCatalogModelLabel(item);
      const lKey = resolveCatalogLengthLabel(item) || "__none__";
      let bucket = modelMap.get(mKey);
      if (!bucket) {
        bucket = { key: mKey, count: 0, lengths: new Map() };
        modelMap.set(mKey, bucket);
      }
      bucket.count++;
      bucket.lengths.set(lKey, (bucket.lengths.get(lKey) || 0) + 1);
    }

    const sorted = [...modelMap.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key, "id"));
    const selected = sorted.slice(0, maxModels);
    const remaining = sorted.slice(maxModels);
    const otherItemsCount = remaining.reduce((sum, m) => sum + m.count, 0);
    const maxCount = Math.max(...selected.map((m) => m.count), 1);

    const rows = selected.map((m) => ({
      key: m.key,
      label: m.key,
      count: m.count,
      pct: Math.round((m.count / totalItems) * 100),
      barPct: Math.max(6, Math.round((m.count / maxCount) * 100)),
      filter: { kind: "model", key: m.key, label: m.key },
      lengths: [...m.lengths.entries()]
        .sort(([a], [b]) => compareLengthKeys(a, b))
        .map(([lKey, lCount]) => {
          const lLabel = lKey === "__none__" ? "Tanpa Panjang" : lKey;
          return {
            key: lKey,
            label: lLabel,
            count: lCount,
            filter: { kind: "modelSize", modelKey: m.key, sizeKey: lKey, label: `${m.key} · ${lLabel}` },
          };
        }),
    }));

    return {
      mode: "model_length",
      category: cat,
      totalItems,
      totalModels: sorted.length,
      otherModelsCount: remaining.length,
      otherItemsCount,
      otherFilter:
        remaining.length > 0
          ? { kind: "otherModels", excludedModels: selected.map((m) => m.key), label: "Model Lainnya" }
          : null,
      rows,
    };
  }

  if (MODEL_CATEGORIES.has(cat)) {
    const modelMap = new Map();
    for (const item of list) {
      const mKey = extractCatalogModelLabel(item);
      modelMap.set(mKey, (modelMap.get(mKey) || 0) + 1);
    }
    const sorted = [...modelMap.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id"));
    const selected = sorted.slice(0, maxModels);
    const remaining = sorted.slice(maxModels);
    const otherItemsCount = remaining.reduce((sum, [, c]) => sum + c, 0);
    const maxCount = Math.max(...selected.map(([, c]) => c), 1);

    const rows = selected.map(([key, count]) => ({
      key,
      label: key,
      count,
      pct: Math.round((count / totalItems) * 100),
      barPct: Math.max(6, Math.round((count / maxCount) * 100)),
      filter: { kind: "model", key, label: key },
    }));

    return {
      mode: "model",
      category: cat,
      totalItems,
      totalModels: sorted.length,
      otherModelsCount: remaining.length,
      otherItemsCount,
      otherFilter:
        remaining.length > 0
          ? { kind: "otherModels", excludedModels: selected.map(([key]) => key), label: "Model Lainnya" }
          : null,
      rows,
    };
  }

  if (DETAIL_TYPE_CATEGORIES.has(cat)) {
    const counts = new Map();
    for (const item of list) {
      const key = String(item?.detailType || "").trim().toUpperCase() || "__none__";
      counts.set(key, (counts.get(key) || 0) + 1);
    }
    const maxCount = Math.max(...counts.values(), 1);
    const rows = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "id"))
      .map(([key, count]) => {
        const label = key === "__none__" ? "Tanpa Sub-Tipe" : detailTypeLabels[key] || key;
        return {
          key,
          label,
          count,
          pct: Math.round((count / totalItems) * 100),
          barPct: Math.max(6, Math.round((count / maxCount) * 100)),
          filter: { kind: "detailType", key, label },
        };
      });
    return {
      mode: "detail_type",
      category: cat,
      totalItems,
      missingDetailsOnly: list.every((i) => !i.hasDetail),
      rows,
    };
  }

  return null;
}

/**
 * Build per-subtype (color / jewelry type) physical vs computer stock breakdown for a summary card.
 */
export function buildSummaryDetailBreakdown({
  category = "",
  detailMode = "default",
  types = [],
  labels = {},
  stockData = {},
  tableRows = [],
  barcodeDetailCountsByLocCat = null,
} = {}) {
  const cat = String(category || "").trim().toUpperCase();
  const mode = String(detailMode || "default").trim().toLowerCase();
  if (!cat || (mode !== "color" && mode !== "hala")) {
    return { detailMode: mode, rows: [], totalFisik: 0, totalKomputer: 0, totalDiff: 0 };
  }

  const configuredKeys = (Array.isArray(types) ? types : [])
    .map((t) => String(t || "").trim().toUpperCase())
    .filter(Boolean);
  const configuredSet = new Set(configuredKeys);

  const fisikByKey = Object.create(null);
  const kompByKey = Object.create(null);
  let fisikOther = 0;
  let kompOther = 0;

  const accumulateMap = (sourceMap, targetByKey, addOther) => {
    for (const [rawDt, rawVal] of Object.entries(sourceMap || {})) {
      const val = parseInt(rawVal, 10) || 0;
      if (val <= 0) continue;
      const dt = String(rawDt || "").trim().toUpperCase();
      if (dt && dt !== "__NONE__" && configuredSet.has(dt)) {
        targetByKey[dt] = (targetByKey[dt] || 0) + val;
      } else {
        addOther(val);
      }
    }
  };

  for (const row of Array.isArray(tableRows) ? tableRows : []) {
    const rawKey = String(row?.key || "").trim();
    if (!rawKey) continue;
    const locKey = canonicalizeLocation(rawKey).toLowerCase();

    if (locKey !== "barang-display" && barcodeDetailCountsByLocCat) {
      accumulateMap(barcodeDetailCountsByLocCat[locKey]?.[cat], fisikByKey, (v) => {
        fisikOther += v;
      });
      continue;
    }

    const item = stockData?.[rawKey]?.[category] || stockData?.[rawKey]?.[cat];
    if (!item) continue;
    if (item.details && Object.keys(item.details).length > 0) {
      accumulateMap(item.details, fisikByKey, (v) => {
        fisikOther += v;
      });
    } else {
      const qty = parseInt(item.quantity, 10) || 0;
      if (qty > 0) fisikOther += qty;
    }
  }

  const kompItem = stockData?.["stok-komputer"]?.[category] || stockData?.["stok-komputer"]?.[cat];
  if (kompItem) {
    const kompQty = parseInt(kompItem.quantity, 10) || 0;
    if (kompItem.details && Object.keys(kompItem.details).length > 0) {
      let kompDetailSum = 0;
      accumulateMap(kompItem.details, kompByKey, (v) => {
        kompOther += v;
        kompDetailSum += v;
      });
      kompDetailSum += Object.values(kompByKey).reduce((sum, v) => sum + v, 0);
      if (kompQty > kompDetailSum) {
        kompOther += kompQty - kompDetailSum;
      }
    } else if (kompQty > 0) {
      kompOther += kompQty;
    }
  }

  const rows = configuredKeys.map((key) => {
    const fisik = fisikByKey[key] || 0;
    const komputer = kompByKey[key] || 0;
    return {
      key,
      label: labels?.[key] || key,
      fisik,
      komputer,
      diff: fisik - komputer,
      isOther: false,
    };
  });

  if (fisikOther > 0 || kompOther > 0) {
    rows.push({
      key: "__LAINNYA__",
      label: "Lainnya / Tanpa Klasifikasi",
      fisik: fisikOther,
      komputer: kompOther,
      diff: fisikOther - kompOther,
      isOther: true,
    });
  }

  const totalFisik = rows.reduce((sum, r) => sum + r.fisik, 0);
  const totalKomputer = rows.reduce((sum, r) => sum + r.komputer, 0);

  return {
    detailMode: mode,
    rows,
    totalFisik,
    totalKomputer,
    totalDiff: totalFisik - totalKomputer,
  };
}
