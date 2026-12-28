/**
 * Deterministic Mahfazati <-> Basira reconciliation engine (no rounding surprises).
 * Tolerance defaults to 1.00 unit (matches UI reconciliation badge).
 */
export function reconcileMahfazatiBasira({
  mahfazati = {},
  basira = {},
  tolerance = 1.0
}) {
  const fields = [
    ['capital', 'رأس المال المستثمر'],
    ['cash', 'النقدية داخل المنصة'],
    ['realizedProfit', 'صافي الأرباح المحققة'],
    ['dividends', 'التوزيعات النقدية'],
    ['unrealizedProfit', 'الأرباح غير المحققة']
  ];

  const rows = fields.map(([key, label]) => {
    const mVal = safeNum(mahfazati[key]);
    const bVal = safeNum(basira[key]);
    const diff = round2(mVal - bVal);
    const absDiff = Math.abs(diff);
    return {
      key,
      label,
      mahfazati: round2(mVal),
      basira: round2(bVal),
      diff,
      matched: absDiff <= tolerance
    };
  });

  const mismatches = rows.filter((r) => !r.matched);
  return {
    tolerance,
    allMatched: mismatches.length === 0,
    mismatchCount: mismatches.length,
    rows
  };
}

function safeNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
