// setup-storage-cors.cjs - Konfigurasi CORS Firebase Storage 1x jalan via firebase-admin
const fs = require("fs");
const path = require("path");

const DEFAULT_BUCKET = "sistem-antrian-76aa8.firebasestorage.app";
const DEFAULT_ORIGINS = [
  "https://localhost:5173",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://127.0.0.1:5173",
  "https://sistem-antrian-76aa8.web.app",
  "https://sistem-antrian-76aa8.firebaseapp.com",
  "https://melatigold.web.app",
  "https://melatigold.firebaseapp.com",
];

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

async function main() {
  loadLocalEnv();
  const isDryRun = process.argv.includes("--dry-run");
  const bucketName =
    process.env.FIREBASE_STORAGE_BUCKET ||
    process.env.VITE_FIREBASE_STORAGE_BUCKET ||
    DEFAULT_BUCKET;

  const extraOrigins = String(process.env.CORS_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const origins = [...new Set([...DEFAULT_ORIGINS, ...extraOrigins])];
  const corsConfiguration = [
    {
      origin: origins,
      method: ["GET", "HEAD"],
      responseHeader: ["Content-Type", "Content-Length", "Cache-Control"],
      maxAgeSeconds: 3600,
    },
  ];

  console.log(`[CORS] Target Bucket: ${bucketName}`);
  console.log("[CORS] Configuration:", JSON.stringify(corsConfiguration, null, 2));

  if (isDryRun) {
    console.log("[CORS] --dry-run aktif. Tidak mengirim perubahan ke Firebase Storage.");
    return;
  }

  const keyPath =
    process.env.FIREBASE_SERVICE_ACCOUNT_PATH ||
    process.env.GOOGLE_APPLICATION_CREDENTIALS ||
    path.join(__dirname, "serviceAccountKey.json");

  if (!fs.existsSync(keyPath)) {
    throw new Error(
      `File kredensial tidak ditemukan di ${keyPath}. Letakkan serviceAccountKey.json di folder sync-agent/ atau set FIREBASE_SERVICE_ACCOUNT_PATH.`
    );
  }

  const admin = require("firebase-admin");
  const serviceAccount = JSON.parse(fs.readFileSync(keyPath, "utf8"));
  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      storageBucket: bucketName,
    });
  }

  const bucket = admin.storage().bucket(bucketName);
  await bucket.setCorsConfiguration(corsConfiguration);
  const [metadata] = await bucket.getMetadata();
  console.log("[CORS SUCCESS] CORS bucket berhasil diperbarui:");
  console.log(JSON.stringify(metadata.cors || [], null, 2));
}

main().catch((err) => {
  console.error("[CORS ERROR]", err.message);
  process.exit(1);
});
