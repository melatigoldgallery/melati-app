/**
 * Inventory Service — Brankas Stock Management (Floor-Scoped)
 * Collections: floors/{floorId}/stocks/{subDoc}, floors/{floorId}/dailyStockLogs/{date}, floors/{floorId}/daily_stock_reports/{date}
 */
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  arrayUnion,
  Timestamp,
  deleteField,
  runTransaction,
  where,
  limit,
  getCountFromServer,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { resolveCategoryFromPrefix } from "./mutasi-service";
import { db } from "@/config/firebase";
import { useWITA } from "@/composables/useWITA";
import { floorCollection, floorDoc } from "./floor-scope";
import { markCatalogLocDirty } from "./catalog-index-service";
import { getCachedSettings } from "./inventory-setting-service";
import { verifyStoredSecret } from "@/utils/security";
import {
  applyCategoryDecrementUpdate,
} from "../utils/catalog-search";
import {
  EXTERNAL_STOCK_KEYS,
  runSyncStockCounter,
  planDiscrepancyLakuMoves,
} from "../utils/inventory-ops";

// ── Constants ─────────────────────────────────────────────────────────────

export const MAIN_CATEGORIES = [
  "KALUNG",
  "LIONTIN",
  "ANTING",
  "CINCIN",
  "HALA & SDW",
  "GELANG",
  "GIWANG",
  "KENDARI & EMAS BALI",
  "BERLIAN",
];

export const SUB_CATEGORIES = [
  { key: "brankas", label: "Stok Brankas" },
  { key: "posting", label: "Belum Posting" },
  { key: "barang-display", label: "Display" },
  { key: "barang-rusak", label: "Rusak" },
  { key: "batu-lepas", label: "Batu Lepas" },
  { key: "manual", label: "Manual" },
  { key: "admin", label: "Admin" },
  { key: "DP", label: "DP" },
  { key: "lainnya", label: "Lainnya" },
];

export function getDynamicColorTypes() {
  const settings = getCachedSettings();
  if (settings && Array.isArray(settings.colorTypes)) {
    return settings.colorTypes.map(c => c.key);
  }
  return ["HIJAU", "BIRU", "PUTIH", "PINK", "KUNING"];
}

export function getDynamicColorLabels() {
  const settings = getCachedSettings();
  if (settings && Array.isArray(settings.colorTypes)) {
    const labels = {};
    settings.colorTypes.forEach(c => { labels[c.key] = c.label; });
    return labels;
  }
  return {
    HIJAU: "Hijau",
    BIRU: "Biru",
    PUTIH: "Putih",
    PINK: "Pink",
    KUNING: "Kuning",
  };
}

export function getDynamicHalaTypes() {
  const settings = getCachedSettings();
  if (settings && Array.isArray(settings.halaTypes)) {
    return settings.halaTypes.map(h => h.key);
  }
  return ["KA", "LA", "AN", "CA", "SA", "GA"];
}

export function getDynamicHalaLabels() {
  const settings = getCachedSettings();
  if (settings && Array.isArray(settings.halaTypes)) {
    const labels = {};
    settings.halaTypes.forEach(h => { labels[h.key] = h.label; });
    return labels;
  }
  return {
    KA: "Kalung",
    LA: "Liontin",
    AN: "Anting",
    CA: "Cincin",
    SA: "Giwang",
    GA: "Gelang",
  };
}

/** Categories that use color sub-types (KALUNG, LIONTIN) */
export const TYPED_CATS = ["KALUNG", "LIONTIN"];
/** Categories that use jewelry type sub-types (HALA, KENDARI) */
export const HALA_CATS = ["HALA", "HALA & SDW", "KENDARI & EMAS BALI"];
export const KETERANGAN_OPTS = [
  "Restok",
  "Laku",
  "Dipajang",
  "Sudah Posting",
  "Wishlist Customer",
  "Barang Rusak / Batu Lepas",
  "Kode Bermasalah",
  "Mutasi",
  "Keep Staff",
  "Salah Update",
  "Contoh Custom",
  "Owner",
];

const ALL_SUB_DOCS = [
  "brankas",
  "posting",
  "barang-display",
  "barang-rusak",
  "batu-lepas",
  "manual",
  "admin",
  "DP",
  "lainnya",
  "stok-komputer",
];

export const STOCK_DOCS = [...ALL_SUB_DOCS];

// Cache keys now include floorId to prevent cross-floor pollution
function getStaffCacheKey(floorId = "") {
  return `inventoryStaffOptionsCache:v2:${floorId || "default"}`;
}

const STAFF_CACHE_TTL = 24 * 60 * 60 * 1000;

function toInt(value) {
  return parseInt(value, 10) || 0;
}

function sanitizeDetails(types, details = {}) {
  const out = {};
  types.forEach((t) => {
    out[t] = Math.max(0, toInt(details[t]));
  });
  return out;
}

function totalFromDetails(details = {}) {
  return Object.values(details).reduce((sum, v) => sum + toInt(v), 0);
}

function getDetailTypes(mainCat) {
  if (TYPED_CATS.includes(mainCat)) return getDynamicColorTypes();
  if (HALA_CATS.includes(mainCat)) return getDynamicHalaTypes();
  return null;
}

function getDetailTypesByMode(detailType = "") {
  const normalized = String(detailType || "")
    .trim()
    .toLowerCase();
  if (normalized === "color") return getDynamicColorTypes();
  if (normalized === "hala") return getDynamicHalaTypes();
  return null;
}

function resolveDetailTypes(mainCat, detailType = "") {
  const normalized = String(detailType || "")
    .trim()
    .toLowerCase();
  if (normalized === "default") return null;
  return getDetailTypesByMode(normalized) || getDetailTypes(mainCat);
}

// ── Firestore Operations ───────────────────────────────────────────────────

/**
 * Fetch all stock sub-documents at once (floor-scoped).
 * @param {string} [floorId] - Optional floor ID; uses active floor if not provided
 * @returns {Object} { [subDoc]: { [mainCat]: { quantity, details, lastUpdated, history } } }
 */
