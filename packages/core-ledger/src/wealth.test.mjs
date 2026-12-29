// بيانات افتراضية فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { computeWealth, zakatFromWallet } from './index.mjs';

const wlt = {
  usd: 50, oz: 3110.34768,
  tx: [['Gold', '2025-01-01', 'g', 0, 10, 0], ['RealEstate', '2025-01-01', 'r', 0, 0, 30000]],
  man: { sm: 1000, sc: 50, cr: 2, lv: 500 },
  cash: [['a', 'USD', 10], ['b', 'QAR', 364]],
  cert: { c: 1000, bd: '2025-12-31', rates: [['2026-03-31', 0.1], ['2027-03-31', 0.1]] },
  im: [{ d: '2026-01-01', a: { RealEstate: 1000, Cash: 100 } }],
  zk: { base: 1, manual: false, paid: 100, debts: [{ a: 200 }] }
};

test('wealth totals each asset and ignores future certificate rates', () => {
  const w = computeWealth(wlt, '2026-12-28');
  assert.ok(Math.abs(w.assets.gold - 50000) < 1e-6);
  assert.equal(w.assets.certificate, 1100);
  assert.equal(w.assets.cash, 5600);
  assert.equal(w.realEstate, 31000);
  assert.ok(Math.abs(w.total - 89350) < 1e-6);
});

test('automatic zakat base excludes rental property and debts; stored base wins without a due date', () => {
  const z = zakatFromWallet(wlt, '2026-12-28');
  assert.equal(z.autoBase, 58150);
  assert.equal(z.base, 1);
  assert.equal(z.manual, false);
  assert.equal(zakatFromWallet({ ...wlt, zk: { debts: [{ a: 200 }] } }, '2026-12-28').base, 58150);
});
