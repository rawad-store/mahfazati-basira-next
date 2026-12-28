import { ZAKAT_RATE } from './zakat.mjs';

/**
 * Exact Fisher real-return calculation matching real_return.html (v555).
 * Inputs are percentages (e.g. 24 for 24%).
 */
export function computeRealReturn({
  nominalPct,
  inflationPct,
  fxDepreciationPct = 0,
  applyZakat = true,
  zakatRate = ZAKAT_RATE
}) {
  const nom = Number(nominalPct);
  const inf = Number(inflationPct);
  const fx = Number(fxDepreciationPct);
  if (!Number.isFinite(nom) || !Number.isFinite(inf) || !Number.isFinite(fx)) {
    throw new TypeError('INVALID_RATE_INPUT');
  }

  const nomRatio = nom / 100;
  const infRatio = inf / 100;
  const fxRatio = fx / 100;
  const afterZakatRatio = applyZakat ? nomRatio - zakatRate : nomRatio;

  const realEgpPct = ((1 + afterZakatRatio) / Math.max(0.01, 1 + infRatio) - 1) * 100;
  const realUsdPct = ((1 + afterZakatRatio) / Math.max(0.01, 1 + fxRatio) - 1) * 100;
  const inflationDragPct = realEgpPct - afterZakatRatio * 100;

  return {
    nominalPct: round2(nom),
    afterZakatPct: round2(afterZakatRatio * 100),
    realEgpPct: round2(realEgpPct),
    realUsdPct: round2(realUsdPct),
    inflationDragPct: round2(inflationDragPct),
    purchasingPowerRetainedRatio: round4(1 + realEgpPct / 100)
  };
}

function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
function round4(n) { return Math.round((n + Number.EPSILON) * 10000) / 10000; }
