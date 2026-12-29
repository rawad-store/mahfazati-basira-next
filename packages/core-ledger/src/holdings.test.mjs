// بيانات افتراضية فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { tradeStock, setPrice, mirrorToBasira } from './index.mjs';

const date = '2026-12-29';
const start = { wlt: { tx: [], man: {}, zk: {} }, basira: { holdings: [], capital: { cash: 10000 }, tradeLog: [] } };
const buy = (s, qty, price) => tradeStock(s, { side: 'buy', sym: 'abcd.ca', qty, price, date });

test('buying averages the entered prices with no commission', () => {
  const s = buy(buy(start, 100, 10), 100, 20);
  assert.equal(s.basira.holdings[0].cost, 15);
  assert.equal(s.basira.capital.cash, 7000);
  assert.equal(s.wlt.man.sc, 7000);
  assert.equal(start.basira.holdings.length, 0);
});

test('selling records profit in both and syncs value', () => {
  let s = setPrice(buy(start, 100, 10), { sym: 'ABCD', price: 12, today: date });
  assert.equal(s.wlt.man.sm, 1200);
  s = tradeStock(s, { side: 'sell', sym: 'ABCD', qty: 100, price: 13, date });
  assert.equal(s.basira.capital.realized, 300);
  assert.equal(s.wlt.tx.at(-1)[5], 300);
  assert.equal(s.basira.holdings.length, 0);
  assert.equal(s.basira.capital.cash, 10300);
});

test('refuses overselling and buying without cash', () => {
  assert.throws(() => buy(start, 10000, 10), /الكاش/);
  assert.throws(() => tradeStock(start, { side: 'sell', sym: 'ABCD', qty: 1, price: 1, date }), /أكبر/);
});

test('an existing holding leaves cash alone; a deposit adds to it', () => {
  const s = tradeStock(start, { side: 'existing', sym: 'WXYZ', qty: 5, price: 100, date });
  assert.equal(s.basira.capital.cash, 10000);
  const d = mirrorToBasira(s, { kind: 'stockDeposit', amount: 500, today: date });
  assert.equal(d.wlt.man.sc, 10500);
});
