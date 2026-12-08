import test from "node:test";
import assert from "node:assert/strict";
import {
  applyTransactionsToStockMap,
  buildIncrementalStockMap,
} from "../functions/helpers/snapshot-helpers.js";

test("buildIncrementalStockMap seeds H-1 snapshot stocks and applies daily deltas including adjustments", () => {
  const prevStockData = [
    { kode: "AK-01", stokAkhir: 10 },
    { kode: "AK-02", stokAkhir: 4 },
    { kode: "AK-03", stokAkhir: 7 },
  ];

  const deltaTx = [
    { kode: "AK-01", jenis: "laku", jumlah: 3 },
    { kode: "AK-01", jenis: "tambah", jumlah: 2 },
    { kode: "AK-02", jenis: "gantiLock", jumlah: 1 },
    { kode: "AK-02", jenis: "free", jumlah: 1 },
    { kode: "AK-02", jenis: "return", jumlah: 1 },
    { kode: "AK-03", jenis: "adjustment", stokSesudah: 15 },
    { kode: "AK-03", jenis: "laku", jumlah: 2 },
    { kode: "AK-NEW", jenis: "stockAddition", jumlah: 5 },
  ];

  const result = buildIncrementalStockMap(prevStockData, deltaTx);

  assert.equal(result.get("AK-01"), 9);
  assert.equal(result.get("AK-02"), 1);
  assert.equal(result.get("AK-03"), 13);
  assert.equal(result.get("AK-NEW"), 5);
});

test("applyTransactionsToStockMap matches full-history replay when splitting into H-1 + H deltas", () => {
  const day1 = [
    { kode: "AK-10", jenis: "initialStock", jumlah: 12 },
    { kode: "AK-10", jenis: "laku", jumlah: 5 },
  ];
  const day2 = [
    { kode: "AK-10", jenis: "tambah", jumlah: 4 },
    { kode: "AK-10", jenis: "adjustment", stokSesudah: 20 },
    { kode: "AK-10", jenis: "laku", jumlah: 3 },
  ];

  const fullHistory = applyTransactionsToStockMap(new Map(), [...day1, ...day2]);
  const h1Map = applyTransactionsToStockMap(new Map(), day1);
  const incremental = buildIncrementalStockMap(
    [{ kode: "AK-10", stokAkhir: h1Map.get("AK-10") }],
    day2,
  );

  assert.equal(incremental.get("AK-10"), fullHistory.get("AK-10"));
  assert.equal(incremental.get("AK-10"), 17);
});
