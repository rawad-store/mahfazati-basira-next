/**
 * Exact portfolio window equity & alpha calculation matching shared-format.js (v555).
 * CRITICAL INVARIANT: cash inside the app MUST come from `sc`, NEVER `cb` (Cost Basis).
 */
export function computeWindowEquity(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const sm = Number(snapshot.sm);
  if (!Number.isFinite(sm) || sm < 0) return null;
  const scRaw = Number(snapshot.sc);
  const sc = Number.isFinite(scRaw) && scRaw > 0 ? scRaw : 0;
  return sm + sc;
}

export function computeAlphaWindow(snapshots, externalCashFlows = []) {
  if (!Array.isArray(snapshots) || snapshots.length < 2) return null;
  const sorted = snapshots
    .filter((s) => s && s.d && Number.isFinite(Number(s.sm)) && Number(s.sm) >= 0)
    .slice()
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

  if (sorted.length < 2) return null;
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const v0 = computeWindowEquity(first);
  const v1 = computeWindowEquity(last);
  if (v0 === null || v1 === null || !(v0 > 0)) return null;

  const netExternalFlow = (Array.isArray(externalCashFlows) ? externalCashFlows : []).reduce(
    (sum, f) => {
      const d = f?.d;
      const amt = Number(f?.amount);
      if (!d || !Number.isFinite(amt)) return sum;
      if (d > first.d && d <= last.d) return sum + amt;
      return sum;
    },
    0
  );

  const profitExFlows = v1 - v0 - netExternalFlow;
  const simpleReturnPct = (profitExFlows / v0) * 100;

  return {
    from: first.d,
    to: last.d,
    v0: round2(v0),
    v1: round2(v1),
    netExternalFlow: round2(netExternalFlow),
    profitExFlows: round2(profitExFlows),
    simpleReturnPct: round2(simpleReturnPct)
  };
}

function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
