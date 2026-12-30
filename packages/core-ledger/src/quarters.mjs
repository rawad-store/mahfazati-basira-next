// تثبيت رصيد ربع — نظير qsnap في v567: قائمة [الوسم, الرصيد] مرتّبة، والتحديث يستبدل نفس الوسم.
const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);

export function quarterLabel(dateStr) {
  const d = String(dateStr || '');
  const y = Number(d.slice(0, 4));
  const m = Number(d.slice(5, 7));
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return '';
  return `${y}-Q${Math.ceil(m / 3)}`;
}

export function snapshotQuarter(wlt, label, total) {
  const tag = String(label || '').trim();
  if (!tag) return { ok: false, error: 'أدخل وسم الربع أولًا (مثل 2026-Q4)' };
  const next = structuredClone(wlt || {});
  const q = Array.isArray(next.q) ? next.q.slice() : [];
  const i = q.findIndex((x) => x && x[0] === tag);
  const value = n(total);
  if (i < 0) q.push([tag, value]);
  else q[i] = [tag, value];
  q.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  next.q = q;
  return { ok: true, wlt: next, updated: i >= 0 };
}

/** سلسلة الأرصدة الربعية مع نسبة التغيّر عن الربع السابق */
export function quarterSeries(wlt) {
  const q = Array.isArray(wlt && wlt.q) ? wlt.q : [];
  return q.map((x, i) => {
    const prev = i > 0 ? n(q[i - 1][1]) : 0;
    const chg = prev > 0 ? (n(x[1]) - prev) / prev : NaN;
    return { label: x[0], total: n(x[1]), prev, change: chg };
  });
}