export async function fetchAllStockData(floorId = "", stocksCollection = "stocks") {
  const result = {};
  const snap = await getDocs(floorCollection(db, stocksCollection, floorId));
  snap.forEach((docSnap) => {
    result[docSnap.id] = docSnap.data() || {};
  });

  const subDocs = stocksCollection === "externalStocks" ? [...EXTERNAL_STOCK_KEYS, "stok-komputer"] : ALL_SUB_DOCS;
  subDocs.forEach((id) => {
    if (!result[id]) result[id] = {};
  });

  return result;
}

export function subscribeStocksRealtime(onData, floorId = "", onError, stocksCollection = "stocks") {
  const ref = floorCollection(db, stocksCollection, floorId);
  const subDocs = stocksCollection === "externalStocks" ? [...EXTERNAL_STOCK_KEYS, "stok-komputer"] : ALL_SUB_DOCS;
  return onSnapshot(
    ref,
    (snap) => {
      const incoming = {};
      snap.forEach((d) => {
        incoming[d.id] = d.data() || {};
      });
      subDocs.forEach((id) => {
        if (!incoming[id]) incoming[id] = {};
      });
      onData(incoming);
    },
    (error) => {
      if (typeof onError === "function") onError(error);
    },
  );
}

export async function fetchStaffOptions({ force = false, floorId = "" } = {}) {
  const cacheKey = getStaffCacheKey(floorId);

  if (!force) {
    try {
      const raw = localStorage.getItem(cacheKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.timestamp && Array.isArray(parsed?.data)) {
          const age = Date.now() - parsed.timestamp;
          if (age < STAFF_CACHE_TTL) return parsed.data;
        }
      }
    } catch {
      // ignore malformed cache
    }
  }

  let result = [];
  try {
    const staffQuery = query(floorCollection(db, "salesStaff", floorId), orderBy("nama", "asc"));
    const snap = await getDocs(staffQuery);
    result = snap.docs
      .map((d) => d.data())
      .filter((data) => (data?.status || "active") === "active")
      .map((data) => (data?.nama || "").trim())
      .filter(Boolean);
  } catch {
    result = [];
  }

  // Floor-only mode: do not fallback to legacy global users collection.

  try {
    localStorage.setItem(
      cacheKey,
      JSON.stringify({
        timestamp: Date.now(),
        data: result,
      }),
    );
  } catch {
    // ignore cache write failure
  }

  return result;
}

/**
 * Update stock quantity for a specific (subDoc, mainCat) - Floor-Scoped.
 * Builds history, saves to Firestore, and logs to daily_stock_logs.
 *
 * @param {Object} opts
 * @param {string} opts.subDoc      - Firestore doc ID under stocks/
 * @param {string} opts.mainCat     - Main category key (KALUNG, CINCIN, etc.)
 * @param {number|null} opts.newQuantity  - Simple quantity (for non-typed categories)
 * @param {Object|null} opts.newDetails   - Detail map for typed categories
 * @param {string} opts.petugas     - Operator name
 * @param {string} opts.keterangan  - Reason/description
 * @param {string} [opts.detailType] - Optional detail mode override ("color" | "hala")
 * @param {string} [opts.floorId]    - Floor ID; uses active floor if not provided
 */
export async function updateStockItem({
  subDoc,
  mainCat,
  newQuantity,
  newDetails,
  petugas,
  keterangan,
  detailType = "",
  floorId = "",
  stocksCollection = "stocks",
  logsCollection = "dailyStockLogs",
}) {
  const { todayStringWITA } = useWITA();

  const ref = floorDoc(db, stocksCollection, subDoc, floorId);
  const snap = await getDoc(ref);
  const docData = snap.exists() ? snap.data() : {};
  const existing = docData[mainCat] || { quantity: 0, lastUpdated: null, history: [] };
  const beforeQty = toInt(existing.quantity);
  const now = new Date().toISOString();
  const detailTypes = resolveDetailTypes(mainCat, detailType);

  const updated = {
    quantity: 0,
    lastUpdated: now,
    history: Array.isArray(existing.history) ? [...existing.history] : [],
  };

  let detailChanges = [];

  if (newDetails != null && detailTypes) {
    const oldDetails = sanitizeDetails(detailTypes, existing.details || {});
    const nextDetails = sanitizeDetails(detailTypes, newDetails);
    
    if (existing.details) {
      Object.keys(existing.details).forEach((k) => {
        if (nextDetails[k] === undefined) {
          nextDetails[k] = deleteField();
        }
      });
    }

    updated.details = nextDetails;
    
    updated.quantity = Object.keys(nextDetails).reduce((sum, k) => {
      if (nextDetails[k] === deleteField()) return sum;
      return sum + toInt(nextDetails[k]);
    }, 0);

    detailChanges = detailTypes
      .map((type) => {
        const oldQty = toInt(oldDetails[type]);
        const newQty = toInt(nextDetails[type]);
        return {
          type,
          oldQty,
          newQty,
          diff: newQty - oldQty,
        };
      })
      .filter((it) => it.diff !== 0);
  } else {
    updated.quantity = Math.max(0, toInt(newQuantity));
    if (existing.details) updated.details = existing.details;
  }

  const afterQty = updated.quantity;
  const netChange = afterQty - beforeQty;
  const totalDiff = detailChanges.length
    ? detailChanges.reduce((sum, it) => sum + Math.abs(it.diff), 0)
    : Math.abs(netChange);

  if (petugas) {
    const historyEntry = {
      date: now,
      action: netChange > 0 ? "Tambah" : netChange < 0 ? "Kurangi" : "Update",
      quantity: totalDiff,
      oldQuantity: beforeQty,
      newQuantity: afterQty,
      petugas,
      keterangan: keterangan || "",
    };

    if (detailChanges.length) {
      historyEntry.items = detailChanges.map((it) => ({
        jewelryType: it.type,
        jewelryName: getDynamicColorLabels()[it.type] || getDynamicHalaLabels()[it.type] || it.type,
        quantity: it.diff,
        oldQuantity: it.oldQty,
        newQuantity: it.newQty,
      }));
    }

    updated.history.unshift(historyEntry);
    if (updated.history.length > 10) updated.history = updated.history.slice(0, 10);
  }

  await setDoc(ref, { [mainCat]: updated }, { merge: true });

  // Log to daily stock logs only if there is an actual change
  if (petugas && keterangan && netChange !== 0) {
    const dateStr = todayStringWITA();
    const logRef = floorDoc(db, logsCollection, dateStr, floorId);
    await setDoc(
      logRef,
      {
        date: dateStr,
        logs: arrayUnion({
          timestamp: Timestamp.now(),
          jenis: mainCat,
          lokasi: subDoc,
          action: netChange > 0 ? "tambah" : "kurangi",
          before: beforeQty,
          after: afterQty,
          quantity: Math.abs(netChange),
          userName: petugas,
          keterangan,
        }),
      },
      { merge: true },
    );
  }
}

