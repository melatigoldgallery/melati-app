import test from "node:test";
import assert from "node:assert/strict";
import { formatIsoDateToDmy, parseDmyToIsoDate } from "../src/utils/date-input.js";

test("formatIsoDateToDmy converts YYYY-MM-DD to dd/mm/yyyy", () => {
  assert.equal(formatIsoDateToDmy("2026-12-14"), "14/12/2026");
  assert.equal(formatIsoDateToDmy("2026-01-05"), "05/01/2026");
  assert.equal(formatIsoDateToDmy(""), "");
  assert.equal(formatIsoDateToDmy("14/12/2026"), "");
});

test("parseDmyToIsoDate parses valid dd/mm/yyyy dates and rejects invalid calendar dates", () => {
  assert.equal(parseDmyToIsoDate("14/12/2026"), "2026-12-14");
  assert.equal(parseDmyToIsoDate("5/1/2026"), "2026-01-05");
  assert.equal(parseDmyToIsoDate("29/02/2024"), "2024-02-29");
  assert.equal(parseDmyToIsoDate("29/02/2025"), null);
  assert.equal(parseDmyToIsoDate("31/02/2026"), null);
  assert.equal(parseDmyToIsoDate("14/13/2026"), null);
  assert.equal(parseDmyToIsoDate("2026-12-14"), null);
});
