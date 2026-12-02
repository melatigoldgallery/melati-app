import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  parseRollbackArgs,
  parseAuditCsv,
  extractDateFromCsvFilename,
  classifyRollbackTarget,
  filterRollbackStockHistory,
  isMatchingDailyImportLog,
} = require("../sync-agent/rollback-display-import.cjs");

test("parseRollbackArgs parses floor, csv path, optional log-date/window, and apply flag", () => {
  const opts = parseRollbackArgs([
    "--floor=l2",
    "--csv=sync-agent/_dry_run_out/import-display-L2-20261202-002446.csv",
    "--log-date=2026-12-02",
    "--created-after=2026-12-01T16:24:00Z",
    "--apply",
  ]);
  assert.equal(opts.floor, "L2");
  assert.equal(opts.csv, "sync-agent/_dry_run_out/import-display-L2-20261202-002446.csv");
  assert.equal(opts.logDate, "2026-12-02");
  assert.equal(opts.createdAfter, "2026-12-01T16:24:00Z");
  assert.equal(opts.apply, true);
});

test("parseAuditCsv deduplicates barcodes and extractDateFromCsvFilename reads WITA stamp", () => {
  const csv = [
    "barcode,action,current_location,source,target_category,target_detail_type,prefix_warning",
    "KP-000003,create_display,sistem_baru,none,KALUNG,,",
    "KP-000003,create_display,sistem_baru,none,KALUNG,,",
    '"KP-000004",skip_already_display,barang-display,barcodes,KALUNG,,',
  ].join("\n");

  const rows = parseAuditCsv(csv);
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], {
    barcode: "KP-000003",
    action: "create_display",
    currentLocation: "sistem_baru",
    source: "none",
    targetCategory: "KALUNG",
    targetDetailType: "",
  });
  assert.equal(
    extractDateFromCsvFilename("sync-agent/_dry_run_out/import-display-L2-20261202-002446.csv"),
    "2026-12-02"
  );
});

test("classifyRollbackTarget only deletes matching create_display docs and guards sold/moved/unsupported items", () => {
  const rowCreate = {
    barcode: "KP-000003",
    action: "create_display",
    currentLocation: "sistem_baru",
    targetCategory: "KALUNG",
  };
  assert.equal(
    classifyRollbackTarget({
      row: rowCreate,
      activeData: { location: "barang-display", category: "KALUNG" },
    }).decision,
    "delete_created"
  );
  assert.equal(
    classifyRollbackTarget({
      row: rowCreate,
      activeData: { location: "laku", category: "KALUNG" },
    }).decision,
    "skip_location_changed"
  );
  assert.equal(
    classifyRollbackTarget({
      row: rowCreate,
      activeData: { location: "barang-display", category: "CINCIN" },
    }).decision,
    "skip_category_mismatch"
  );
  assert.equal(
    classifyRollbackTarget({
      row: rowCreate,
      activeData: null,
    }).decision,
    "skip_not_found"
  );
  assert.equal(
    classifyRollbackTarget({
      row: { barcode: "KP-1", action: "restore_from_history", currentLocation: "laku", targetCategory: "KALUNG" },
      activeData: { location: "barang-display", category: "KALUNG" },
    }).decision,
    "skip_unsupported_action"
  );
  assert.equal(
    classifyRollbackTarget({
      row: rowCreate,
      activeData: {
        location: "barang-display",
        category: "KALUNG",
        createdAt: { toMillis: () => Date.parse("2026-12-01T16:24:50Z") },
      },
      createdAfterMs: Date.parse("2026-12-01T16:25:00Z"),
    }).decision,
    "skip_outside_time_window"
  );
});

test("filterRollbackStockHistory and isMatchingDailyImportLog strip only matching accidental import entries", () => {
  const history = [
    {
      action: "Tambah",
      quantity: 3441,
      origin: "sistem_baru",
      destination: "barang-display",
      keterangan: "Import Massal TXT Display (3441 Barcode)",
    },
    {
      action: "Tambah",
      quantity: 1,
      petugas: "VEREN",
      keterangan: "Laku",
    },
  ];
  const filtered = filterRollbackStockHistory(history, 3441);
  assert.equal(filtered.removedCount, 1);
  assert.equal(filtered.history.length, 1);
  assert.equal(filtered.history[0].petugas, "VEREN");

  const counts = new Map([["KALUNG", 3441]]);
  assert.equal(
    isMatchingDailyImportLog(
      {
        jenis: "KALUNG",
        lokasi: "barang-display",
        action: "tambah",
        keterangan: "Import Massal TXT Display (3441 Barcode)",
      },
      counts
    ),
    true
  );
  assert.equal(
    isMatchingDailyImportLog(
      {
        jenis: "KALUNG",
        lokasi: "barang-display",
        action: "kurangi",
        keterangan: "Penjualan",
      },
      counts
    ),
    false
  );
});
