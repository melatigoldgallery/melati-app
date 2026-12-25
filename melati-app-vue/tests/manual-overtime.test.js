import test from "node:test";
import assert from "node:assert/strict";
import {
  formatCreatedByLabel,
  getMonthDateRange,
  sortManualOvertimeRows,
  summarizeOvertimeByStaff,
} from "../src/utils/headcount-history.js";

test("getMonthDateRange computes exact calendar bounds including leap years", () => {
  assert.deepEqual(getMonthDateRange("2026-12"), { startDate: "2026-12-01", endDate: "2026-12-31" });
  assert.deepEqual(getMonthDateRange("2026-04"), { startDate: "2026-04-01", endDate: "2026-04-30" });
  assert.deepEqual(getMonthDateRange("2026-02"), { startDate: "2026-02-01", endDate: "2026-02-28" });
  assert.deepEqual(getMonthDateRange("2024-02"), { startDate: "2024-02-01", endDate: "2024-02-29" });
  assert.equal(getMonthDateRange("2026-00"), null);
  assert.equal(getMonthDateRange("2026-13"), null);
  assert.equal(getMonthDateRange("2026-2"), null);
  assert.equal(getMonthDateRange("2026-12-01"), null);
  assert.equal(getMonthDateRange(""), null);
});

test("sortManualOvertimeRows sorts by date desc then createdAt desc and keeps legacy rows without createdAt", () => {
  const input = [
    { id: "old-no-ts", date: "2026-12-10" },
    { id: "older-day", date: "2026-12-09", createdAt: new Date("2026-12-09T10:00:00Z") },
    { id: "same-day-early", date: "2026-12-10", createdAt: { seconds: 1796886000 } },
    { id: "same-day-late", date: "2026-12-10", createdAt: { toDate: () => new Date(1796889600 * 1000) } },
    { id: "newest-day", date: "2026-12-16", createdAt: "2026-12-16T01:00:00Z" },
  ];

  const sorted = sortManualOvertimeRows(input);
  assert.deepEqual(
    sorted.map((r) => r.id),
    ["newest-day", "same-day-late", "same-day-early", "old-no-ts", "older-day"],
  );
  // Original array must not be mutated.
  assert.equal(input[0].id, "old-no-ts");
});

test("formatCreatedByLabel strips legacy prefix and maps usernames or uids to display names", () => {
  const userMap = {
    admin: "Admin Melati",
    hrdmelati: "HRD Melati",
    input: "INPUT",
    stafmelati: "Staff Melati",
    supervisor: "Supervisor",
    uid123: "Budi",
  };

  assert.equal(formatCreatedByLabel("legacy_hrdmelati", userMap), "HRD Melati");
  assert.equal(formatCreatedByLabel("LEGACY_admin", userMap), "Admin Melati");
  assert.equal(formatCreatedByLabel("legacy_stafmelati", userMap), "Staff Melati");
  assert.equal(formatCreatedByLabel("legacy_input", userMap), "INPUT");
  assert.equal(formatCreatedByLabel("legacy_supervisor", userMap), "Supervisor");
  assert.equal(formatCreatedByLabel("uid123", userMap), "Budi");
  assert.equal(formatCreatedByLabel("legacy_unknown", userMap), "unknown");
  assert.equal(formatCreatedByLabel("   ", userMap), "-");
  assert.equal(formatCreatedByLabel(null, userMap), "-");
});

test("summarizeOvertimeByStaff merges casing/spaces, sorts desc then name, and computes share/percent", () => {
  const summary = summarizeOvertimeByStaff([
    { name: "Alim" },
    { name: "  ALIM  " },
    { name: "budi" },
    { name: "alim" },
    { name: "citra" },
    { name: "   " },
  ]);

  assert.equal(summary.total, 5);
  assert.equal(summary.staffCount, 3);
  assert.deepEqual(summary.items, [
    { name: "ALIM", count: 3, share: 60, percent: 100 },
    { name: "BUDI", count: 1, share: 20, percent: 33 },
    { name: "CITRA", count: 1, share: 20, percent: 33 },
  ]);

  assert.deepEqual(summarizeOvertimeByStaff([]), { total: 0, staffCount: 0, items: [] });
});
