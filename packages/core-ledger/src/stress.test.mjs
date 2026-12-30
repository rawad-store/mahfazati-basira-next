import test from 'node:test';
import assert from 'node:assert/strict';
import { stressImpact, stressInputs, runScenarios } from './stress.mjs';

const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);
const P = { goldV: 100000, stocksV: 50000, cryptoV: 20000, fxCash: 10000, total: 500000 };

test('الذهب −15% فقط', () => {
  const r = stressImpact(P, { g: -15 });
  near(r.dG, -15000);
  near(r.dS, 0); near(r.dC, 0); near(r.dF, 0);
  near(r.tot, -15000);
  near(r.pct, -0.03);
});

test('الأسهم −20% فقط', () => {
  const r = stressImpact(P, { s: -20 });
  near(r.dS, -10000); near(r.tot, -10000);
});

test('الدولار +10%: ذهب وكريبتو ونقد أجنبي معًا', () => {
  const r = stressImpact(P, { u: 10 });
  near(r.dG, 10000);       // 100000*((1)(1.1)-1)
  near(r.dC, 2000);        // 20000*0.1
  near(r.dF, 1000);        // 10000*0.1
  near(r.dS, 0);
  near(r.tot, 13000);
});

test('سيناريو مركّب', () => {
  const r = stressImpact(P, { g: -15, s: -25, c: -60, u: -10 });
  near(r.dG, 100000 * (0.85 * 0.9 - 1));   // -23500
  near(r.dS, -12500);
  near(r.dC, 20000 * (0.4 * 0.9 - 1));     // -12800
  near(r.dF, -1000);
  near(r.tot, -49800);
});

test('ثروة صفرية ⇒ نسبة غير معرّفة', () => {
  assert.ok(Number.isNaN(stressImpact({ ...P, total: 0 }, { g: -15 }).pct));
});

test('stressInputs وrunScenarios يعملان على محفظة حقيقية الشكل', () => {
  const wlt = { usd: 50, oz: 0, cash: [['بنك', 'EGP', 100000], ['دولار', 'USD', 1000]], tx: [], man: { sm: 72000, sc: 5000, cr: 500 }, cert: { c: 0, bd: '2025-01-01', rates: [] }, properties: [], im: [] };
  const inp = stressInputs(wlt, '2026-12-30');
  assert.ok(inp.goldV === 0 && inp.stocksV === 77000 && inp.cryptoV === 25000 && inp.fxCash === 50000 && inp.total > 0);
  const rows = runScenarios(wlt, '2026-12-30');
  assert.equal(rows.length, 6);
  assert.ok(rows.every((r) => Number.isFinite(r.tot)));
});
