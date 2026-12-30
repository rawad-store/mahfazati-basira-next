// تحويل بين الحسابات وعائده — نقل حرفي لمنطق v567 (cashAmt / cxShare / cxMove / ctf-ctt).
// قواعد: نفس العملة فقط، المبلغ ≤ المتاح، والباقي بعد رصيد الحساب يُسحب من وعاء تحويل العملة (cx) في سجلات الدخل.
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const EPS = 0.004;

/** مجموع حصة كل حساب من تحويلات العملة المسجّلة في سجلات الدخل */
export function cxBy(wlt) {
  const out = {};
  for (const m of (wlt && wlt.im) || []) {
    const rows = Array.isArray(m && m.cx) ? m.cx : [];
    for (const row of rows) out[row[0]] = r2(n(out[row[0]]) + n(row[1]));
  }
  return out;
}

export function cxShare(wlt, name) {
  return r2(n(cxBy(wlt)[name]));
}

/** رصيد الحساب كما يظهر في الأدوات: الرصيد + حصة التحويل لو الحساب بالجنيه */
export function cashAmt(wlt, account) {
  const a = account || [];
  return r2(n(a[2]) + (a[1] === 'EGP' ? cxShare(wlt, a[0]) : 0));
}

/** سحب حصة تحويل من حساب ودفعها لحساب آخر، من الأحدث للأقدم */
export function cxMove(wlt, from, to, amt) {
  const next = structuredClone(wlt || {});
  let left = n(amt);
  const months = [...((next.im) || [])].sort((x, y) => String(y.d).localeCompare(String(x.d)));
  for (const m of months) {
    if (left <= EPS) break;
    m.cx = Array.isArray(m.cx) ? m.cx : [];
    const cash = n((m.a || {}).Cash);
    const total = m.cx.reduce((p, row) => p + n(row[1]), 0);
    const rem = r2(cash - total);
    const own = m.cx.reduce((p, row) => p + (row[0] === from ? n(row[1]) : 0), 0);
    const share = r2(own + (rem > EPS && (m.ra || 'غير محدد') === from ? rem : 0));
    const take = r2(Math.min(share, left));
    if (take <= EPS) continue;
    let k = Math.min(own, take);
    for (const row of m.cx) {
      if (k <= 0) break;
      if (row[0] !== from) continue;
      const d = Math.min(n(row[1]), k);
      row[1] = r2(n(row[1]) - d);
      k = r2(k - d);
    }
    m.cx = m.cx.filter((row) => n(row[1]) > EPS);
    const target = m.cx.find((row) => row[0] === to);
    if (target) target[1] = r2(n(target[1]) + take);
    else m.cx.push([to, take]);
    left = r2(left - take);
  }
  return next;
}

/** المتاح للتحويل من حساب بفهرسه */
export function availableFor(wlt, index) {
  const list = (wlt && wlt.cash) || [];
  const a = list[index];
  if (!a) return 0;
  return r2(Math.max(0, n(a[2])) + (a[1] === 'EGP' ? cxShare(wlt, a[0]) : 0));
}

/**
 * تحويل بين حسابين. يرجّع { ok, wlt, error, moved, viaPool }.
 * لا يعدّل الأصل — يرجّع نسخة جديدة.
 */
export function transfer(wlt, { from, to, amount }) {
  const list = (wlt && wlt.cash) || [];
  const i = Number(from);
  const j = Number(to);
  const a = list[i];
  const b = list[j];
  if (!a || !b) return { ok: false, error: 'اختر حسابين موجودين' };
  if (i === j) return { ok: false, error: 'اختر حسابين مختلفين' };
  if (a[1] !== b[1]) return { ok: false, error: 'الحسابان بعملتين مختلفتين، عدّل الرصيدين يدويًا' };
  const amt = n(amount);
  const avail = availableFor(wlt, i);
  if (!(amt > 0) || amt > avail + 0.005) {
    return { ok: false, error: `المبلغ غير صالح، المتاح في الحساب ${avail}` };
  }
  const next = structuredClone(wlt);
  const bal = Math.max(0, n(next.cash[i][2]));
  const fb = Math.min(amt, bal);
  next.cash[i][2] = r2(n(next.cash[i][2]) - fb);
  next.cash[j][2] = r2(n(next.cash[j][2]) + fb);
  const viaPool = r2(amt - fb);
  let out = next;
  if (viaPool > EPS && a[1] === 'EGP') out = cxMove(next, a[0], b[0], viaPool);
  return { ok: true, wlt: out, moved: r2(amt), viaPool: viaPool > EPS ? viaPool : 0 };
}

/** عائد سنوي لكل حساب (نِسب مئوية) — يُحفظ في wlt.cy */
export function setCashYield(wlt, accountName, annualPct) {
  const next = structuredClone(wlt || {});
  const cy = next.cy && typeof next.cy === 'object' && !Array.isArray(next.cy) ? { ...next.cy } : {};
  const v = n(annualPct);
  if (v > 0 && v <= 100) cy[accountName] = v;
  else delete cy[accountName];
  next.cy = cy;
  return next;
}

export function cashYield(wlt, accountName) {
  const cy = (wlt && wlt.cy) || {};
  return n(cy[accountName]);
}
