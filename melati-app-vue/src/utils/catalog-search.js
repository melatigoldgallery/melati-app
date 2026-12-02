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
