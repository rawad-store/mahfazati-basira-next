// Centralized Zakat calculation (exact match with v555/v296 mfZakat helper)
export const NISAB_GOLD_GRAMS = 85;
export const OZ_TO_GRAMS = 31.1034768;
export const ZAKAT_RATE = 0.025;

export function nisabFromGramPrice(gramPrice) {
  const g = Number(gramPrice);
  return Number.isFinite(g) && g > 0 ? NISAB_GOLD_GRAMS * g : 0;
}

export function nisabFromOzUsd(ozUsd, usdToLocal) {
  const o = Number(ozUsd);
  const u = Number(usdToLocal);
  return Number.isFinite(o) && o > 0 && Number.isFinite(u) && u > 0
    ? NISAB_GOLD_GRAMS * (o / OZ_TO_GRAMS) * u
    : 0;
}

export function calcZakat(base, gramPrice) {
  const b = Number(base);
  if (!Number.isFinite(b) || b <= 0) return 0;
  const nisab = nisabFromGramPrice(gramPrice);
  if (nisab > 0 && b < nisab) return 0;
  return b * ZAKAT_RATE;
}