/**
 * Atomically adjust stock in stocks/manual for one or more items/categories.
 * Aggregates changes in memory, reads stocks/manual exactly 1 time,
 * and updates multiple categories in a single write. 0 Cloud Functions overhead.
 *
 * @param {Object} opts
 * @param {string} opts.floorId
 * @param {Array<{ mainCat: string, detailType?: string, diff: number, barcode?: string }>} opts.deltas
 * @param {string} opts.petugas
 * @param {string} opts.keterangan
 * @param {import("firebase/firestore").Transaction} [opts.transaction]
 */
export async function batchAdjustManualStock({
  floorId = "",
  deltas = [],
  petugas = "System",
  keterangan = "Update Stok Manual",
  transaction = null,
}) {
  if (!Array.isArray(deltas) || deltas.length === 0) return;

  const { todayStringWITA } = useWITA();
  const dateStr = todayStringWITA();
  const now = new Date().toISOString();

  // 1. Group deltas by mainCat and detailType in memory first (KISS & DRY)
  const categoryDeltas = {};
  deltas.forEach((d) => {
    const cat = String(d.mainCat || "LAINNYA").toUpperCase();
    const diff = Number(d.diff) || 0;
    const detailType = d.detailType ? String(d.detailType).toUpperCase() : "";

    if (!categoryDeltas[cat]) {
      categoryDeltas[cat] = {
        totalDiff: 0,
        detailDiffs: {},
        barcodes: [],
        salesList: new Set(),
        notesList: new Set(),
      };
    }

    categoryDeltas[cat].totalDiff += diff;
    if (detailType) {
      categoryDeltas[cat].detailDiffs[detailType] = (categoryDeltas[cat].detailDiffs[detailType] || 0) + diff;
    }
    if (d.sales) {
      categoryDeltas[cat].salesList.add(String(d.sales).trim());
    }
    if (d.keterangan && d.keterangan !== keterangan) {
      categoryDeltas[cat].notesList.add(String(d.keterangan).trim());
    }
    if (d.barcode) {
      categoryDeltas[cat].barcodes.push({
        barcode: d.barcode,
        detailType,
        sales: d.sales || "",
        keterangan: d.keterangan || "",
        nama: d.nama || "",
      });
    }
  });

  const executeLogic = async (t) => {
    const stockRef = floorDoc(db, "stocks", "manual", floorId);
    const snap = await t.get(stockRef);
    const stockData = snap.exists() ? snap.data() : {};
    const updatedStockData = { ...stockData };
    const dailyLogs = [];

    Object.keys(categoryDeltas).forEach((cat) => {
      const catInfo = categoryDeltas[cat];
      const existing = stockData[cat] || { quantity: 0, lastUpdated: null, history: [] };
      const beforeQty = toInt(existing.quantity);
      const newQty = Math.max(0, beforeQty + catInfo.totalDiff);
      const detailMode = getCardDetailMode(cat);
      const detailTypes = resolveDetailTypes(cat, detailMode);

      const updatedCategory = {
        quantity: newQty,
        lastUpdated: now,
        history: Array.isArray(existing.history) ? [...existing.history] : [],
      };

      // Handle typed categories (details)
      if (detailTypes && Object.keys(catInfo.detailDiffs).length > 0) {
        const existingDetails = sanitizeDetails(detailTypes, existing.details || {});
        const nextDetails = { ...existingDetails };

        Object.keys(catInfo.detailDiffs).forEach((dt) => {
          const curDtQty = toInt(nextDetails[dt]);
          const dtDiff = catInfo.detailDiffs[dt];
          nextDetails[dt] = Math.max(0, curDtQty + dtDiff);
        });

        updatedCategory.details = nextDetails;
        updatedCategory.quantity = Object.values(nextDetails).reduce((s, v) => s + toInt(v), 0);
      } else if (existing.details) {
        updatedCategory.details = existing.details;
      }

      // Add history entry
      const netChange = updatedCategory.quantity - beforeQty;
      if (petugas && netChange !== 0) {
        const salesStr = catInfo.salesList.size > 0 ? Array.from(catInfo.salesList).join(", ") : "";
        const itemNotesStr = catInfo.notesList.size > 0 ? Array.from(catInfo.notesList).join("; ") : "";

        const historyEntry = {
          date: now,
          action: netChange > 0 ? "Tambah" : "Kurangi",
          quantity: Math.abs(netChange),
          oldQuantity: beforeQty,
          newQuantity: updatedCategory.quantity,
          petugas,
          sales: salesStr || petugas,
          keterangan,
          itemNotes: itemNotesStr || "",
        };

        if (catInfo.barcodes.length > 0) {
          historyEntry.barcodes = catInfo.barcodes.slice(0, 10);
          historyEntry.totalBarcodesCount = catInfo.barcodes.length;
        }

        updatedCategory.history.unshift(historyEntry);
        if (updatedCategory.history.length > 25) {
          updatedCategory.history = updatedCategory.history.slice(0, 25);
        }

        dailyLogs.push({
          timestamp: Timestamp.now(),
          jenis: cat,
          lokasi: "manual",
          action: netChange > 0 ? "tambah" : "kurangi",
          before: beforeQty,
          after: updatedCategory.quantity,
          quantity: Math.abs(netChange),
          userName: petugas,
          sales: salesStr || petugas,
          keterangan: itemNotesStr ? `${keterangan} - ${itemNotesStr}` : keterangan,
        });
      }

      updatedStockData[cat] = updatedCategory;
    });

    // Write updated stocks/manual
    t.set(stockRef, updatedStockData, { merge: true });

    // Write dailyStockLogs
    if (dailyLogs.length > 0) {
      const dailyLogRef = floorDoc(db, "dailyStockLogs", dateStr, floorId);
      t.set(
        dailyLogRef,
        {
          date: dateStr,
          logs: arrayUnion(...dailyLogs),
        },
        { merge: true },
      );
    }
  };

  if (transaction) {
    await executeLogic(transaction);
  } else {
    await runTransaction(db, async (t) => {
      await executeLogic(t);
    });
  }
}

