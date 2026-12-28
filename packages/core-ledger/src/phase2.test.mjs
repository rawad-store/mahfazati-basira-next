import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeRealReturn,
  computeAlphaWindow,
  reconcileMahfazatiBasira,
  buildPrivacySafeSnapshot,
  validateAiInsightOutput,
  normalizeLegacyAiInsight,
  auditFlowsQuality,
  auditHistoricalBarsQuality,
  auditSyncFreshness
} from './index.mjs';

test('computeRealReturn matches Fisher equation with and without zakat', () => {
  const res = computeRealReturn({ nominalPct: 24, inflationPct: 20, fxDepreciationPct: 10, applyZakat: true });
  assert.equal(res.afterZakatPct, 21.5);
  assert.equal(res.realEgpPct, 1.25);
  assert.equal(res.realUsdPct, 10.45);
});

test('computeAlphaWindow uses sc (cash) and ignores cb (Cost Basis)', () => {
  const snaps = [
    { d: '2026-01-01', sm: 1000, sc: 200, cb: 99999 },
    { d: '2026-06-01', sm: 1400, sc: 100, cb: 88888 }
  ];
  const win = computeAlphaWindow(snaps, [{ d: '2026-03-01', amount: 100 }]);
  assert.equal(win.v0, 1200);
  assert.equal(win.v1, 1500);
  assert.equal(win.profitExFlows, 200);
  assert.equal(win.simpleReturnPct, 16.67);
});

test('reconcileMahfazatiBasira flags differences beyond tolerance', () => {
  const report = reconcileMahfazatiBasira({
    mahfazati: { capital: 300000, cash: 40000, realizedProfit: 12000, dividends: 5000, unrealizedProfit: 8000 },
    basira: { capital: 300000.5, cash: 39800, realizedProfit: 12000, dividends: 5000, unrealizedProfit: 8000 },
    tolerance: 1
  });
  assert.equal(report.allMatched, false);
  assert.equal(report.mismatchCount, 1);
  assert.equal(report.rows.find((r) => r.key === 'cash').diff, 200);
});

test('AI privacy snapshot redacts absolute balances and rejects HTML in output', () => {
  const safe = buildPrivacySafeSnapshot(
    { totalEquity: 500000, cash: 100000, stocks: 400000, zakatRemaining: 10000, healthScore: 82 },
    { privacyMode: true }
  );
  assert.equal(safe.absolute, undefined);
  assert.equal(safe.allocationPct.cash, 20);
  assert.equal(safe.allocationPct.stocks, 80);

  const valid = validateAiInsightOutput({
    summary: 'توزيع السيولة متوازن مقارنة بمؤشر الصحة.',
    actions: [{ title: 'مراقبة التركّز', reason: 'الأسهم تمثل 80% من المحفظة.', severity: 'watch' }],
    confidence: 0.86
  });
  assert.equal(valid.confidence, 0.86);

  assert.throws(
    () => validateAiInsightOutput({
      summary: '<script>alert(1)</script>',
      actions: [{ title: 'x', reason: 'y', severity: 'info' }],
      confidence: 0.5
    }),
    /AI_HTML_FORBIDDEN/
  );
});

test('normalizeLegacyAiInsight migrates legacy structured report safely', () => {
  const legacy = {
    executiveVerdict: 'الوضع المالي العام مستقر بتقييم 82/100.',
    confidenceLevel: 'عالية',
    immediateDecisions: [
      { priority: 'عاجل الآن', domain: 'السيولة', decision: 'تخصيص الزكاة', exactNumbers: '40,179 ج.م', impact: 'سداد في الموعد' },
      { priority: 'اليوم', domain: 'التركّز', decision: 'تخفيف AMOC', exactNumbers: '4,789 سهم', impact: 'العودة لسقف 30%' }
    ]
  };
  const normalized = normalizeLegacyAiInsight(legacy);
  assert.equal(normalized.confidence, 0.85);
  assert.equal(normalized.actions.length, 2);
  assert.equal(normalized.actions[0].severity, 'action');
  assert.equal(normalized.actions[1].severity, 'watch');
});

test('auditFlowsQuality flags duplicates, spikes, imbalances, missing inst/ind and turnover', () => {
  const sample = [
    { date: '2026-11-11', eg: 110, ar: -141, fo: 31, inst: -18, ind: 136, turnoverB: 5.1, source: 'نواة' },
    { date: '2026-12-16', eg: 260, ar: -5725, fo: 5464, inst: -231, ind: 231, turnoverB: 11.1, source: 'حابي' },
    { date: '2026-12-17', eg: -9, ar: -19, fo: 29, inst: null, ind: null, turnoverB: null, turn: 0, source: 'آراب' },
    { date: '2026-12-20', eg: 100.833, ar: 1.817, fo: -102.65, inst: -212, ind: 212, turnoverB: 4.19, source: 'حابي' },
    { date: '2026-12-21', eg: 100.833, ar: 1.817, fo: -102.65, inst: -188, ind: 188, turnoverB: 4.19, source: 'آراب' }
  ];
  const report = auditFlowsQuality(sample);
  assert.equal(report.healthy, false);
  const types = new Set(report.findings.map((f) => f.type));
  assert.ok(types.has('FLOW_OUTLIER_SPIKE'));
  assert.ok(types.has('MISSING_INST_IND'));
  assert.ok(types.has('STALE_DUPLICATE_FLOW'));
  assert.ok(types.has('INST_IND_IMBALANCE'));
  assert.ok(types.has('MISSING_TURNOVER'));
});

test('auditHistoricalBarsQuality detects date gaps, prev mismatches, and volume spikes', () => {
  const hist = {
    VLMRA: {
      bars: [
        { d: '2026-11-02', o: 24, h: 25, l: 23.5, c: 24, v: 100000 },
        { d: '2026-11-03', o: 24, h: 24.5, l: 23, c: 23.31, v: 100000 },
        { d: '2026-12-28', o: 24.45, h: 24.55, l: 24.35, c: 24.39, v: 2000000 }
      ]
    }
  };
  const report = auditHistoricalBarsQuality(hist, { VLMRA: { prev: 24.45 } });
  assert.equal(report.healthy, false);
  const types = new Set(report.findings.map((f) => f.type));
  assert.ok(types.has('HIST_DATE_GAP'));
  assert.ok(types.has('HIST_PREV_MISMATCH'));
  assert.ok(types.has('HIST_VOLUME_SPIKE'));
});

test('auditSyncFreshness detects stale timestamps accurately', () => {
  const now = Date.UTC(2026, 11, 28, 12, 0, 0);
  const fresh = auditSyncFreshness({
    egxLastFetch: now - 2 * 60_000,
    fxLastFetch: now - 3 * 60_000,
    flowsLastFetch: now - 15 * 60_000,
    basiraSyncTs: now - 2 * 60_000,
    lastBackupTs: now - 10 * 86_400_000
  }, now);
  assert.equal(fresh.allFresh, false);
  assert.equal(fresh.staleCount, 1);
});
