import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  parseCliArgs,
  parseBarcodesFromText,
  normalizeCategoryInput,
  detectCategoryFromPrefix,
  resolveDetailMode,
  inferDetailType,
  classifyBarcodeAction,
  extractRecentlySoldSet,
} = require("../sync-agent/import-display-barcodes.cjs");

test("parseBarcodesFromText strips BOM/comments, splits delimiters, uppercases, and deduplicates", () => {
  const raw = "\uFEFF# Daftar Cincin\r\ncm-001, cm-002;CM-001\ncm-003   cb-004\n";
  const res = parseBarcodesFromText(raw);
  assert.equal(res.totalTokens, 5);
  assert.equal(res.duplicateCount, 1);
  assert.deepEqual(res.barcodes, ["CM-001", "CM-002", "CM-003", "CB-004"]);
});

test("parseCliArgs parses floor, file, category, detail-type, apply, restore-inactive, and move-from", () => {
  const opts = parseCliArgs([
    "--floor=l1",
    "--file=kalung.txt",
    "--category=kalung",
    "--detail-type=hijau",
    "--apply",
    "--restore-inactive",
    "--move-from=keep-barang,belum-posting",
  ]);
  assert.equal(opts.floor, "L1");
  assert.equal(opts.file, "kalung.txt");
  assert.equal(opts.category, "KALUNG");
  assert.equal(opts.detailType, "HIJAU");
  assert.equal(opts.apply, true);
  assert.equal(opts.restoreInactive, true);
  assert.deepEqual(opts.moveFrom, ["keep-barang", "posting"]);
});

test("normalizeCategoryInput, detectCategoryFromPrefix, and inferDetailType handle floor detail modes", () => {
  assert.equal(normalizeCategoryInput("hala"), "HALA & SDW");
  assert.equal(detectCategoryFromPrefix("HL-GA-001"), "HALA & SDW");
  assert.equal(detectCategoryFromPrefix("KM-000936"), "KALUNG");

  assert.equal(resolveDetailMode("KALUNG", "L1"), "color");
  assert.equal(resolveDetailMode("KALUNG", "L2"), "default");
  assert.equal(inferDetailType("KM-000936", "color", ""), "PUTIH");
  assert.equal(inferDetailType("KM-000936", "color", "BIRU"), "BIRU");
  assert.equal(inferDetailType("KM-000936", "default", ""), null);
  assert.equal(inferDetailType("HL-GA-001", "hala", ""), "GA");
});

test("classifyBarcodeAction skips display and non-display active locations and guards inactive/history", () => {
  assert.equal(
    classifyBarcodeAction({ barcode: "C-1", activeData: { location: "display" } }).action,
    "skip_already_display"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-2", activeData: { location: "brankas" } }).action,
    "skip_other_location"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-2B", activeData: { location: "keep-barang" }, moveFrom: ["keep-barang"] }).action,
    "move_to_display"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-2C", activeData: { location: "brankas" }, moveFrom: ["keep-barang"] }).action,
    "skip_other_location"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-3", activeData: { location: "posting" } }).action,
    "skip_other_location"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-4", activeData: { location: "laku", in_mutasi: true }, restoreInactive: false }).action,
    "skip_inactive"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-4", activeData: { location: "laku", in_mutasi: true }, restoreInactive: true }).action,
    "restore_to_display"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-5", activeData: null, historyData: { location: "laku" }, restoreInactive: false }).action,
    "skip_history"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-5", activeData: null, historyData: { location: "laku" }, restoreInactive: true }).action,
    "restore_from_history"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-5B", activeData: null, historyData: { location: "barang-display" }, restoreInactive: false }).action,
    "restore_from_history"
  );
  assert.equal(
    classifyBarcodeAction({ barcode: "C-6", activeData: null, historyData: null }).action,
    "create_display"
  );
});

test("extractRecentlySoldSet keeps latest non-voided sold barcodes and drops voided ones", () => {
  const soldSet = extractRecentlySoldSet([
    {
      items: [
        { barcode: "cm-98841", status: "ignored" },
        { barcode: "LM-001", status: "matched" },
        { barcode: "AM-002", status: "matched" },
      ],
    },
    {
      items: [
        { barcode: "LM-001", status: "voided" },
        { barcode: "SM-000970", status: "discrepancy" },
      ],
    },
  ]);

  assert.equal(soldSet.has("CM-98841"), true);
  assert.equal(soldSet.has("SM-000970"), true);
  assert.equal(soldSet.has("AM-002"), true);
  assert.equal(soldSet.has("LM-001"), false);
});

test("classifyBarcodeAction blocks recently sold items from create_display and --restore-inactive", () => {
  const recentlySoldSet = new Set(["CM-98841", "SM-000970"]);

  assert.deepEqual(
    classifyBarcodeAction({
      barcode: "CM-98841",
      activeData: null,
      historyData: null,
      recentlySoldSet,
    }),
    {
      action: "skip_sold_recent",
      currentLocation: "recently_sold_sync",
      source: "syncDailyStats",
    }
  );

  assert.deepEqual(
    classifyBarcodeAction({
      barcode: "SM-000970",
      activeData: { location: "laku", in_mutasi: true },
      historyData: null,
      restoreInactive: true,
      recentlySoldSet,
    }),
    {
      action: "skip_sold_recent",
      currentLocation: "laku",
      source: "syncDailyStats",
    }
  );
});