export async function updateKomputerStock({
  mainCat,
  newQuantity,
  newDetails = null,
  detailType = "",
  floorId = "",
  stocksCollection = "stocks",
}) {
  const ref = floorDoc(db, stocksCollection, "stok-komputer", floorId);
  const snap = await getDoc(ref);
  const docData = snap.exists() ? snap.data() : {};
  const existing = docData[mainCat] || { quantity: 0, lastUpdated: null };

  const next = {
    quantity: Math.max(0, toInt(newQuantity)),
    lastUpdated: new Date().toISOString(),
  };

  // Support typed categories generically (color / hala)
  const detailTypes = resolveDetailTypes(mainCat, detailType);
  if (detailTypes && newDetails) {
    const details = sanitizeDetails(detailTypes, newDetails);
    
    if (existing.details) {
      Object.keys(existing.details).forEach((k) => {
        if (details[k] === undefined) {
          details[k] = deleteField();
        }
      });
    }

    next.details = details;
    
    next.quantity = Object.keys(details).reduce((sum, k) => {
      if (details[k] === deleteField()) return sum;
      return sum + toInt(details[k]);
    }, 0);
  } else if (detailTypes && existing.details) {
    next.details = sanitizeDetails(detailTypes, existing.details);
    next.quantity = totalFromDetails(next.details);
  }

  await setDoc(ref, { [mainCat]: next }, { merge: true });
}

// ── Computed Helpers (pure, no Firestore) ─────────────────────────────────

export function getCardDetailMode(mainCat) {
  const settings = getCachedSettings();
  if (settings && Array.isArray(settings.cards)) {
    const card = settings.cards.find(c => c.id === mainCat);
    if (card) {
      const mode = String(card.detailMode || "").trim().toLowerCase();
      if (mode === "color" || mode === "hala" || mode === "default") return mode;
      if (card.type === "color") return "color";
      if (card.type === "hala") return "hala";
      return "default";
    }
  }
  // Fallback to static defaults
  if (TYPED_CATS.includes(mainCat)) return "color";
  if (HALA_CATS.includes(mainCat)) return "hala";
  return "default";
}

/**
 * Calculate total physical stock for a mainCategory across all sub-docs.
 * @param {Object} stockData - result of fetchAllStockData()
 * @param {string} mainCat
 * @returns {number}
 */
export function calcFisikTotal(stockData, mainCat, subCategories = SUB_CATEGORIES, detailModeOverride = "") {
  const detailMode = detailModeOverride || getCardDetailMode(mainCat);
  const useDetails = detailMode === "color" || detailMode === "hala";

  return subCategories.reduce((sum, sub) => {
    const item = stockData[sub.key]?.[mainCat];
    if (!item) return sum;
    if (useDetails && item.details && Object.keys(item.details).length > 0) {
      return sum + Object.values(item.details).reduce((s, v) => s + (parseInt(v) || 0), 0);
    }
    return sum + (parseInt(item.quantity) || 0);
  }, 0);
}

/**
 * Compute Klop/Kurang/Lebih status comparing fisik total vs komputer.
 * @param {number} fisik
 * @param {number} komputer
 * @returns {{ label: string, cls: string }}
 */
export function getStockStatus(fisik, komputer) {
  if (fisik === komputer) return { label: "Klop", cls: "success" };
  if (fisik < komputer) return { label: `Kurang ${komputer - fisik}`, cls: "danger" };
  return { label: `Lebih ${fisik - komputer}`, cls: "warning" };
}

export async function cleanupDeletedDetailTypes({
  deletedColors = [],
  deletedHalas = [],
  floorId = "",
  currentStockData = {},
  stocksCollection = "stocks",
}) {
  if (deletedColors.length === 0 && deletedHalas.length === 0) return;

  for (const subDoc of Object.keys(currentStockData)) {
    const docData = currentStockData[subDoc];
    if (!docData) continue;

    let docChanged = false;
    const updatedDocData = {};

    for (const mainCat of Object.keys(docData)) {
      const item = docData[mainCat];
      if (item && item.details) {
        let itemChanged = false;
        const nextDetails = { ...item.details };
        const keysToDelete = [];

        deletedColors.forEach((col) => {
          if (nextDetails[col] !== undefined) {
            keysToDelete.push(col);
            itemChanged = true;
          }
        });

        deletedHalas.forEach((hala) => {
          if (nextDetails[hala] !== undefined) {
            keysToDelete.push(hala);
            itemChanged = true;
          }
        });

        if (itemChanged) {
          const nextQty = Object.keys(nextDetails).reduce((sum, k) => {
            if (keysToDelete.includes(k)) return sum;
            return sum + (parseInt(nextDetails[k], 10) || 0);
          }, 0);

          keysToDelete.forEach((key) => {
            nextDetails[key] = deleteField();
          });

          updatedDocData[mainCat] = {
            ...item,
            details: nextDetails,
            quantity: nextQty,
            lastUpdated: new Date().toISOString(),
          };
          docChanged = true;
        }
      }
    }

    if (docChanged) {
      const ref = floorDoc(db, stocksCollection, subDoc, floorId);
      await setDoc(ref, updatedDocData, { merge: true });
    }
  }
}

