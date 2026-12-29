import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFlowSession,
  mergeFlowSessions,
  normalizeFlowSession,
  summarizeFlows,
} from './index.mjs';

test('normalizeFlowSession validates date and numeric fields', () => {
  assert.equal(normalizeFlowSession({ date: 'bad', eg: 10 }), null);
  assert.equal(normalizeFlowSession({ date: '2026-12-28' }), null);
  const s = normalizeFlowSession({ date: '2026-12-28', eg: '12.345', ar: -4, fo: 90, turn: 5.678 });
  assert.equal(s.eg, 12.35);
  assert.equal(s.ar, -4);
  assert.equal(s.fo, 90);
  assert.equal(s.turnoverB, 5.68);
});

test('mergeFlowSessions deduplicates, preserves missing fields, and sorts chronologically', () => {
  const merged = mergeFlowSessions(
    [
      { date: '2026-12-28', eg: 10, fo: -5, inst: 200, ind: -200, turnoverB: 4.5 },
      { date: '2026-12-27', eg: -3, fo: 12 },
    ],
    [
      { date: '2026-12-28', eg: 15, fo: -2, inst: null },
      { date: '2026-12-29', eg: 4, fo: 95 },
    ],
  );
  assert.equal(merged.length, 3);
  assert.equal(merged[0].date, '2026-12-27');
  assert.equal(merged[1].eg, 15);
  assert.equal(merged[1].inst, 200);
  assert.equal(merged[1].turnoverB, 4.5);
  assert.equal(merged[2].date, '2026-12-29');
});

test('summarizeFlows and classifyFlowSession match v560 rules', () => {
  const summary = summarizeFlows([
    { date: '2026-12-27', eg: 10, ar: -5, fo: -5, inst: 200, ind: -200 },
    { date: '2026-12-28', eg: -20, ar: 5, fo: 15, inst: -180, ind: 180 },
  ], 5);
  assert.equal(summary.count, 2);
  assert.equal(summary.latestDate, '2026-12-28');
  assert.equal(summary.eg, -10);
  assert.equal(summary.fo, 10);
  assert.equal(summary.inst, 20);
  assert.equal(classifyFlowSession({ date: '2026-12-28', inst: 210, fo: 0 }), 'شراء مؤسسي قوي');
  assert.equal(classifyFlowSession({ date: '2026-12-28', inst: -210, fo: 0 }), 'ضغط بيعي مؤسسي');
  assert.equal(classifyFlowSession({ date: '2026-12-28', fo: 120 }), 'تجميع أجنبي');
  assert.equal(classifyFlowSession({ date: '2026-12-28', fo: -120 }), 'بيع أجنبي');
  assert.equal(classifyFlowSession({ date: '2026-12-28', fo: 10 }), 'جلسة متوازنة');
});
