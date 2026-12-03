export const LETTERS = ["A", "B", "C", "D"];
export const MAX_QUEUE_NUMBER = 50;

export function padNumber(n) {
  return String(n).padStart(2, "0");
}

function toStringArray(v) {
  if (Array.isArray(v)) return v.filter(Boolean);
  if (v && typeof v === "object") return Object.values(v).filter(Boolean);
  return [];
}

/**
 * Normalizes legacy RTDB queue state so omitted empty arrays never become undefined.
 */
export function normalizeLegacyState(val) {
  const raw = val || {};
  return {
    currentLetter: raw.currentLetter ?? 0,
    currentNumber: raw.currentNumber ?? 1,
    delayedQueue: toStringArray(raw.delayedQueue),
    skipList: toStringArray(raw.skipList),
    missedQueue: toStringArray(raw.missedQueue),
    counters: raw.counters || { A: 0, B: 0, C: 0, D: 0 },
  };
}

/**
 * Parses single or multiple queue tokens (e.g. "3, 5, 8-10" or "A03, B05") into A01-D50 codes.
 */
export function parseSkipQueueInput(rawInput, defaultLetter = "A") {
  const safeDefault = LETTERS.includes(String(defaultLetter).toUpperCase())
    ? String(defaultLetter).toUpperCase()
    : "A";
  const cleaned = String(rawInput ?? "")
    .trim()
    .replace(/\s*-\s*/g, "-");

  if (!cleaned) {
    return { items: [], invalid: [] };
  }

  const tokens = cleaned.split(/[,;\s]+/).filter(Boolean);
  const items = [];
  const seen = new Set();
  const invalid = [];

  const addItem = (letter, num) => {
    const code = letter + padNumber(num);
    if (!seen.has(code)) {
      seen.add(code);
      items.push(code);
    }
  };

  for (const token of tokens) {
    const rangeMatch = token.match(/^([A-Za-z])?(\d+)-([A-Za-z])?(\d+)$/);
    if (rangeMatch) {
      const l1 = (rangeMatch[1] || safeDefault).toUpperCase();
      const n1 = Number(rangeMatch[2]);
      const l2 = (rangeMatch[3] || l1).toUpperCase();
      const n2 = Number(rangeMatch[4]);

      if (
        !LETTERS.includes(l1) ||
        l1 !== l2 ||
        n1 < 1 ||
        n2 > MAX_QUEUE_NUMBER ||
        n1 > n2
      ) {
        invalid.push(token);
        continue;
      }

      for (let n = n1; n <= n2; n++) {
        addItem(l1, n);
      }
      continue;
    }

    const singleMatch = token.match(/^([A-Za-z])?(\d+)$/);
    if (singleMatch) {
      const letter = (singleMatch[1] || safeDefault).toUpperCase();
      const num = Number(singleMatch[2]);
      if (!LETTERS.includes(letter) || num < 1 || num > MAX_QUEUE_NUMBER) {
        invalid.push(token);
        continue;
      }
      addItem(letter, num);
      continue;
    }

    invalid.push(token);
  }

  return { items, invalid };
}

function toQueueList(queueNumbers) {
  const list = Array.isArray(queueNumbers) ? queueNumbers : [queueNumbers];
  return list.map((q) => String(q ?? "").trim().toUpperCase()).filter(Boolean);
}

/**
 * Merges one or more queue codes into skipList without duplicates.
 */
export function mergeSkipList(existingSkipList, queueNumbers) {
  const current = toStringArray(existingSkipList);
  const seen = new Set(current);
  const added = [];

  for (const q of toQueueList(queueNumbers)) {
    if (!seen.has(q)) {
      seen.add(q);
      added.push(q);
    }
  }

  return {
    skipList: added.length ? [...current, ...added] : current,
    added,
  };
}

/**
 * Removes one or more queue codes from skipList.
 */
export function removeSkipItems(existingSkipList, queueNumbers) {
  const current = toStringArray(existingSkipList);
  const targets = new Set(toQueueList(queueNumbers));
  if (targets.size === 0) return { skipList: current, removed: [] };

  const removed = [];
  const skipList = [];
  for (const q of current) {
    if (targets.has(q)) removed.push(q);
    else skipList.push(q);
  }
  return { skipList, removed };
}
