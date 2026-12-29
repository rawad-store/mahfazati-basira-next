// نقل حرفي لمعادلات الثروة من التطبيق القديم (C و B و certCalc).
import { OZ_TO_GRAMS } from './zakat.mjs';
import { computeZakat } from './zakat-base.mjs';

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;

export function certificateBalance(wlt, today) {
  const c = wlt.cert || {};
  const events = (wlt.tx || [])
    .filter((t) => t[0] === 'Cert' && t[1] > c.bd && t[1] <= today)
    .map((t) => ({ d: t[1], a: n(t[5]) }))
    .sort((a, b) => a.d.localeCompare(b.d));
  let bal = n(c.c);
  let i = 0;
  const apply = (before) => {
    while (i < events.length && (before === null || events[i].d < before)) bal += events[i++].a;
  };
  for (const [date, rate] of c.rates || []) {
    if (date <= c.bd || date > today) continue;
    apply(date);
    bal += bal * rate;
  }
  apply(null);
  return bal;
}

export function computeWealth(wlt, today) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today || '')) throw new Error('TODAY_REQUIRED');
  const tx = wlt.tx || [];
  const sum = (type, col) => tx.filter((t) => t[0] === type).reduce((s, t) => s + n(t[col]), 0);
  const income = (key) => (wlt.im || []).filter((m) => m.d >= '').reduce((s, m) => s + n(m.a?.[key]), 0);
  const usd = n(wlt.usd);
  const fx = { USD: usd, QAR: usd / 3.64, SAR: usd / 3.75, EGP: 1 };

  const assets = {
    gold: sum('Gold', 4) * (n(wlt.oz) / OZ_TO_GRAMS) * usd,
    stocks: r2(r2(n(wlt.man?.sm)) + r2(n(wlt.man?.sc))),
    certificate: certificateBalance(wlt, today),
    crypto: n(wlt.man?.cr) * usd,
    cash: (wlt.cash || []).reduce((s, c) => s + n(c[2]) * (fx[c[1]] || 0), 0) + income('Cash'),
    businessGoods: n(wlt.man?.lv)
  };
  const realEstate = sum('RealEstate', 5) + income('RealEstate');
  const added = (wlt.properties || []).reduce((s, p) => s + n(p.value), 0);
  const total = Object.values(assets).reduce((s, v) => s + v, realEstate + added);
  return { assets, realEstate, total };
}

/** الوعاء التلقائي من الأصول. العقار الحالي للإيجار ما لم تُحدَّد غير ذلك. */
export function zakatFromWallet(wlt, today, { propertyIntent = 'rental' } = {}) {
  const w = computeWealth(wlt, today);
  const usd = n(wlt.usd);
  const result = computeZakat({
    assets: w.assets,
    properties: [
      ...(w.realEstate > 0 ? [{ name: 'العقار الحالي', value: w.realEstate, intent: propertyIntent }] : []),
      ...(wlt.properties || [])
    ],
    debts: (wlt.zk?.debts || []).map((d) => ({ a: Math.max(0, n(d.a)), on: d.on !== false })),
    paid: n(wlt.zk?.paid),
    gramPrice: (n(wlt.oz) / OZ_TO_GRAMS) * usd,
    // وعاء الدورة المحفوظ له الأولوية (التطبيق القديم يثبته قبل الحول)، و autoBase هو الحساب الحي.
    // بعد الحول أو في الوضع اليدوي يثبت المحفوظ؛ وقبله يتبع الثروة.
    manualBase: n(wlt.zk?.base) > 0 && (wlt.zk.manual || !wlt.zk.due || today >= wlt.zk.due) ? wlt.zk.base : undefined
  });
  return { wealth: w, ...result, manual: Boolean(wlt.zk?.manual) };
}
