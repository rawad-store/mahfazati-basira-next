import test from 'node:test';
import assert from 'node:assert/strict';
import { computeZakat } from './index.mjs';

const assets = { cash: 100000, gold: 200000, stocks: 300000, businessGoods: 50000 };

test('rental property is excluded, shop goods are included', () => {
  const r = computeZakat({ assets, properties: [{ name: 'a', value: 900000, intent: 'rental' }], gramPrice: 4000 });
  assert.equal(r.base, 650000);
  assert.equal(r.due, 16250);
  assert.equal(r.excluded.length, 1);
});

test('trade property is included; debts and paid are deducted', () => {
  const r = computeZakat({ assets, properties: [{ value: 400000, intent: 'trade' }], debts: [{ a: 50000, on: true }, { a: 7000, on: false }], paid: 5000, gramPrice: 4000 });
  assert.equal(r.base, 1000000);
  assert.equal(r.remaining, 20000);
});

test('below nisab is zero; manual base wins; unknown intent is rejected', () => {
  assert.equal(computeZakat({ assets: { cash: 1000 }, gramPrice: 4000 }).due, 0);
  assert.equal(computeZakat({ assets, manualBase: 400000, gramPrice: 4000 }).due, 10000);
  assert.throws(() => computeZakat({ properties: [{ value: 1 }] }), /UNKNOWN_PROPERTY_INTENT/);
});
