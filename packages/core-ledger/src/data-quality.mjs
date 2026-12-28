/**
 * Automated Data Quality & Auto-Fetch Anomaly Detector for EGX flows, historical bars,
 * and sync timestamps. Catches stale duplicates, outlier spikes, sum imbalances,
 * missing institutional/turnover breakdowns, and date gaps.
 */
export function auditFlowsQuality(flows, { outlierAbsThreshold = 2000, sumTolerance = 2 } = {}) {
  const list = Array.isArray(flows) ? flows : [];
  const findings = [];
  const seenTriplets = new Map();

  for (const row of list) {
    if (!row || !row.date) continue;
    const eg = Number(row.eg ?? 0);
    const ar = Number(row.ar ?? 0);
    const fo = Number(row.fo ?? 0);
    const sig = `${round3(eg)}|${round3(ar)}|${round3(fo)}`;

    if (seenTriplets.has(sig)) {
      findings.push({
        type: 'STALE_DUPLICATE_FLOW',
        severity: 'warn',
        date: row.date,
        prevDate: seenTriplets.get(sig),
        source: row.source || '',
        detail: `قيم متطابقة مع جلسة ${seenTriplets.get(sig)} (${sig})`
      });
    } else {
      seenTriplets.set(sig, row.date);
    }

    const natSum = eg + ar + fo;
    if (Math.abs(natSum) > sumTolerance) {
      findings.push({
        type: 'NAT_SUM_IMBALANCE',
        severity: 'warn',
        date: row.date,
        source: row.source || '',
        detail: `مجموع المصريين والعرب والأجانب غير صفري: ${round3(natSum)}`
      });
    }

    if (Math.abs(eg) > outlierAbsThreshold || Math.abs(ar) > outlierAbsThreshold || Math.abs(fo) > outlierAbsThreshold) {
      findings.push({
        type: 'FLOW_OUTLIER_SPIKE',
        severity: 'watch',
        date: row.date,
        source: row.source || '',
        detail: `قفزة غير اعتيادية في صافي التدفقات: eg=${eg}, ar=${ar}, fo=${fo}`
      });
    }

    if (row.inst === null || row.inst === undefined || row.ind === null || row.ind === undefined) {
      findings.push({
        type: 'MISSING_INST_IND',
        severity: 'info',
        date: row.date,
        source: row.source || '',
        detail: 'بيانات المؤسسات/الأفراد غير مكتملة في هذه الجلسة'
      });
    } else {
      const instIndSum = Number(row.inst) + Number(row.ind);
      if (Math.abs(instIndSum) > sumTolerance) {
        findings.push({
          type: 'INST_IND_IMBALANCE',
          severity: 'warn',
          date: row.date,
          source: row.source || '',
          detail: `مجموع المؤسسات والأفراد غير صفري: ${round3(instIndSum)}`
        });
      }
    }

    const turnVal = Number(row.turnoverB ?? row.turn ?? 0);
    if (row.turnoverB === null || row.turnoverB === undefined || !Number.isFinite(turnVal) || turnVal <= 0) {
      findings.push({
        type: 'MISSING_TURNOVER',
        severity: 'info',
        date: row.date,
        source: row.source || '',
        detail: 'قيمة التداول اليومي غير متوفرة أو صفرية'
      });
    }
  }

  return {
    totalSessions: list.length,
    issuesCount: findings.length,
    healthy: findings.filter((f) => f.severity === 'warn').length === 0,
    findings
  };
}

