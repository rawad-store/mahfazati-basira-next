import test from 'node:test';
import assert from 'node:assert/strict';
import { importAnyBackup, detectBackupKind } from './backup-formats.mjs';
import { validateUnifiedData, validateWallet, validateBasiraState } from './structural-validation.mjs';
import { fnv1aHex, canonicalJson } from './v555-importer.mjs';

const wallet = {
  usd: 50, oz: 3110.34768, tx: [['Zakat', '2026-12-29', 'دفعة — من: نقدي مصري (5,000.00 EGP) → إلى: الزكاة [zksrc:1:5000]', 0, 0, 5000]],
  man: { lv: 1000000 },
  cash: [['دولار كاش', 'USD', 200], ['نقدي مصري', 'EGP', 5000]],
  cert: { c: 0, bd: '2025-12-31', rates: [] },
  im: [],
  properties: [{ name: 'شقة', value: 500000, intent: 'trade' }],
  zk: { base: 1000000, paid: 5000, due: '2027-01-11', debts: [{ n: 'قرض', a: 5000 }] }
};
const basira = { capital: { cash: 0, ops: 0, realized: 0, divs: 0 }, holdings: [{ sym: 'COMI', qty: 10, price: 90 }], bars: {} };

function unified(data, { checksum } = {}) {
  return { app: 'mahfazati_basira_daily_unified', version: 'v565', data, checksum: checksum ?? fnv1aHex(canonicalJson(data)) };
}
const goodData = { wlt1: JSON.stringify(wallet), basira_egx_state_v1: JSON.stringify(basira), theme: 'dark' };

test('unified backup with a valid checksum and structure imports', () => {
  const res = importAnyBackup(unified(goodData));
  assert.equal(res.ok, true);
  assert.equal(res.kind, 'unified');
  assert.equal(res.summary.transactions, 1);
  assert.equal(res.summary.cashAccounts, 2);
  assert.equal(res.summary.properties, 1);
  assert.equal(res.summary.holdings, 1);
  assert.deepEqual(res.errors, []);
});

test('a valid checksum is not enough: wlt1 as a number is rejected', () => {
  const data = { ...goodData, wlt1: 5 };
  const res = importAnyBackup(unified(data));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BAD_WLT1');
});

test('a valid checksum is not enough: wlt1 as non-JSON text is rejected', () => {
  const data = { ...goodData, wlt1: 'not json at all' };
  const res = importAnyBackup(unified(data));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BAD_WLT1');
});

test('a tampered payload is rejected before structure checks', () => {
  const wrapped = unified(goodData);
  wrapped.data.theme = 'light';
  const res = importAnyBackup(wrapped);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CHECKSUM_MISMATCH');
});

test('structurally broken wallet rows are rejected', () => {
  const broken = JSON.parse(JSON.stringify(wallet));
  broken.tx.push(['Zakat', '2026-13-45', 'تاريخ غلط', 0, 0, 100]);
  const res = importAnyBackup(unified({ wlt1: JSON.stringify(broken) }));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BAD_TX_DATE');
});

test('unknown transaction types are rejected', () => {
  const broken = JSON.parse(JSON.stringify(wallet));
  broken.tx.push(['Wat', '2026-12-29', 'نوع غريب', 0, 0, 1]);
  const res = importAnyBackup(unified({ wlt1: JSON.stringify(broken) }));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BAD_TX_TYPE');
});

test('a cash account with a bad currency is rejected', () => {
  const broken = JSON.parse(JSON.stringify(wallet));
  broken.cash.push(['حساب', 'EG', 10]);
  const res = importAnyBackup(unified({ wlt1: JSON.stringify(broken) }));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BAD_CASH_CURRENCY');
});

test('basira state with capital as a number is rejected', () => {
  const res = importAnyBackup(unified({ wlt1: JSON.stringify(wallet), basira_egx_state_v1: '{"capital":500}' }));
  assert.equal(res.ok, false);
  assert.equal(res.code, 'BAD_BASIRA_CAPITAL');
});

test('a mahfazati single wallet file imports', () => {
  const res = importAnyBackup(wallet);
  assert.equal(res.ok, true);
  assert.equal(res.kind, 'mahfazati-single');
  assert.equal(res.summary.transactions, 1);
  assert.ok(res.data.wlt1);
});

test('a wrapped mahfazati file with a checksum imports', () => {
  const wrapped = { app: 'mahfazati', version: 'v565', data: { wlt1: wallet }, checksum: fnv1aHex(canonicalJson({ wlt1: wallet })) };
  const res = importAnyBackup(wrapped);
  assert.equal(res.ok, true);
  assert.equal(res.kind, 'mahfazati-single');
});

test('a wrapped file with a wrong checksum is rejected', () => {
  const wrapped = { app: 'mahfazati', data: { wlt1: wallet }, checksum: 'deadbeef' };
  const res = importAnyBackup(wrapped);
  assert.equal(res.ok, false);
  assert.equal(res.code, 'CHECKSUM_MISMATCH');
});

test('a basira single state file imports', () => {
  const res = importAnyBackup(basira);
  assert.equal(res.ok, true);
  assert.equal(res.kind, 'basira-single');
  assert.equal(res.summary.holdings, 1);
  assert.ok(res.data.basira_egx_state_v1);
});

test('an encrypted vault envelope asks for the passphrase instead of guessing', () => {
  const res = importAnyBackup({ format: 'mb-encrypted-vault', schemaVersion: 3, ciphertext: 'abc' });
  assert.equal(res.ok, false);
  assert.equal(res.kind, 'encrypted-vault');
  assert.equal(res.requiresPassphrase, true);
});

test('an unknown shape is refused with a clear code', () => {
  const res = importAnyBackup({ hello: 'world' });
  assert.equal(res.ok, false);
  assert.equal(res.code, 'UNKNOWN_FORMAT');
});

test('non-JSON text is refused', () => {
  const res = importAnyBackup('hello');
  assert.equal(res.ok, false);
  assert.equal(res.code, 'NOT_JSON');
});

test('prototype pollution keys never survive the parse', () => {
  const raw = '{"app":"mahfazati_basira_daily_unified","data":{"wlt1":"{}","__proto__":{"polluted":true}},"checksum":"x"}';
  const res = importAnyBackup(raw);
  assert.equal(res.ok, false);
});

test('validateWallet flags a broken zakat cycle and accepts a healthy one', () => {
  assert.equal(validateWallet(wallet).ok, true);
  const bad = { ...wallet, zk: { base: 'x', paid: 0, due: '2027-01-11', debts: [] } };
  assert.equal(validateWallet(bad).ok, false);
});

test('validateBasiraState accepts a healthy state', () => {
  assert.equal(validateBasiraState(basira).ok, true);
});

test('validateUnifiedData requires wlt1', () => {
  const report = validateUnifiedData({ theme: 'dark' });
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.code === 'MISSING_WLT1'));
});

test('detectBackupKind recognises every supported shape', () => {
  assert.equal(detectBackupKind({ app: 'mahfazati_basira_daily_unified', data: {} }), 'unified');
  assert.equal(detectBackupKind({ format: 'mb-encrypted-vault' }), 'encrypted-vault');
  assert.equal(detectBackupKind(wallet), 'mahfazati-single');
  assert.equal(detectBackupKind(basira), 'basira-single');
  assert.equal(detectBackupKind({ app: 'mahfazati', data: { wlt1: wallet } }), 'mahfazati-single');
  assert.equal(detectBackupKind({ nope: 1 }), 'unknown');
});
