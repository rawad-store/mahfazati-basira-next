const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function toFiniteOrNull(val) {
  if (val === null || val === undefined || val === '') return null;
  const n = Number(val);
  return Number.isFinite(n) ? Number(n.toFixed(2)) : null;
}

export function normalizeFlowSession(row) {
  if (!row || typeof row !== 'object') return null;
  const date = String(row.date || '').trim();
  if (!DATE_RE.test(date)) return null;

  const eg = toFiniteOrNull(row.eg);
  const ar = toFiniteOrNull(row.ar);
  const fo = toFiniteOrNull(row.fo);
  const inst = toFiniteOrNull(row.inst);
  const ind = toFiniteOrNull(row.ind);
  const turnoverB = toFiniteOrNull(row.turnoverB ?? row.turn);
  const egx30 = toFiniteOrNull(row.egx30);

  if (eg === null && ar === null && fo === null && inst === null && ind === null) return null;

  return {
    date,
    eg: eg ?? 0,
    ar: ar ?? 0,
    fo: fo ?? 0,
    inst,
    ind,
    egI: toFiniteOrNull(row.egI),
    egO: toFiniteOrNull(row.egO),
    arI: toFiniteOrNull(row.arI),
    arO: toFiniteOrNull(row.arO),
    foI: toFiniteOrNull(row.foI),
    foO: toFiniteOrNull(row.foO),
    turnoverB,
    egx30,
    source: String(row.source || 'تلقائي').slice(0, 60),
  };
}

export function mergeFlowSessions(existing = [], incoming = []) {
  const byDate = new Map();
  for (const raw of Array.isArray(existing) ? existing : []) {
    const norm = normalizeFlowSession(raw);
    if (norm) byDate.set(norm.date, norm);
  }
  for (const raw of Array.isArray(incoming) ? incoming : []) {
    const norm = normalizeFlowSession(raw);
    if (!norm) continue;
    const prev = byDate.get(norm.date);
    if (!prev) {
      byDate.set(norm.date, norm);
    } else {
      byDate.set(norm.date, {
        ...prev,
        ...norm,
        inst: norm.inst ?? prev.inst,
        ind: norm.ind ?? prev.ind,
        turnoverB: norm.turnoverB ?? prev.turnoverB,
        egx30: norm.egx30 ?? prev.egx30,
      });
    }
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export function summarizeFlows(sessions = [], limit = 10) {
  const list = (Array.isArray(sessions) ? sessions : [])
    .map(normalizeFlowSession)
    .filter(Boolean)
    .sort((a, b) => b.date.localeCompare(a.date));
  const slice = limit > 0 ? list.slice(0, limit) : list;
  let eg = 0;
  let ar = 0;
  let fo = 0;
  let inst = 0;
  let ind = 0;
  for (const s of slice) {
    eg += s.eg || 0;
    ar += s.ar || 0;
    fo += s.fo || 0;
    inst += s.inst || 0;
    ind += s.ind || 0;
  }
  return {
    count: slice.length,
    latestDate: slice[0]?.date || null,
    eg: Number(eg.toFixed(2)),
    ar: Number(ar.toFixed(2)),
    fo: Number(fo.toFixed(2)),
    inst: Number(inst.toFixed(2)),
    ind: Number(ind.toFixed(2)),
  };
}

export function classifyFlowSession(session) {
  const norm = normalizeFlowSession(session);
  if (!norm) return 'غير مكتملة';
  if (norm.inst !== null && norm.inst > 150) return 'شراء مؤسسي قوي';
  if (norm.inst !== null && norm.inst < -150) return 'ضغط بيعي مؤسسي';
  if (norm.fo > 80) return 'تجميع أجنبي';
  if (norm.fo < -80) return 'بيع أجنبي';
  return 'جلسة متوازنة';
}
