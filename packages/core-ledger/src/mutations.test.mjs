// بيانات افتراضية فقط.
import test from 'node:test';
import assert from 'node:assert/strict';
import { addTransaction, updateTransaction, deleteTransaction, addDebt, removeDebt, exportTransactionsCsv, addJournalEntry, removeJournalEntry, setBalances, addProperty, updateProperty, payZakat, undoZakatPayment, refreshZakatBase, zakatFromWallet, computeWealth } from './index.mjs';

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

test('payZakat transfers from USD/EGP balance, logs tx once, and undo restores exactly', () => {
  const w0 = { ...base, cash: [['دولار كاش', 'USD', 200], ['نقدي مصري', 'EGP', 10000]] };
  // Insufficient balance rejected without mutating
  assert.throws(() => payZakat(w0, { amount: 15000, date: day, sourceIndex: 1, dest: 'Zakat' }));
  assert.equal(w0.cash[1][2], 10000);
  // Pay 5000 EGP from USD (5000 / 50 = 100 USD)
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 0, dest: 'Zakat', note: 'دفعة 1' });
  assert.equal(w1.cash[0][2], 100);
  assert.equal(w1.zk.paid, 5000);
  assert.equal(w1.tx.length, 1);
  assert.equal(w1.tx[0][0], 'Zakat');
  // Pay 3000 EGP to ZakatStocks from EGP
  const w2 = payZakat(w1, { amount: 3000, date: day, sourceIndex: 1, dest: 'ZakatStocks', note: 'بورصة' });
  assert.equal(w2.cash[1][2], 7000);
  assert.equal(w2.zk.paid, 8000);
  assert.equal(w2.tx.length, 2);
  assert.equal(w2.tx[1][0], 'ZakatStocks');
  // Undo both in reverse order
  const w3 = undoZakatPayment(w2, 1);
  assert.equal(w3.cash[1][2], 10000);
  assert.equal(w3.zk.paid, 5000);
  const w4 = undoZakatPayment(w3, 0);
  assert.equal(w4.cash[0][2], 200);
  assert.equal(w4.zk.paid, 0);
  assert.equal(w4.tx.length, 0);
  // Original completely untouched (immutability)
  assert.equal(w0.tx.length, 0);
  assert.equal(w0.cash[0][2], 200);
});

test('addTransaction supports zakat and zakatStocks and syncs zk.paid', () => {
  const w1 = addTransaction(base, { kind: 'zakat', date: day, amount: 2500, note: 'زكاة عامة' });
  assert.equal(w1.tx[0][0], 'Zakat');
  assert.equal(w1.zk.paid, 2500);
  const w2 = addTransaction(w1, { kind: 'zakatStocks', date: day, amount: 1500, note: 'زكاة أسهم' });
  assert.equal(w2.tx[1][0], 'ZakatStocks');
  assert.equal(w2.zk.paid, 4000);
  assert.equal(base.zk.paid, 0);
});

test('updateTransaction and deleteTransaction maintain Zakat & cash integrity', () => {
  const w0 = { ...base, cash: [['نقدي', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 2000, date: day, sourceIndex: 0, dest: 'Zakat', note: 'أولى' });
  const w2 = updateTransaction(w1, 0, { kind: 'zakat', date: day, amount: 3500, note: 'معدّلة' });
  assert.equal(w2.zk.paid, 3500);
  const w3 = deleteTransaction(w2, 0);
  assert.equal(w3.tx.length, 0);
  assert.equal(w3.zk.paid, 0);
});

test('addDebt/removeDebt update Zakat base cleanly', () => {
  let w = setBalances(base, { lv: 1000000 }, day);
  w = addDebt(w, { name: 'قسط مستحق', amount: 100000 });
  assert.equal(zakatFromWallet(w, day).base, 900000);
  w = removeDebt(w, 0);
  assert.equal(zakatFromWallet(w, day).base, 1000000);
});

test('exportTransactionsCsv produces UTF-8 BOM CSV with Arabic headers', () => {
  const w = addTransaction(base, { kind: 'dividend', date: day, amount: 1200, note: 'ABUK' });
  const csv = exportTransactionsCsv(w);
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('النوع,التاريخ,الوصف'));
  assert.ok(csv.includes('1200'));
});

test('addJournalEntry and removeJournalEntry keep immutable history', () => {
  const w1 = addJournalEntry(base, { date: day, title: 'قرار 1', decision: 'مراجعة وزن الذهب' });
  assert.equal(w1.journal.length, 1);
  assert.equal(base.journal, undefined);
  const w2 = removeJournalEntry(w1, 0);
  assert.equal(w2.journal.length, 0);
});

