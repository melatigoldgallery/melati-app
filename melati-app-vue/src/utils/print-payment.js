export function getSafeAmount(value) {
  const n = Number(value ?? 0);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

export function normalizePaymentMethod(value) {
  return String(value || "")
    .trim()
    .toLowerCase();
}

export function resolveReceiptPayment({
  metodeBayar,
  totalHarga,
  jumlahBayar,
  kembalian,
  nominalDP,
  sisaPembayaran,
}) {
  const metode = normalizePaymentMethod(metodeBayar);
  const total = getSafeAmount(totalHarga);

  if (metode === "free") {
    return {
      metodeBayar: metode,
      totalHarga: total,
      nominalDP: 0,
      sisaPembayaran: 0,
      jumlahBayar: 0,
      kembalian: 0,
    };
  }

  const paidInput = getSafeAmount(jumlahBayar);
  const hasExplicitChange = kembalian !== null && kembalian !== undefined && kembalian !== "";
  const changeInput = hasExplicitChange ? Number(kembalian) : NaN;

  if (metode === "dp") {
    const dp = getSafeAmount(nominalDP);
    const minDpKembalian = Math.max(0, dp - total);
    const effectiveKembalian =
      dp >= total
        ? Number.isFinite(changeInput) && changeInput >= 0
          ? Math.max(changeInput, minDpKembalian)
          : minDpKembalian
        : paidInput > 0 && Number.isFinite(changeInput) && changeInput >= 0
          ? changeInput
          : 0;

    const hasExplicitSisa = sisaPembayaran !== null && sisaPembayaran !== undefined && sisaPembayaran !== "";
    const sisaNum = hasExplicitSisa ? Number(sisaPembayaran) : NaN;
    const effectiveSisa =
      dp >= total ? 0 : Number.isFinite(sisaNum) && sisaNum >= 0 ? sisaNum : Math.max(0, total - dp);

    return {
      metodeBayar: metode,
      totalHarga: total,
      nominalDP: dp,
      sisaPembayaran: effectiveSisa,
      jumlahBayar: paidInput,
      kembalian: effectiveKembalian,
    };
  }

  const effectiveJumlahBayar = paidInput > 0 ? paidInput : total;
  const effectiveKembalian =
    Number.isFinite(changeInput) && changeInput >= 0 ? changeInput : Math.max(0, effectiveJumlahBayar - total);

  return {
    metodeBayar: metode,
    totalHarga: total,
    nominalDP: 0,
    sisaPembayaran: 0,
    jumlahBayar: effectiveJumlahBayar,
    kembalian: effectiveKembalian,
  };
}

export function resolveReprintReceiptPayment(trx) {
  return resolveReceiptPayment({
    metodeBayar: trx?.metodePembayaran || trx?.metodeBayar,
    totalHarga: trx?.totalHarga,
    jumlahBayar: trx?.jumlahBayar ?? trx?.bayar ?? trx?.nominalBayar ?? 0,
    kembalian: trx?.kembalian,
    nominalDP: trx?.nominalDP,
    sisaPembayaran: trx?.sisaPembayaran,
  });
}
