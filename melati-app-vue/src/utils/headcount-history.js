export function getMonthDateRange(monthStr) {
  const match = String(monthStr || "")
    .trim()
    .match(/^(\d{4})-(\d{2})$/);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;

  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    startDate: `${match[1]}-${match[2]}-01`,
    endDate: `${match[1]}-${match[2]}-${String(lastDay).padStart(2, "0")}`,
  };
}

function getCreatedAtMs(value) {
  if (!value) return 0;
  if (typeof value?.toDate === "function") return value.toDate().getTime();
  if (Number.isFinite(value?.seconds)) return value.seconds * 1000;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 0 : value.getTime();
  const parsed = new Date(value).getTime();
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function formatCreatedByLabel(rawValue, userMap = {}) {
  const raw = String(rawValue || "").trim();
  if (!raw) return "-";

  const lower = raw.toLowerCase();
  if (userMap[lower]) return userMap[lower];

  const stripped = raw.replace(/^legacy_/i, "").trim();
  if (!stripped) return "-";

  return userMap[stripped.toLowerCase()] || stripped;
}

export function sortManualOvertimeRows(rows = []) {
  return [...rows].sort((a, b) => {
    const dateCmp = String(b?.date || "").localeCompare(String(a?.date || ""));
    if (dateCmp !== 0) return dateCmp;
    return getCreatedAtMs(b?.createdAt) - getCreatedAtMs(a?.createdAt);
  });
}

export function summarizeOvertimeByStaff(rows = []) {
  const counts = new Map();
  for (const row of rows) {
    const name = String(row?.name || "")
      .trim()
      .replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toUpperCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  const items = [...counts.entries()]
    .map(([name, count]) => ({
      name,
      count,
      share: total ? Math.round((count / total) * 100) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "id"));

  const maxCount = items[0]?.count || 0;
  return {
    total,
    staffCount: items.length,
    items: items.map((item) => ({
      ...item,
      percent: maxCount ? Math.round((item.count / maxCount) * 100) : 0,
    })),
  };
}
