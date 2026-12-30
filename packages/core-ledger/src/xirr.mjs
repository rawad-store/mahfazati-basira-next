// العائد المرجّح بالمال (XIRR) — نقل حرفي لمنطق v567:
// شروط الحساب: تدفقان على الأقل، تدفق موجب وتدفق سالب، ومدى زمني ≥ 180 يومًا (وإلا NaN).
const DAY = 86400000;
const YMS = 365.25 * DAY;

export function toTime(dateStr) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateStr || ''))) return NaN;
  return Date.parse(dateStr + 'T00:00:00Z');
}

/** flows: [{ date: 'YYYY-MM-DD', amount: number }] — سالب = ضخّ مال، موجب = عائد/قيمة حالية */
export function xirr(flows) {
  const f = (Array.isArray(flows) ? flows : [])
    .map((x) => ({ t: toTime(x && x.date), v: Number(x && x.amount) }))
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.v) && x.v !== 0);
  if (f.length < 2) return NaN;
  if (!f.some((x) => x.v > 0) || !f.some((x) => x.v < 0)) return NaN;
  const t0 = Math.min(...f.map((x) => x.t));
  if ((Math.max(...f.map((x) => x.t)) - t0) / DAY < 180) return NaN;

  const npv = (r) => f.reduce((a, x) => a + x.v / Math.pow(1 + r, (x.t - t0) / YMS), 0);
  let lo = -0.99;
  let hi = 20;
  let flo = npv(lo);
  const fhi = npv(hi);
  if (!Number.isFinite(flo) || !Number.isFinite(fhi) || flo * fhi > 0) return NaN;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fm = npv(mid);
    if (!Number.isFinite(fm)) return NaN;
    if (Math.abs(fm) < 1e-7) return mid;
    if (flo * fm <= 0) { hi = mid; } else { lo = mid; flo = fm; }
  }
  return (lo + hi) / 2;
}

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

function txFlows(wlt, types, today) {
  return (Array.isArray(wlt && wlt.tx) ? wlt.tx : [])
    .filter((t) => types.includes(t[0]) && Number.isFinite(toTime(t[1])) && t[1] <= today && n(t[5]) !== 0)
    .map((t) => ({ date: t[1], amount: -n(t[5]) }));
}

/** البورصة: كل الشراء والرسوم والتطهير مقابل قيمة الأسهم الحالية */
export function xirrStocks(wlt, today) {
  const flows = txFlows(wlt, ['Stocks', 'Fee', 'Tathir'], today);
  const sm = n(wlt && wlt.man && wlt.man.sm);
  if (!(sm > 0)) return { value: NaN, from: flows.length ? flows.map((f) => f.date).sort()[0] : '' };
  flows.push({ date: (wlt.man && wlt.man.sd) || today, amount: sm });
  return { value: xirr(flows), from: flows.map((f) => f.date).sort()[0] || '' };
}

/** الذهب: تكلفة المشتريات مقابل قيمة الذهب الحالية */
export function xirrGold(wlt, today, goldValue) {
  const flows = txFlows(wlt, ['Gold'], today);
  const gv = n(goldValue);
  if (!(gv > 0)) return { value: NaN, from: flows.length ? flows.map((f) => f.date).sort()[0] : '' };
  flows.push({ date: today, amount: gv });
  return { value: xirr(flows), from: flows.map((f) => f.date).sort()[0] || '' };
}

/** الكريبتو بالدولار: إيداعات USDT مقابل القيمة الحالية */
export function xirrCrypto(wlt, today, cryptoValueUsd) {
  const flows = (Array.isArray(wlt && wlt.tx) ? wlt.tx : [])
    .filter((t) => t[0] === 'Crypto' && n(t[3]) !== 0 && t[1] <= today)
    .map((t) => ({ date: t[1], amount: -n(t[3]) }));
  const cv = n(cryptoValueUsd);
  if (!(cv > 0)) return { value: NaN, from: flows.length ? flows.map((f) => f.date).sort()[0] : '' };
  flows.push({ date: today, amount: cv });
  return { value: xirr(flows), from: flows.map((f) => f.date).sort()[0] || '' };
}

export const xirrDays = DAY;
