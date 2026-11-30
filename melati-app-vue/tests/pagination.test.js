import test from "node:test";
import assert from "node:assert/strict";
import { clampPage, getVisiblePages, paginateItems } from "../src/utils/pagination.js";

test("clampPage clamps out-of-range and invalid values", () => {
  assert.equal(clampPage(0, 5), 1);
  assert.equal(clampPage(-3, 5), 1);
  assert.equal(clampPage(9, 5), 5);
  assert.equal(clampPage("abc", 0), 1);
});

test("paginateItems slices items and clamps page when list shrinks", () => {
  const rows = Array.from({ length: 23 }, (_, i) => i + 1);
  const p2 = paginateItems(rows, 2, 10);
  assert.deepEqual(p2.items, [11, 12, 13, 14, 15, 16, 17, 18, 19, 20]);
  assert.equal(p2.totalPages, 3);
  assert.equal(p2.rangeStart, 11);
  assert.equal(p2.rangeEnd, 20);

  const shrunk = paginateItems(rows.slice(0, 5), 3, 10);
  assert.equal(shrunk.page, 1);
  assert.deepEqual(shrunk.items, [1, 2, 3, 4, 5]);
  assert.equal(shrunk.rangeStart, 1);
  assert.equal(shrunk.rangeEnd, 5);

  const empty = paginateItems([], 2, 10);
  assert.equal(empty.page, 1);
  assert.equal(empty.totalPages, 1);
  assert.equal(empty.rangeStart, 0);
  assert.equal(empty.rangeEnd, 0);
});

test("getVisiblePages formats short, start, middle, and end page windows", () => {
  assert.deepEqual(getVisiblePages(2, 5), [1, 2, 3, 4, 5]);
  assert.deepEqual(getVisiblePages(2, 12), [1, 2, 3, 4, 5, "...", 12]);
  assert.deepEqual(getVisiblePages(6, 12), [1, "...", 5, 6, 7, "...", 12]);
  assert.deepEqual(getVisiblePages(11, 12), [1, "...", 8, 9, 10, 11, 12]);
});