export async function fetchBarcodeDiscrepancies({ floorId = "", resolved = false, maxResults = 100 } = {}) {
  const colRef = floorCollection(db, "barcodeDiscrepancies", floorId);

  if (resolved === false) {
    const qUnresolved = query(colRef, where("resolved", "==", false));
    const snaps = await getDocs(qUnresolved);
    const list = [];
    snaps.forEach((docSnap) => {
      list.push({ ...docSnap.data(), id: docSnap.id });
    });
    return list.sort((a, b) => (b.detectedAt?.toMillis?.() || 0) - (a.detectedAt?.toMillis?.() || 0));
  }

  const safeLimit = Math.max(1, parseInt(maxResults, 10) || 100);
  const recentQuery = query(colRef, orderBy("detectedAt", "desc"), limit(safeLimit));

  if (resolved === null) {
    const [unresolvedSnaps, recentSnaps] = await Promise.all([
      getDocs(query(colRef, where("resolved", "==", false))),
      getDocs(recentQuery),
    ]);
    const byId = new Map();
    recentSnaps.forEach((docSnap) => {
      byId.set(docSnap.id, { ...docSnap.data(), id: docSnap.id });
    });
    unresolvedSnaps.forEach((docSnap) => {
      byId.set(docSnap.id, { ...docSnap.data(), id: docSnap.id });
    });
    return Array.from(byId.values()).sort(
      (a, b) => (b.detectedAt?.toMillis?.() || 0) - (a.detectedAt?.toMillis?.() || 0)
    );
  }

  const snaps = await getDocs(recentQuery);
  const results = [];
  snaps.forEach((docSnap) => {
    const data = docSnap.data();
    if (Boolean(data.resolved) === resolved) {
      results.push({ ...data, id: docSnap.id });
    }
  });
  return results;
}

export async function fetchBarcodeDiscrepanciesByMonth(floorId = "", monthStr = "") {
  if (!floorId || !/^\d{4}-\d{2}$/.test(String(monthStr || ""))) return [];
  const [year, month] = monthStr.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const startDate = new Date(`${monthStr}-01T00:00:00+08:00`);
  const endDate = new Date(`${monthStr}-${String(lastDay).padStart(2, "0")}T23:59:59.999+08:00`);
  const colRef = floorCollection(db, "barcodeDiscrepancies", floorId);
  const q = query(
    colRef,
    where("detectedAt", ">=", Timestamp.fromDate(startDate)),
    where("detectedAt", "<=", Timestamp.fromDate(endDate)),
    orderBy("detectedAt", "desc")
  );
  const snaps = await getDocs(q);
  const results = [];
  snaps.forEach((docSnap) => {
    results.push({ ...docSnap.data(), id: docSnap.id });
  });
  return results;
}

export async function resolveBarcodeDiscrepancy({
  floorId = "",
  discrepancyId = "",
  resolvedBy = "",
  note = ""
}) {
  if (!discrepancyId) throw new Error("Discrepancy ID wajib diisi.");

  await runTransaction(db, async (transaction) => {
    // 1. Ambil dokumen discrepancy
    const discRef = floorDoc(db, "barcodeDiscrepancies", discrepancyId, floorId);
    const discSnap = await transaction.get(discRef);
    if (!discSnap.exists()) {
      throw new Error("Dokumen selisih tidak ditemukan.");
    }
    const discData = discSnap.data();
    if (discData.resolved) {
      throw new Error("Dokumen selisih ini sudah diselesaikan sebelumnya.");
    }

    const barcodeId = discData.barcode;
    const webLocation = getCanonicalLocationKey(discData.webLocation || "barang-display");

    // 2. Ambil dokumen barcode
    const barcodeRef = floorDoc(db, "barcodes", barcodeId, floorId);
    const barcodeSnap = await transaction.get(barcodeRef);
    if (!barcodeSnap.exists()) {
      throw new Error(`Barcode ${barcodeId} tidak ditemukan di database.`);
    }
    const barcodeData = barcodeSnap.data();

    // 3. Ambil dokumen stok untuk webLocation
    const stockRef = floorDoc(db, "stocks", webLocation, floorId);
    const stockSnap = await transaction.get(stockRef);
    const stockData = stockSnap.exists() ? stockSnap.data() : {};

    const category = barcodeData.category;
    const detailType = barcodeData.detailType ? String(barcodeData.detailType).trim().toUpperCase() : "";

    // 4. Update status barcode ke 'laku'
    transaction.update(barcodeRef, {
      location: "laku",
      in_display: false,
      in_mutasi: true,
      lastUpdated: Timestamp.now()
    });

    // 5. Potong stok pada webLocation
    const updatedStockData = { ...stockData };
    const existingCat = updatedStockData[category] || { quantity: 0, lastUpdated: null, history: [] };
    const { currentQty, newQty, updatedCategory } = applyCategoryDecrementUpdate(existingCat, {
      count: 1,
      detailCounts: detailType ? { [detailType]: 1 } : {},
      petugas: resolvedBy,
      keterangan: `Resolusi Selisih: ${note}`,
      origin: webLocation,
      destination: "laku",
      barcodes: [{ barcode: barcodeId, detailType }],
      timestampIso: new Date().toISOString(),
    });

    updatedStockData[category] = updatedCategory;
    transaction.set(stockRef, updatedStockData, { merge: true });

    // 6. Update status discrepancy
    transaction.update(discRef, {
      resolved: true,
      resolvedAt: Timestamp.now(),
      resolvedBy,
      resolutionNote: note
    });

    // 7. Buat dokumen baru di barcodeMutationLogs
    const logRef = doc(floorCollection(db, "barcodeMutationLogs", floorId));
    transaction.set(logRef, {
      id: logRef.id,
      barcodeIds: [barcodeId],
      barcodes: [{ barcode: barcodeId, category, detailType, origin: webLocation }],
      barcode: barcodeId,
      category,
      detailType: detailType || null,
      origin: webLocation,
      destination: "laku",
      pemindah: resolvedBy,
      status: "approved",
      notes: `Resolusi Selisih: ${note}`,
      timestamp: Timestamp.now()
    });

    // 8. Tulis ke dailyStockLogs
    const dateStr = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Makassar" });
    const dailyLogRef = floorDoc(db, "dailyStockLogs", dateStr, floorId);
    
    const newLogItem = {
      timestamp: Timestamp.now(),
      jenis: category,
      lokasi: webLocation,
      action: "kurangi",
      before: currentQty,
      after: newQty,
      quantity: 1,
      userName: resolvedBy,
      keterangan: `Resolusi Selisih: ${note}`
    };

    transaction.set(dailyLogRef, {
      date: dateStr,
      logs: arrayUnion(newLogItem)
    }, { merge: true });
  });

  markCatalogLocDirty(floorId);
}

