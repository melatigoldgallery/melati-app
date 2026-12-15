import { httpsCallable } from "firebase/functions";
import { functions } from "@/config/firebase";
import { query, where, getDocs, writeBatch, Timestamp } from "firebase/firestore";
import { db } from "@/config/firebase";
import { floorCollection } from "./floor-scope";
import { resolveCategoryFromPrefix } from "./mutasi-service";
import { markCatalogLocDirty } from "./catalog-index-service";
import { useBarcodeDiscrepancies } from "@/composables/useBarcodeDiscrepancies";
import {
  canSkipDiscrepancyAutoResolve,
  runAutoResolveDiscrepancies,
} from "../utils/inventory-ops";

export function parseBarcodes(text) {
  if (!text) return [];
  return text.split(/[\s\n,;]+/).map(b => b.trim().toUpperCase()).filter(Boolean);
}

export function parseBarcodeDetails(code, data) {
  const cleanCode = String(code || "").trim().toUpperCase();
  const resolved = resolveCategoryFromPrefix(
    cleanCode,
    data?.namaBarang || data?.nama || "",
    data?.jenisPrefix || ""
  );

  return {
    mainCat: resolved.mainCat,
    subType: resolved.detailType,
    namaBarang: data?.namaBarang || data?.nama || "",
    kadar: data?.kadar || "-",
    berat: Number(data?.berat) || 0,
  };
}

export async function checkBarcodesStatus(barcodes, floorId, { skipHistory = false } = {}) {
  const callable = httpsCallable(functions, "checkBarcodesStatus");
  const res = await callable({ barcodes, floorId, skipHistory });
  return res.data;
}

export async function autoResolveDiscrepancies(floorId, barcodeIds, destination, pemindah) {
  if (!barcodeIds || barcodeIds.length === 0) return;
  try {
    const colRef = floorCollection(db, "barcodeDiscrepancies", floorId);
    const store = useBarcodeDiscrepancies();

    const result = await runAutoResolveDiscrepancies({
      floorId,
      barcodeIds,
      pemindah,
      nowValue: Timestamp.now(),
      shouldSkip: (fId) =>
        canSkipDiscrepancyAutoResolve(
          {
            isSubscribed: store.isSubscribed.value,
            loading: store.loading.value,
            currentFloorId: store.currentFloorId.value,
            subscribedCount: store.discrepancies.value.length,
            unresolvedCount: store.unresolvedCount.value,
          },
          fId
        ),
      fetchUnresolvedRefsByChunk: async (chunk) => {
        const q = query(
          colRef,
          where("barcode", "in", chunk),
          where("resolved", "==", false)
        );
        const snaps = await getDocs(q);
        return snaps.docs.map((docSnap) => docSnap.ref);
      },
      commitRefChunk: async (refs, payload) => {
        const batch = writeBatch(db);
        refs.forEach((ref) => batch.update(ref, payload));
        await batch.commit();
      },
    });

    if (result.resolvedCount > 0) {
      console.log(`Auto resolved ${result.resolvedCount} discrepancy record(s)`);
    }
  } catch (e) {
    console.error("Gagal auto-resolve discrepancy:", e);
  }
}

export async function executeBarcodeMutation({ barcodes, origin, destination, pemindah, notes, floorId, defaultDetailType, category, allowCategoryOverride, allowNewBarcode, allowInPlaceMetadataSync = false }) {
  const callable = httpsCallable(functions, "executeBarcodeMutation");
  const res = await callable({ barcodes, origin, destination, pemindah, notes, floorId, defaultDetailType, category, allowCategoryOverride, allowNewBarcode, allowInPlaceMetadataSync });

  if (res.data?.success && ["barang-display", "laku", "mutasi"].includes(destination)) {
    const barcodeIds = barcodes.map(b => typeof b === "string" ? b : b.barcode).filter(Boolean);
    autoResolveDiscrepancies(floorId, barcodeIds, destination, pemindah).catch(console.error);
  }

  return res.data;
}


export async function deleteSingleBarcode({ barcodeId, floorId }) {
  const callable = httpsCallable(functions, "deleteSingleBarcode");
  const res = await callable({ barcodeId, floorId });
  if (res.data?.success) markCatalogLocDirty(floorId);
  return res.data;
}

export async function deleteBarcodesBatch({ barcodes, floorId }) {
  const callable = httpsCallable(functions, "deleteBarcodesBatch");
  const res = await callable({ barcodes, floorId });
  if (res.data?.success) markCatalogLocDirty(floorId);
  return res.data;
}

export async function revertMutationLog({ logId, floorId, accessCode = "" }) {
  const callable = httpsCallable(functions, "revertMutationLog");
  const res = await callable({ logId, floorId, accessCode });
  if (res.data?.success) markCatalogLocDirty(floorId);
  return res.data;
}

// Force reload cache
