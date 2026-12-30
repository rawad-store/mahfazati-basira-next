import test from 'node:test';
import assert from 'node:assert/strict';
import { xirr, xirrStocks, xirrGold, xirrCrypto } from './xirr.mjs';

const near = (a, b, eps = 1e-4) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('xirr: 1000 ← 1100 بعد سنة = 10%', () => {
  const r = xirr([{ date: '2024-01-01', amount: -1000 }, { date: '2025-01-01', amount: 1100 }]);
  near(r, 0.1, 5e-3);
});

test('xirr: أقل من 180 يومًا = NaN', () => {
  const r = xirr([{ date: '2025-01-01', amount: -1000 }, { date: '2025-05-01', amount: 1100 }]);
  assert.ok(Number.isNaN(r));
});

test('xirr: بدون إشارتين = NaN', () => {
  assert.ok(Number.isNaN(xirr([{ date: '2024-01-01', amount: -100 }, { date: '2025-01-01', amount: -200 }])));
  assert.ok(Number.isNaN(xirr([{ date: '2024-01-01', amount: 100 }])));
  assert.ok(Number.isNaN(xirr([])));
});

test('xirr: تدفقات متعددة (إيداعان ثم قيمة نهائية)', () => {
  const r = xirr([
    { date: '2024-01-01', amount: -1000 },
    { date: '2024-07-01', amount: -1000 },
    { date: '2025-01-01', amount: 2200 }
  ]);
  assert.ok(Number.isFinite(r) && r > 0.12 && r < 0.15, String(r));
});

test('xirrStocks: شراء ثم قيمة حالية', () => {
  const wlt = {
    tx: [['Stocks', '2024-01-01', 'شراء', 0, 0, 10000]],
    man: { sm: 12000, sd: '2025-01-01' }
  };
  const r = xirrStocks(wlt, '2025-01-01');
  near(r.value, 0.2, 5e-3);
  assert.equal(r.from, '2024-01-01');
});

test('xirrStocks: بدون قيمة حالية = NaN', () => {
  const r = xirrStocks({ tx: [['Stocks', '2024-01-01', 'شراء', 0, 0, 10000]], man: { sm: 0 } }, '2025-01-01');
  assert.ok(Number.isNaN(r.value));
});

test('xirrGold / xirrCrypto يعملان بنفس القواعد', () => {
  const wlt = {
    tx: [['Gold', '2024-01-01', 'شراء ذهب', 0, 0, 5000], ['Crypto', '2024-01-01', 'إيداع', 1000, 0, 0]],
    man: {}
  };
  const g = xirrGold(wlt, '2025-01-01', 5500);
  near(g.value, 0.1, 5e-3);
  const c = xirrCrypto(wlt, '2025-01-01', 1100);
  near(c.value, 0.1, 5e-3);
});