export async function fetchBarcodeCategory(floorId, barcodeId) {
  try {
    const docRef = floorDoc(db, "barcodes", barcodeId, floorId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data().category || "-";
    }
  } catch (e) {
    console.error("Gagal mengambil kategori barcode:", e);
  }
  return "-";
}

export function subscribeBarcodeDiscrepancies(floorId, onData, onError) {
  const colRef = floorCollection(db, "barcodeDiscrepancies", floorId);
  const q = query(colRef, orderBy("detectedAt", "desc"), limit(50));
  return onSnapshot(q, (snap) => {
    const results = [];
    snap.forEach((docSnap) => {
      results.push({ id: docSnap.id, ...docSnap.data() });
    });
    onData(results);
  }, onError);
}

export async function fetchDailySyncStatsByDate(floorId, dateId) {
  if (!floorId || !dateId) throw new Error("Floor ID and Date ID are required.");
  try {
    const docRef = floorDoc(db, "syncDailyStats", dateId, floorId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data();
    }
  } catch (e) {
    console.error("Gagal mengambil statistik sinkronisasi harian:", e);
    throw e;
  }
  return null;
}

/**
 * Verifikasi kode akses input barang baru ke display (settings/passwords.inputBaruDisplay)
 */
export async function verifyInputBaruPassword(inputPassword, floorId = "") {
  try {
    const snap = await getDoc(floorDoc(db, "settings", "passwords", floorId));
    if (!snap.exists()) return verifyStoredSecret(inputPassword, "admin123");
    const stored = snap.data().inputBaruDisplay ?? "admin123";
    return verifyStoredSecret(inputPassword, stored, { allowLegacyBase64: true });
  } catch (err) {
    console.error("Gagal verifikasi kode akses input baru:", err);
    return false;
  }
}


function recordStockResolutionInTx(transaction, floorId, originCatMap, { currentUser, keterangan, destination = "laku", stockSnapsByLoc }) {
  const dateStr = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Makassar" });
  const dailyLogs = [];
  const nowIso = new Date().toISOString();

  for (const [locKey, catMap] of Object.entries(originCatMap)) {
    const stockSnap = stockSnapsByLoc[locKey];
    const currentStockData = stockSnap?.exists() ? stockSnap.data() || {} : {};
    const stockPatch = {};

    for (const [cat, delta] of Object.entries(catMap)) {
      const existingCat = currentStockData[cat] || { quantity: 0, lastUpdated: null, history: [], details: {} };
      const note = typeof keterangan === "function" ? keterangan(delta, locKey, cat) : keterangan;
      const { currentQty, newQty, updatedCategory } = applyCategoryDecrementUpdate(existingCat, {
        count: delta.count,
        detailCounts: delta.details,
        petugas: currentUser,
        keterangan: note,
        origin: locKey,
        destination,
        timestampIso: nowIso,
      });
      stockPatch[cat] = updatedCategory;
      dailyLogs.push({
        timestamp: Timestamp.now(),
        jenis: cat,
        lokasi: locKey,
        action: "kurangi",
        before: currentQty,
        after: newQty,
        quantity: delta.count,
        userName: currentUser,
        keterangan: note,
      });
    }

    if (Object.keys(stockPatch).length > 0) {
      transaction.set(floorDoc(db, "stocks", locKey, floorId), stockPatch, { merge: true });
    }
  }

  if (dailyLogs.length > 0) {
    transaction.set(
      floorDoc(db, "dailyStockLogs", dateStr, floorId),
      { date: dateStr, logs: arrayUnion(...dailyLogs) },
      { merge: true }
    );
  }
}

function recordMutationLogInTx(transaction, floorId, movedBarcodes, { pemindah, notes, destination = "laku" }) {
  if (!Array.isArray(movedBarcodes) || movedBarcodes.length === 0) return;
  const logRef = doc(floorCollection(db, "barcodeMutationLogs", floorId));
  const ids = movedBarcodes.map((m) => m.barcode);
  const first = movedBarcodes[0];
  transaction.set(logRef, {
    id: logRef.id,
    barcodeIds: ids,
    barcodes: movedBarcodes.map((m) => ({
      barcode: m.barcode,
      category: m.category,
      detailType: m.detailType || null,
      origin: m.origin,
    })),
    barcode: ids.length === 1 ? ids[0] : `GABUNGAN (${ids.length} BARANG)`,
    category: ids.length === 1 ? first.category : "CAMPURAN",
    detailType: ids.length === 1 ? first.detailType || null : null,
    origin: first.origin,
    destination,
    pemindah,
    status: "approved",
    notes,
    timestamp: Timestamp.now(),
  });
}

/**
 * Menyelesaikan 1 barcode spesifik dari syncDailyStats secara atomik.
 */
