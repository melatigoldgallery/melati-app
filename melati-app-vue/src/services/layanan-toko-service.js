import { doc, getDoc, setDoc } from "firebase/firestore";
import { ref as storageRef, uploadBytesResumable, getDownloadURL, deleteObject } from "firebase/storage";
import { auth, db, storage } from "@/config/firebase";
import { DEFAULT_LAYANAN_TOKO } from "@/config/toko-defaults";

function getLayananDoc() {
  return doc(db, "settings", "layananToko");
}

export async function ensureLayananToko() {
  const docRef = getLayananDoc();
  const snap = await getDoc(docRef);

  // If global document exists and was already migrated/initialized, return it immediately
  if (snap.exists() && snap.data().migratedFromL2) {
    return snap.data();
  }

  // Seamless migration: try to read from L2 first to migrate it to global
  let initialData = { ...DEFAULT_LAYANAN_TOKO };
  let migrated = false;
  try {
    const legacyDocRef = doc(db, "floors", "L2", "settings", "layananToko");
    const legacySnap = await getDoc(legacyDocRef);
    if (legacySnap.exists()) {
      initialData = legacySnap.data();
      migrated = true;
    }
  } catch (err) {
    console.warn("Gagal migrasi data layanan dari L2:", err);
  }

  const now = new Date().toISOString();
  const finalData = {
    ...initialData,
    migratedFromL2: true,
    lastUpdated: now,
    updatedBy: auth.currentUser?.email || "System (Initial/Migration)",
  };

  await setDoc(docRef, finalData);
  if (migrated) {
    console.log("Sukses migrasi data layanan toko dari L2 ke Global");
  }
  return finalData;
}

export async function fetchLayananToko() {
  return await ensureLayananToko();
}

export async function saveLayananToko(payload, updatedBy = "System") {
  const docRef = getLayananDoc();
  const now = new Date().toISOString();
  await setDoc(docRef, {
    ongkosServis: payload.ongkosServis || [],
    barangBisaServis: payload.barangBisaServis || [],
    barangTidakBisaServis: payload.barangTidakBisaServis || [],
    hargaAksesoris: payload.hargaAksesoris || [],
    barangCustomServis: payload.barangCustomServis || [],
    opsSOP: payload.opsSOP || "",
    opsTopics: payload.opsTopics || [],
    allowedEditors: payload.allowedEditors || [],
    migratedFromL2: true,
    lastUpdated: now,
    updatedBy: updatedBy || auth.currentUser?.email || "System",
  });
}

async function convertHeicToJpeg(file) {
  if (typeof window === "undefined") return file;
  if (!window.heic2any) {
    await new Promise((resolve, reject) => {
      const existing = document.querySelector('script[src*="heic2any"]');
      if (existing) {
        existing.addEventListener("load", resolve);
        existing.addEventListener("error", reject);
        return;
      }
      const script = document.createElement("script");
      script.src = "https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js";
      script.onload = resolve;
      script.onerror = () => reject(new Error("Gagal memuat modul konversi gambar HEIC"));
      document.head.appendChild(script);
    });
  }

  const result = await window.heic2any({
    blob: file,
    toType: "image/jpeg",
    quality: 0.85,
  });
  const blob = Array.isArray(result) ? result[0] : result;
  const baseName = String(file.name || "image").replace(/\.[^/.]+$/, "");
  return new File([blob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
}

async function optimizeImageForUpload(file, maxSide = 1600, quality = 0.82) {
  if (!file) return file;

  let currentFile = file;
  const ext = String(file.name || "").split(".").pop().toLowerCase();
  const isHeic = ["heic", "heif"].includes(ext) || ["image/heic", "image/heif"].includes(String(file.type || "").toLowerCase());

  if (isHeic) {
    try {
      currentFile = await convertHeicToJpeg(file);
    } catch (e) {
      console.warn("Konversi HEIC CDN gagal, mencoba canvas browser:", e);
    }
  }

  try {
    const objectUrl = URL.createObjectURL(currentFile);
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        URL.revokeObjectURL(objectUrl);
        resolve(image);
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error("Browser tidak dapat membaca format gambar ini"));
      };
      image.src = objectUrl;
    });

    const srcW = img.naturalWidth || img.width || 1;
    const srcH = img.naturalHeight || img.height || 1;
    const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return currentFile;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const blob = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b), "image/jpeg", quality);
    });

    if (blob) {
      const baseName = String(currentFile.name || "image").replace(/\.[^/.]+$/, "");
      return new File([blob], `${baseName}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
    }
  } catch (err) {
    console.warn("Optimasi canvas dilewati:", err);
  }

  // Jika masih berformat HEIC setelah seluruh upaya konversi, beri peringatan agar file tidak diupload rusak
  if (isHeic && currentFile.type !== "image/jpeg") {
    throw new Error(
      "Format HEIC dari iPhone tidak didukung oleh browser ini. Silakan simpan foto sebagai JPG di HP/PC Anda atau unggah melalui browser Safari."
    );
  }

  return currentFile;
}

export async function uploadLayananImage(file, category, onProgress) {
  const fileToUpload = await optimizeImageForUpload(file);
  const cleanName = String(fileToUpload.name || "image.jpg")
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  const uniqueName = `${Date.now()}_${cleanName}`;
  const path = `layanan/${category}/${uniqueName}`;
  const fileRef = storageRef(storage, path);

  const ext = cleanName.split(".").pop().toLowerCase();
  let contentType = fileToUpload.type;
  if (!contentType || contentType === "application/octet-stream") {
    if (["jpg", "jpeg"].includes(ext)) contentType = "image/jpeg";
    else if (ext === "png") contentType = "image/png";
    else if (ext === "webp") contentType = "image/webp";
    else if (["heic", "heif"].includes(ext)) contentType = "image/heic";
    else contentType = "application/octet-stream";
  }

  const task = uploadBytesResumable(fileRef, fileToUpload, {
    contentType,
    cacheControl: "public, max-age=31536000, immutable",
  });

  return new Promise((resolve, reject) => {
    task.on(
      "state_changed",
      (snap) => {
        const pct = Math.round((snap.bytesTransferred / snap.totalBytes) * 100);
        if (onProgress) onProgress(pct);
      },
      reject,
      async () => {
        const url = await getDownloadURL(task.snapshot.ref);
        resolve({ url, path });
      }
    );
  });
}

export async function deleteLayananImage(path) {
  if (!path) return;
  try {
    const fileRef = storageRef(storage, path);
    await deleteObject(fileRef);
  } catch (error) {
    console.warn("Gagal menghapus gambar dari storage:", error);
  }
}
