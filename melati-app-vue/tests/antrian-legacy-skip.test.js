import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeSkipList,
  normalizeLegacyState,
  parseSkipQueueInput,
  removeSkipItems,
} from "../src/utils/antrian-legacy-skip.js";

test("normalizeLegacyState fills missing RTDB arrays and defaults", () => {
  assert.deepEqual(normalizeLegacyState(null), {
    currentLetter: 0,
    currentNumber: 1,
    delayedQueue: [],
    skipList: [],
    missedQueue: [],
    counters: { A: 0, B: 0, C: 0, D: 0 },
  });

  // RTDB drops empty arrays and may return numeric-keyed objects
  const normalized = normalizeLegacyState({
    currentLetter: 1,
    currentNumber: 7,
    skipList: { 0: "B02", 2: "B05" },
  });
  assert.deepEqual(normalized.delayedQueue, []);
  assert.deepEqual(normalized.missedQueue, []);
  assert.deepEqual(normalized.skipList, ["B02", "B05"]);
});

test("parseSkipQueueInput parses single, list, ranges, and explicit letters", () => {
  assert.deepEqual(parseSkipQueueInput("5", "A"), {
    items: ["A05"],
    invalid: [],
  });

  assert.deepEqual(parseSkipQueueInput("2, 5 8-10; 5", "B"), {
    items: ["B02", "B05", "B08", "B09", "B10"],
    invalid: [],
  });

  assert.deepEqual(parseSkipQueueInput("a1, c3-5, D50", "A"), {
    items: ["A01", "C03", "C04", "C05", "D50"],
    invalid: [],
  });
});

test("parseSkipQueueInput flags invalid numbers, letters, and bad ranges", () => {
  assert.deepEqual(parseSkipQueueInput("", "A"), { items: [], invalid: [] });

  const res = parseSkipQueueInput("3, 0, 51, E2, 10-5, A1-B3, abc", "A");
  assert.deepEqual(res.items, ["A03"]);
  assert.deepEqual(res.invalid, ["0", "51", "E2", "10-5", "A1-B3", "abc"]);
});

test("mergeSkipList and removeSkipItems handle single and multiple updates", () => {
  const added = mergeSkipList(["A01", "A03"], ["A03", "A05", "B02"]);
  assert.deepEqual(added, {
    skipList: ["A01", "A03", "A05", "B02"],
    added: ["A05", "B02"],
  });

  const singleRemoved = removeSkipItems(added.skipList, "A03");
  assert.deepEqual(singleRemoved, {
    skipList: ["A01", "A05", "B02"],
    removed: ["A03"],
  });

  const multiRemoved = removeSkipItems(singleRemoved.skipList, ["A01", "B02", "Z99"]);
  assert.deepEqual(multiRemoved, {
    skipList: ["A05"],
    removed: ["A01", "B02"],
  });
});