export async function resolveSingleSyncItem(floorId, item, dateId, currentUser = "Supervisor") {
  if (!floorId || !item?.barcode) throw new Error("Floor ID dan Barcode wajib diisi.");

  const bc = String(item.barcode).trim().toUpperCase();
  const activeRef = floorDoc(db, "barcodes", bc, floorId);
  const histRef = floorDoc(db, "barcodesHistory", bc, floorId);
  const statsRef = dateId ? floorDoc(db, "syncDailyStats", dateId, floorId) : null;

  const qDisc = query(
    floorCollection(db, "barcodeDiscrepancies", floorId),
    where("barcode", "==", bc),
    where("resolved", "==", false)
  );
  const discQuerySnap = await getDocs(qDisc);
  const discRefs = discQuerySnap.docs.map((d) => d.ref);

  await runTransaction(db, async (transaction) => {
    const [activeSnap, histSnap, statsSnap, ...discSnaps] = await Promise.all([
      transaction.get(activeRef),
      transaction.get(histRef),
      statsRef ? transaction.get(statsRef) : Promise.resolve(null),
      ...discRefs.map((ref) => transaction.get(ref)),
    ]);

    const isHistory = !activeSnap.exists() && histSnap.exists();
    const barcodeData = activeSnap.exists() ? activeSnap.data() : histSnap.exists() ? histSnap.data() : {};
    const cat = (barcodeData.category || resolveCategoryFromPrefix(bc).mainCat || "CINCIN").toUpperCase();
    const detailType = barcodeData.detailType || null;
    const rawOrigin = String(barcodeData.location || item.webLocation || "barang-display").trim();
    const canonicalOrigin = getCanonicalLocationKey(rawOrigin);
    const shouldMoveToLaku = getCanonicalLocationKey(barcodeData.location || "") !== "laku";

    const stockRef = canonicalOrigin && canonicalOrigin !== "laku"
      ? floorDoc(db, "stocks", canonicalOrigin, floorId)
      : null;
    const stockSnap = stockRef && shouldMoveToLaku ? await transaction.get(stockRef) : null;

    if (shouldMoveToLaku) {
      transaction.set(
        activeRef,
        {
          ...barcodeData,
          barcode: bc,
          category: cat,
          detailType,
          location: "laku",
          in_display: false,
          in_mutasi: true,
          lastUpdated: serverTimestamp(),
        },
        { merge: true }
      );
      if (isHistory) transaction.delete(histRef);

      if (stockSnap?.exists()) {
        const detailCounts = detailType ? { [detailType]: 1 } : {};
        recordStockResolutionInTx(
          transaction,
          floorId,
          { [canonicalOrigin]: { [cat]: { count: 1, details: detailCounts } } },
          {
            currentUser,
            keterangan: `Resolusi Sinkronisasi Desktop: ${bc} (Faktur: ${item.invoice_no || "-"})`,
            stockSnapsByLoc: { [canonicalOrigin]: stockSnap },
          }
        );
      }

      recordMutationLogInTx(
        transaction,
        floorId,
        [{ barcode: bc, category: cat, detailType, origin: canonicalOrigin || "barang-display" }],
        {
          pemindah: currentUser,
          notes: `Resolusi Sinkronisasi Desktop: ${bc} (Faktur: ${item.invoice_no || "-"})`,
        }
      );
    }

    if (statsSnap?.exists()) {
      const statsData = statsSnap.data() || {};
      const items = [...(statsData.items || [])];
      const targetItem = items.find(
        (it) => it.barcode === bc && (it.status === "ignored" || it.status === "discrepancy")
      );
      if (targetItem) {
        const oldStatus = targetItem.status;
        targetItem.status = "matched";
        targetItem.resolvedAt = new Date().toISOString();
        targetItem.resolvedBy = currentUser;

        const curIgnored = parseInt(statsData.salesIgnored, 10) || 0;
        const curDisc = parseInt(statsData.salesDiscrepancy, 10) || 0;
        const curMatched = parseInt(statsData.salesMatched, 10) || 0;

        transaction.update(statsRef, {
          items,
          salesIgnored: oldStatus === "ignored" ? Math.max(0, curIgnored - 1) : curIgnored,
          salesDiscrepancy: oldStatus === "discrepancy" ? Math.max(0, curDisc - 1) : curDisc,
          salesMatched: curMatched + 1,
        });
      }
    }

    discSnaps.forEach((dSnap) => {
      if (dSnap.exists() && !dSnap.data()?.resolved) {
        transaction.update(dSnap.ref, {
          resolved: true,
          resolvedAt: serverTimestamp(),
          resolvedBy: currentUser,
          resolutionNote: "Penjualan Kasir Desktop (Otomatis Laku)",
        });
      }
    });
  });

  markCatalogLocDirty(floorId);
  return { success: true };
}

export const resolveSingleIgnoredSyncBarcode = resolveSingleSyncItem;

/**
 * Menyelesaikan SEMUA dokumen selisih barcode (barcodeDiscrepancies) yang belum selesai (unresolved)
 * secara atomik per chunk transaksi, memindahkan barcode ke 'laku', memotong stocks/{origin},
 * mencatat barcodeMutationLogs & dailyStockLogs, serta memicu sync katalog.
 */