test('editing a zakat payment moves the deduction with the amount and keeps undo working', () => {
  const w0 = { ...base, cash: [['نقدي مصري', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 0, note: 'دفعة' });
  assert.equal(w1.cash[0][2], 5000);
  const w2 = updateTransaction(w1, 0, { kind: 'zakat', date: day, note: 'دفعة', amount: '7000' });
  assert.equal(w2.zk.paid, 7000);
  assert.equal(w2.cash[0][2], 3000);
  assert.match(w2.tx[0][2], /\[zksrc:0:7000\]/);
  const w3 = undoZakatPayment(w2, 0);
  assert.equal(w3.cash[0][2], 10000);
  assert.equal(w3.zk.paid, 0);
  assert.equal(w3.tx.length, 0);
});

test('editing a zakat payment beyond the balance is rejected without touching the wallet', () => {
  const w0 = { ...base, cash: [['نقدي مصري', 'EGP', 6000]] };
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 0 });
  assert.throws(() => updateTransaction(w1, 0, { kind: 'zakat', date: day, amount: '9000' }), /الرصيد غير كافٍ/);
  assert.equal(w1.cash[0][2], 1000);
  assert.equal(w1.zk.paid, 5000);
});

test('undo refunds the original account even after the cash list changes order', () => {
  const w0 = { ...base, cash: [['دولار كاش', 'USD', 200], ['نقدي مصري', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 1 });
  assert.equal(w1.cash[1][2], 5000);
  const shifted = structuredClone(w1);
  shifted.cash.splice(0, 1);
  const back = undoZakatPayment(shifted, 0);
  assert.equal(back.cash[0][2], 10000);
  assert.equal(back.zk.paid, 0);
});

test('changing a deducted zakat payment into another kind returns the money to the account', () => {
  const w0 = { ...base, cash: [['نقدي مصري', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 4000, date: day, sourceIndex: 0 });
  const w2 = updateTransaction(w1, 0, { kind: 'dividend', date: day, amount: '4000', note: 'تصحيح نوع' });
  assert.equal(w2.cash[0][2], 10000);
  assert.equal(w2.zk.paid, 0);
  assert.doesNotMatch(w2.tx[0][2], /zksrc/);
});

test('undo still finds the account when the label carries thousands separators (v564 imports)', () => {
  const w0 = { ...base, cash: [['دولار كاش', 'USD', 200], ['نقدي مصري', 'EGP', 5000]] };
  const row = ['Zakat', day, 'دفع الزكاة — من: نقدي مصري (5,000.00 EGP) → إلى: الزكاة [zksrc:1:5000]', 0, 0, 5000];
  const w1 = { ...w0, tx: [row], zk: { ...w0.zk, paid: 5000 } };
  const shifted = structuredClone(w1);
  shifted.cash.splice(0, 1);
  const back = undoZakatPayment(shifted, 0);
  assert.equal(back.cash[0][2], 10000);
  assert.equal(back.zk.paid, 0);
});

test('the account was deleted entirely: undo refuses instead of crediting another account', () => {
  const w0 = { ...base, cash: [['دولار كاش', 'USD', 200], ['نقدي مصري', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 1 });
  const deleted = structuredClone(w1);
  deleted.cash = [['دولار كاش', 'USD', 200]]; // لم يبقَ أي حساب بالجنيه
  assert.throws(() => undoZakatPayment(deleted, 0), /أعد إضافة الحساب/);
  assert.equal(deleted.cash[0][2], 200); // لم يُضف شيء للحساب الخطأ
  assert.equal(deleted.zk.paid, 5000);
  assert.equal(deleted.tx.length, 1);
});

test('the account was reordered only: undo refunds the right account', () => {
  const w0 = { ...base, cash: [['دولار كاش', 'USD', 200], ['نقدي مصري', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 1 });
  const reordered = structuredClone(w1);
  reordered.cash = [['نقدي مصري', 'EGP', 5000], ['دولار كاش', 'USD', 200]];
  const back = undoZakatPayment(reordered, 0);
  assert.equal(back.cash[0][2], 10000);
  assert.equal(back.cash[1][2], 200);
});

test('the original account is gone but a unique account with the same currency exists: refund goes there', () => {
  const w0 = { ...base, cash: [['نقدي مصري', 'EGP', 10000]] };
  const w1 = payZakat(w0, { amount: 5000, date: day, sourceIndex: 0 });
  const renamed = structuredClone(w1);
  renamed.cash = [['محفظة الجنيه', 'EGP', 5000], ['دولار كاش', 'USD', 200]];
  const back = undoZakatPayment(renamed, 0);
  assert.equal(back.cash[0][2], 10000);
});
