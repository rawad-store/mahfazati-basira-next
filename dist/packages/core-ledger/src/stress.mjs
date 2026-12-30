// اختبارات الضغط — نقل حرفي لنموذج v567 (sxCalc):
// الذهب والكريبتو والنقد الأجنبي تتأثر بتغيّر الدولار والسعر العالمي معًا؛ الأسهم بتغيّرها فقط؛
// الشهادة والعقار والنقد بالجنيه بلا تغيير.
import { computeWealth } from './wealth.mjs';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const pct = (v) => n(v) / 100;

export function stressImpact(p, shock) {
  const g = pct(shock && shock.g);
  const s = pct(shock && shock.s);
  const c = pct(shock && shock.c);
  const u = pct(shock && shock.u);
  const dG = n(p.goldV) * ((1 + g) * (1 + u) - 1);
  const dS = n(p.stocksV) * s;
  const dC = n(p.cryptoV) * ((1 + c) * (1 + u) - 1);
  const dF = n(p.fxCash) * u;
  const tot = dG + dS + dC + dF;
  return { dG, dS, dC, dF, tot, pct: n(p.total) > 0 ? tot / n(p.total) : NaN };
}

export const STRESS_SCENARIOS = [
  { label: 'الذهب ينخفض 15%', shock: { g: -15, s: 0, c: 0, u: 0 } },
  { label: 'الأسهم تنخفض 20%', shock: { g: 0, s: -20, c: 0, u: 0 } },
  { label: 'الكريبتو ينخفض 50%', shock: { g: 0, s: 0, c: -50, u: 0 } },
  { label: 'الدولار يرتفع 10% (تراجع الجنيه)', shock: { g: 0, s: 0, c: 0, u: 10 } },
  { label: 'الدولار ينخفض 10% (تحسّن الجنيه)', shock: { g: 0, s: 0, c: 0, u: -10 } },
  { label: 'سيناريو مركّب سلبي: ذهب 15% وأسهم 25% وكريبتو 60% هبوطًا، ودولار 10% هبوطًا', shock: { g: -15, s: -25, c: -60, u: -10 } }
];

/** مدخلات النموذج من محفظة محفظتي: قيم الأصول بالجنيه + النقد الأجنبي */
export function stressInputs(wlt, today) {
  const w = computeWealth(wlt, today);
  const usd = n(wlt && wlt.usd);
  const fx = { USD: usd, QAR: usd / 3.64, SAR: usd / 3.75 };
  const fxCash = (wlt && wlt.cash ? wlt.cash : [])
    .filter((c) => c && c[1] !== 'EGP')
    .reduce((s, c) => s + n(c[2]) * n(fx[c[1]]), 0);
  return {
    goldV: w.assets.gold,
    stocksV: w.assets.stocks,
    cryptoV: w.assets.crypto,
    fxCash,
    total: w.total
  };
}

export function runScenarios(wlt, today, scenarios = STRESS_SCENARIOS) {
  const inputs = stressInputs(wlt, today);
  return scenarios.map((s) => ({ label: s.label, shock: s.shock, ...stressImpact(inputs, s.shock) }));
}