export function auditHistoricalBarsQuality(histMap, quotesMap = {}, { maxGapDays = 7, volumeSpikeMultiple = 15 } = {}) {
  const entries = histMap && typeof histMap === 'object' ? Object.entries(histMap) : [];
  const findings = [];

  for (const [sym, obj] of entries) {
    const bars = Array.isArray(obj?.bars) ? obj.bars : [];
    if (bars.length === 0) continue;

    const posVols = bars.map((b) => Number(b?.v || 0)).filter((v) => v > 0).sort((a, b) => a - b);
    const medianVol = posVols.length ? posVols[Math.floor(posVols.length / 2)] : 0;

    for (let i = 0; i < bars.length; i++) {
      const b = bars[i];
      if (!b || !b.d) continue;
      if (Number(b.h) < Number(b.l)) {
        findings.push({
          type: 'HIST_INVALID_HL',
          severity: 'warn',
          sym,
          date: b.d,
          detail: `أعلى سعر (${b.h}) أقل من أدنى سعر (${b.l})`
        });
      }
      if (medianVol > 0 && Number(b.v) > medianVol * volumeSpikeMultiple) {
        findings.push({
          type: 'HIST_VOLUME_SPIKE',
          severity: 'watch',
          sym,
          date: b.d,
          detail: `طفرة حجم تداول غير اعتيادية: ${b.v}`
        });
      }
      if (i > 0 && bars[i - 1]?.d) {
        const gapDays = (Date.parse(b.d) - Date.parse(bars[i - 1].d)) / 86_400_000;
        if (Number.isFinite(gapDays) && gapDays > maxGapDays) {
          findings.push({
            type: 'HIST_DATE_GAP',
            severity: 'warn',
            sym,
            date: b.d,
            prevDate: bars[i - 1].d,
            gapDays: Math.round(gapDays),
            detail: `فجوة زمنية ${Math.round(gapDays)} يوماً بين ${bars[i - 1].d} و ${b.d}`
          });
        }
      }
    }

    const last = bars[bars.length - 1];
    const qPrev = Number(quotesMap?.[sym]?.prev);
    if (last && Number.isFinite(qPrev) && qPrev > 0 && Math.abs(Number(last.c) - qPrev) >= 0.01) {
      findings.push({
        type: 'HIST_PREV_MISMATCH',
        severity: 'warn',
        sym,
        date: last.d,
        detail: `إغلاق آخر شمعة (${last.c}) لا يطابق الإغلاق السابق (${qPrev})`
      });
    }
  }

  return {
    totalSymbols: entries.length,
    issuesCount: findings.length,
    healthy: findings.filter((f) => f.severity === 'warn').length === 0,
    findings
  };
}

export function auditSyncFreshness(timestamps, refTimeMs = Date.now(), limits = {}) {
  const maxStockMin = limits.maxStockMin ?? 60;
  const maxFlowsMin = limits.maxFlowsMin ?? 24 * 60;
  const maxSyncMin = limits.maxSyncMin ?? 60;
  const maxBackupDays = limits.maxBackupDays ?? 7;

  const checks = [
    ['egxLastFetch', timestamps.egxLastFetch, maxStockMin * 60_000, 'أسعار البورصة'],
    ['fxLastFetch', timestamps.fxLastFetch, maxStockMin * 60_000, 'سعر الصرف والذهب'],
    ['flowsLastFetch', timestamps.flowsLastFetch, maxFlowsMin * 60_000, 'تدفقات الجلسات'],
    ['basiraSyncTs', timestamps.basiraSyncTs, maxSyncMin * 60_000, 'مزامنة بصيرة ↔ محفظتي'],
    ['lastBackupTs', timestamps.lastBackupTs, maxBackupDays * 86_400_000, 'النسخة الاحتياطية']
  ];

  const results = checks.map(([key, ts, maxAgeMs, label]) => {
    const val = Number(ts);
    const valid = Number.isFinite(val) && val > 0;
    const ageMs = valid ? Math.max(0, refTimeMs - val) : Infinity;
    const fresh = valid && ageMs <= maxAgeMs;
    return {
      key,
      label,
      ageMinutes: valid ? Math.round((ageMs / 60_000) * 10) / 10 : null,
      fresh
    };
  });

  return {
    allFresh: results.every((r) => r.fresh),
    staleCount: results.filter((r) => !r.fresh).length,
    results
  };
}

function round3(n) { return Math.round((n + Number.EPSILON) * 1000) / 1000; }
