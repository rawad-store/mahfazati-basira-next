import test from 'node:test';
import assert from 'node:assert/strict';
import { transfer, availableFor, cashAmt, cxShare, cxBy, setCashYield, cashYield } from './transfers.mjs';
import { quarterLabel, snapshotQuarter, quarterSeries } from './quarters.mjs';

const base = () => ({
  cash: [['البنك', 'EGP', 10000], ['المحفظة', 'EGP', 2000], ['دولار', 'USD', 100]],
  im: [{ d: '2026-10-01', a: { Cash: 5000 }, ra: 'البنك', cx: [] }],
  cy: {}
});

test('تحويل عادي بين حسابين بالجنيه', () => {
  const r = transfer(base(), { from: 0, to: 1, amount: 3000 });
  assert.equal(r.ok, true);
  assert.equal(r.wlt.cash[0][2], 7000);
  assert.equal(r.wlt.cash[1][2], 5000);
  assert.equal(r.viaPool, 0);
});

test('تحويل أكبر من رصيد الحساب يُسحب من وعاء تحويل العملة', () => {
  const w = base();
  w.im[0].cx = [['البنك', 4000]];
  const avail = availableFor(w, 0);
  assert.equal(avail, 14000);
  const r = transfer(w, { from: 0, to: 1, amount: 12000 });
  assert.equal(r.ok, true);
  assert.equal(r.wlt.cash[0][2], 0);
  assert.equal(r.wlt.cash[1][2], 12000);
  assert.equal(cashAmt(r.wlt, r.wlt.cash[1]), 14000);
  assert.equal(r.viaPool, 2000);
  assert.equal(cxShare(r.wlt, 'البنك'), 2000);
  assert.equal(cxShare(r.wlt, 'المحفظة'), 2000);
});

test('رفض: نفس الحساب، عملتان مختلفتان، مبلغ أكبر من المتاح', () => {
  assert.equal(transfer(base(), { from: 0, to: 0, amount: 10 }).ok, false);
  assert.equal(transfer(base(), { from: 0, to: 2, amount: 10 }).ok, false);
  const r = transfer(base(), { from: 0, to: 1, amount: 999999 });
  assert.equal(r.ok, false);
  assert.match(r.error, /المتاح/);
});

test('cashAmt يجمع الرصيد مع حصة التحويل للجنيه فقط', () => {
  const w = base();
  w.im[0].cx = [['البنك', 1500]];
  assert.equal(cashAmt(w, w.cash[0]), 11500);
  assert.equal(cashAmt(w, w.cash[1]), 2000);
  assert.deepEqual(cxBy(w), { 'البنك': 1500 });
});

test('عائد الحساب يُحفظ ويُقرأ ويُحذف عند صفر', () => {
  let w = setCashYield(base(), 'البنك', 18);
  assert.equal(cashYield(w, 'البنك'), 18);
  w = setCashYield(w, 'البنك', 0);
  assert.equal(cashYield(w, 'البنك'), 0);
  assert.equal(setCashYield(base(), 'x', 150).cy.x, undefined);
});

test('وسم الربع وتثبيت الأرصدة وسلسلة التغيّر', () => {
  assert.equal(quarterLabel('2026-11-15'), '2026-Q4');
  assert.equal(quarterLabel('bad'), '');
  let w = snapshotQuarter(base(), '2026-Q3', 100000);
  assert.equal(w.ok, true);
  w = snapshotQuarter(w.wlt, '2026-Q4', 110000);
  const s = quarterSeries(w.wlt);
  assert.equal(s.length, 2);
  assert.equal(s[1].label, '2026-Q4');
  assert.ok(Math.abs(s[1].change - 0.1) < 1e-9);
  const again = snapshotQuarter(w.wlt, '2026-Q4', 120000);
  assert.equal(again.updated, true);
  assert.equal(again.wlt.q.length, 2);
  assert.equal(again.wlt.q[1][1], 120000);
  assert.equal(snapshotQuarter(base(), '', 1).ok, false);
});
