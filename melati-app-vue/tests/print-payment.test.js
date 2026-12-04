import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { resolveReceiptPayment, resolveReprintReceiptPayment } from "../src/utils/print-payment.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const require = createRequire(import.meta.url);
const Handlebars = require(path.join(rootDir, "electron/node_modules/handlebars"));
const escposService = require(path.join(rootDir, "printing-service/services/escposService.js"));
const receiptTemplate = Handlebars.compile(
  fs.readFileSync(path.join(rootDir, "electron/templates/receipt-aksesoris.html"), "utf-8"),
);

test("resolveReceiptPayment and resolveReprintReceiptPayment preserve DP kembalian and fallback", () => {
  assert.deepEqual(
    resolveReceiptPayment({
      metodeBayar: "DP",
      totalHarga: 100000,
      nominalDP: 200000,
      sisaPembayaran: 0,
      jumlahBayar: 0,
      kembalian: 100000,
    }),
    { metodeBayar: "dp", totalHarga: 100000, nominalDP: 200000, sisaPembayaran: 0, jumlahBayar: 0, kembalian: 100000 },
  );
  assert.deepEqual(
    resolveReprintReceiptPayment({ metodeBayar: "DP", totalHarga: 100000, nominalDP: 200000, kembalian: null }),
    { metodeBayar: "dp", totalHarga: 100000, nominalDP: 200000, sisaPembayaran: 0, jumlahBayar: 0, kembalian: 100000 },
  );
  assert.deepEqual(
    resolveReprintReceiptPayment({ metodePembayaran: "DP", totalHarga: 200000, nominalDP: 50000, kembalian: 50000 }),
    { metodeBayar: "dp", totalHarga: 200000, nominalDP: 50000, sisaPembayaran: 150000, jumlahBayar: 0, kembalian: 0 },
  );
  assert.deepEqual(
    resolveReceiptPayment({ metodeBayar: "DP", totalHarga: 100000, nominalDP: 100000, jumlahBayar: 0, kembalian: 0 }),
    { metodeBayar: "dp", totalHarga: 100000, nominalDP: 100000, sisaPembayaran: 0, jumlahBayar: 0, kembalian: 0 },
  );
  assert.deepEqual(
    resolveReceiptPayment({ metodeBayar: "DP", totalHarga: 200000, nominalDP: 100000, jumlahBayar: 150000, kembalian: 50000 }),
    { metodeBayar: "dp", totalHarga: 200000, nominalDP: 100000, sisaPembayaran: 100000, jumlahBayar: 150000, kembalian: 50000 },
  );
  assert.deepEqual(
    resolveReprintReceiptPayment({ metodePembayaran: "TUNAI", totalHarga: 100000, jumlahBayar: 150000, kembalian: null }),
    { metodeBayar: "tunai", totalHarga: 100000, nominalDP: 0, sisaPembayaran: 0, jumlahBayar: 150000, kembalian: 50000 },
  );
  assert.deepEqual(
    resolveReceiptPayment({ metodeBayar: "FREE", totalHarga: 100000, jumlahBayar: 50000, kembalian: 50000 }),
    { metodeBayar: "free", totalHarga: 100000, nominalDP: 0, sisaPembayaran: 0, jumlahBayar: 0, kembalian: 0 },
  );
});

test("receipt-aksesoris template renders Kembalian instead of Lunas when DP exceeds total", () => {
  const htmlOver = receiptTemplate({
    isDP: true,
    isLunas: true,
    hasKembalian: true,
    totalHargaFormatted: "Rp 100.000",
    nominalDPFormatted: "Rp 200.000",
    kembalianFormatted: "Rp 100.000",
  });
  assert.match(htmlOver, /Kembalian:/);
  assert.match(htmlOver, /Rp 100\.000/);
  assert.doesNotMatch(htmlOver, /Lunas/);
  assert.doesNotMatch(htmlOver, /Sisa:/);

  const htmlExact = receiptTemplate({
    isDP: true,
    isLunas: true,
    hasKembalian: false,
    totalHargaFormatted: "Rp 100.000",
    nominalDPFormatted: "Rp 100.000",
  });
  assert.match(htmlExact, /Lunas/);
  assert.doesNotMatch(htmlExact, /Kembalian:/);

  const htmlUnder = receiptTemplate({
    isDP: true,
    isLunas: false,
    hasKembalian: false,
    totalHargaFormatted: "Rp 100.000",
    nominalDPFormatted: "Rp 50.000",
    sisaPembayaranFormatted: "Rp 50.000",
  });
  assert.match(htmlUnder, /Sisa:/);
  assert.doesNotMatch(htmlUnder, /Lunas/);
  assert.doesNotMatch(htmlUnder, /Kembalian:/);
});

test("escposService renders Kembalian instead of Lunas when DP exceeds total", () => {
  const over = escposService.generateReceiptCommands({
    metodeBayar: "dp",
    totalHarga: 100000,
    nominalDP: 200000,
    sisaPembayaran: 0,
    kembalian: 100000,
    items: [{ nama: "Cincin", totalHarga: 100000 }],
  });
  assert.match(over, /Kembalian:\s+Rp 100\.000/);
  assert.doesNotMatch(over, /Lunas/);

  const exact = escposService.generateReceiptCommands({
    metodeBayar: "dp",
    totalHarga: 100000,
    nominalDP: 100000,
    sisaPembayaran: 0,
    kembalian: 0,
    items: [{ nama: "Cincin", totalHarga: 100000 }],
  });
  assert.match(exact, /Lunas/);
  assert.doesNotMatch(exact, /Kembalian:/);

  const under = escposService.generateReceiptCommands({
    metodeBayar: "dp",
    totalHarga: 100000,
    nominalDP: 50000,
    sisaPembayaran: 50000,
    kembalian: 0,
    items: [{ nama: "Cincin", totalHarga: 100000 }],
  });
  assert.match(under, /Sisa:\s+Rp 50\.000/);
  assert.doesNotMatch(under, /Lunas/);
});