export async function resolveAllBarcodeDiscrepancies(floorId, currentUser = "Supervisor") {
  if (!floorId) throw new Error("Floor ID is required.");

  const discCol = floorCollection(db, "barcodeDiscrepancies", floorId);
  const qDisc = query(discCol, where("resolved", "==", false));
  const snap = await getDocs(qDisc);

  if (snap.empty) {
    return { success: true, count: 0, message: "Tidak ada selisih stok yang belum selesai." };
  }

  const allDiscDocs = snap.docs;
  const txChunkSize = 50;
  let resolvedCount = 0;

  for (let i = 0; i < allDiscDocs.length; i += txChunkSize) {
    const chunkDocs = allDiscDocs.slice(i, i + txChunkSize);

    await runTransaction(db, async (transaction) => {
      const discSnaps = await Promise.all(chunkDocs.map((d) => transaction.get(d.ref)));
      const unresolvedDiscs = discSnaps
        .filter((dSnap) => dSnap.exists() && !dSnap.data()?.resolved)
        .map((dSnap) => ({ ref: dSnap.ref, ...(dSnap.data() || {}) }));

      if (unresolvedDiscs.length === 0) return;

      const uniqueBarcodes = [...new Set(unresolvedDiscs.map((d) => String(d.barcode || "").trim().toUpperCase()).filter(Boolean))];
      const activeRefs = uniqueBarcodes.map((bc) => floorDoc(db, "barcodes", bc, floorId));
      const histRefs = uniqueBarcodes.map((bc) => floorDoc(db, "barcodesHistory", bc, floorId));

      const [activeSnaps, histSnaps] = await Promise.all([
        Promise.all(activeRefs.map((ref) => transaction.get(ref))),
        Promise.all(histRefs.map((ref) => transaction.get(ref))),
      ]);

      const barcodeStatesByCode = {};
      uniqueBarcodes.forEach((bc, idx) => {
        const activeSnap = activeSnaps[idx];
        const histSnap = histSnaps[idx];
        const isHistory = !activeSnap.exists() && histSnap.exists();
        const data = activeSnap.exists() ? activeSnap.data() : histSnap.exists() ? histSnap.data() : {};
        barcodeStatesByCode[bc] = { isHistory, data };
      });

      const { moves, stockDeltas } = planDiscrepancyLakuMoves({
        unresolvedDiscs,
        barcodeStatesByCode,
        canonicalizeLoc: getCanonicalLocationKey,
        resolveFallbackCategory: (bc) => resolveCategoryFromPrefix(bc).mainCat,
      });

      const barcodesToLaku = moves.map((move) => {
        const idx = uniqueBarcodes.indexOf(move.barcode);
        return {
          ...move,
          activeRef: activeRefs[idx],
          histRef: histRefs[idx],
        };
      });

      const originLocs = Object.keys(stockDeltas);
      const stockSnaps = await Promise.all(
        originLocs.map((loc) => transaction.get(floorDoc(db, "stocks", loc, floorId)))
      );
      const stockSnapsByLoc = {};
      originLocs.forEach((loc, idx) => {
        stockSnapsByLoc[loc] = stockSnaps[idx];
      });

      barcodesToLaku.forEach((b) => {
        transaction.set(
          b.activeRef,
          {
            ...b.originalData,
            barcode: b.barcode,
            category: b.category,
            detailType: b.detailType || null,
            location: "laku",
            in_display: false,
            in_mutasi: true,
            lastUpdated: serverTimestamp(),
          },
          { merge: true }
        );
        if (b.isHistory) {
          transaction.delete(b.histRef);
        }
      });

      recordStockResolutionInTx(transaction, floorId, stockDeltas, {
        currentUser,
        keterangan: (delta) => `Penyelesaian Selisih Massal Desktop: Terjual (${delta.count} Barang)`,
        stockSnapsByLoc,
      });

      recordMutationLogInTx(transaction, floorId, barcodesToLaku, {
        pemindah: currentUser,
        notes: `Penyelesaian Selisih Massal Desktop: Terjual (${barcodesToLaku.length} Barang)`,
      });

      unresolvedDiscs.forEach((disc) => {
        transaction.update(disc.ref, {
          resolved: true,
          resolvedAt: serverTimestamp(),
          resolvedBy: currentUser,
          resolutionNote: "Penjualan Kasir Desktop (Otomatis Laku)",
        });
      });

      resolvedCount += unresolvedDiscs.length;
    });
  }

  markCatalogLocDirty(floorId);

  return {
    success: true,
    count: resolvedCount,
    message: `Berhasil menyelesaikan ${resolvedCount} selisih stok dan memindahkannya ke status Laku.`,
  };
}

// ── Multi-PC & Location Synchronization Helpers ─────────────────────────────

/**
 * Normalisasi variasi alias lokasi agar query Firestore mencakup semua key padanan.
 */
export function getCanonicalLocationVariants(locKey) {
  const clean = String(locKey || "").trim().toLowerCase();
  if (clean === "barang-display" || clean === "display") return ["barang-display", "display"];
  if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return ["posting", "belum-posting", "belum_posting"];
  if (clean === "sudah-posting" || clean === "sudah_posting") return ["sudah-posting", "sudah_posting"];
  if (clean === "barang-rusak" || clean === "rusak") return ["barang-rusak", "rusak"];
  return [locKey];
}

/**
 * Mengembalikan key kanonikal tunggal untuk dokumen database (stocks/{loc}).
 */
export function getCanonicalLocationKey(locKey) {
  const clean = String(locKey || "").trim().toLowerCase();
  if (clean === "barang-display" || clean === "display") return "barang-display";
  if (clean === "posting" || clean === "belum-posting" || clean === "belum_posting") return "posting";
  if (clean === "sudah-posting" || clean === "sudah_posting") return "sudah-posting";
  if (clean === "barang-rusak" || clean === "rusak") return "barang-rusak";
  return locKey;
}

/**
 * Menandai index katalog lokal perlu sinkronisasi ulang setelah mutasi/perubahan stok.
 */
export function invalidateBarcodeCache(floorId = "") {
  markCatalogLocDirty(floorId);
}

/**
 * Sinkronisasi counter stok dari total riil dokumen barcodes menggunakan getCountFromServer.
 */
export async function syncStockCounterFromBarcodes(floorId, mainCat, location, petugas = "Supervisor") {
  if (!floorId || !mainCat || !location) throw new Error("floorId, mainCat, dan location wajib diisi.");

  const canonicalLoc = getCanonicalLocationKey(location);
  const locVariants = getCanonicalLocationVariants(location);
  const catUpper = String(mainCat).trim().toUpperCase();
  const colRef = floorCollection(db, "barcodes", floorId);
  const stockDocRef = floorDoc(db, "stocks", canonicalLoc, floorId);

  const detailMode = getCardDetailMode(mainCat);
  const rawDetailTypes = detailMode === "default" ? null : resolveDetailTypes(catUpper, detailMode);
  const detailTypes = Array.isArray(rawDetailTypes)
    ? [...new Set(rawDetailTypes.map((dt) => String(dt || "").trim().toUpperCase()).filter(Boolean))]
    : null;

  return runSyncStockCounter({
    mainCat,
    canonicalLoc,
    petugas,
    detailTypes,
    countTotal: async () => {
      const qCount = query(
        colRef,
        where("category", "==", catUpper),
        where("location", "in", locVariants)
      );
      const countSnap = await getCountFromServer(qCount);
      return countSnap.data().count;
    },
    countDetailType: async (dt) => {
      const dtUpper = String(dt || "").trim().toUpperCase();
      const qType = query(
        colRef,
        where("category", "==", catUpper),
        where("detailType", "==", dtUpper),
        where("location", "in", locVariants)
      );
      const snap = await getCountFromServer(qType);
      return snap.data().count;
    },
    readStockDoc: async () => {
      const stockSnap = await getDoc(stockDocRef);
      return stockSnap.exists() ? stockSnap.data() : {};
    },
    writeStockDoc: (updatedCat) => setDoc(stockDocRef, { [mainCat]: updatedCat }, { merge: true }),
    deleteFieldSentinel: () => deleteField(),
    onAfterSync: () => invalidateBarcodeCache(floorId),
  });
}
