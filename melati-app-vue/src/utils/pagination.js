export function clampPage(page, totalPages) {
  const max = Math.max(1, Math.floor(Number(totalPages) || 1));
  const n = Math.floor(Number(page) || 1);
  return Math.min(Math.max(1, n), max);
}

export function paginateItems(items, page, perPage) {
  const list = Array.isArray(items) ? items : [];
  const size = Math.max(1, Math.floor(Number(perPage) || 10));
  const totalItems = list.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / size));
  const currentPage = clampPage(page, totalPages);
  const start = (currentPage - 1) * size;
  return {
    items: list.slice(start, start + size),
    page: currentPage,
    perPage: size,
    totalItems,
    totalPages,
    rangeStart: totalItems === 0 ? 0 : start + 1,
    rangeEnd: Math.min(start + size, totalItems),
  };
}

export function getVisiblePages(currentPage, totalPages) {
  const total = Math.max(1, Math.floor(Number(totalPages) || 1));
  const current = clampPage(currentPage, total);
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  if (current <= 4) {
    return [1, 2, 3, 4, 5, "...", total];
  }
  if (current >= total - 3) {
    return [1, "...", total - 4, total - 3, total - 2, total - 1, total];
  }
  return [1, "...", current - 1, current, current + 1, "...", total];
}
