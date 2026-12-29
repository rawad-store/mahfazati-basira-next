// بيانات افتراضية فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addTransaction, setBalances, addProperty, updateProperty, payZakat, refreshZakatBase, zakatFromWallet, computeWealth } from './index.mjs';

const base = { usd: 50, oz: 3110.34768, tx: [], man: {}, cash: [], cert: { c: 0, bd: '2025-12-31', rates: [] }, im: [],
  zk: { base: 0, paid: 0, due: '2027-01-11', debts: [] } };
const day = '2026-12-29';

test('gold buy and sell change grams; original is untouched', () => {
  const a = addTransaction(base, { kind: 'goldBuy', date: day, grams: '100', amount: '400000' });
  const b = addTransaction(a, { kind: 'goldSell', date: day, grams: 40, amount: 200000 });
  assert.equal(Math.round(computeWealth(b, day).assets.gold), 300000);
  assert.equal(base.tx.length, 0);
});

test('invalid input is rejected', () => {
  assert.throws(() => addTransaction(base, { kind: 'dividend', date: '2026-02-31', amount: 1 }));
  assert.throws(() => addTransaction(base, { kind: 'dividend', date: day, amount: '' }));
  assert.throws(() => addTransaction(base, { kind: 'tradeProfit', date: day, amount: 1, note: 'توزيعات' }));
});

test('only trade properties enter the zakat base', () => {
  let w = setBalances(base, { lv: '1000000' }, day);
  w = addProperty(w, { name: 'أ', value: 500000, intent: 'rental' });
  assert.equal(zakatFromWallet(w, day).base, 1000000);
  w = updateProperty(w, 0, { intent: 'trade', value: 500000 });
  assert.equal(zakatFromWallet(w, day).base, 1500000);
});

test('base follows wealth before the due date and freezes after it', () => {
  const w = refreshZakatBase(setBalances(base, { lv: 1000000 }, day), day);
  assert.equal(w.zk.base, 1000000);
  const later = setBalances(w, { lv: 2000000 }, '2027-02-01');
  assert.equal(refreshZakatBase(later, '2027-02-01').zk.base, 1000000);
  assert.equal(zakatFromWallet(payZakat(later, { amount: 5000, date: '2027-02-01' }), '2027-02-01').remaining, 20000);
});
