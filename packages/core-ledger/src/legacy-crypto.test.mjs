import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptLegacyForTest, decryptLegacyBackup, isLegacyEncrypted, normalizeLegacyPassphrase } from './legacy-crypto.mjs';
import { importAnyBackup, detectBackupKind } from './backup-formats.mjs';

const wallet = {
  usd: 50, oz: 3110.34768,
  tx: [['Zakat', '2026-12-29', 'دفعة — من: نقدي مصري (5,000.00 EGP) → إلى: الزكاة [zksrc:1:5000]', 0, 0, 5000]],
  man: { lv: 1000000 },
  cash: [['نقدي مصري', 'EGP', 5000]],
  cert: { c: 0 }, im: [], properties: [],
  zk: { base: 1000000, paid: 5000, due: '2027-01-11', debts: [] }
};

test('a v296 encrypted backup is recognised, decrypted and imported', async () => {
  const envelope = await encryptLegacyForTest(wallet, 'TestPass1234');
  assert.equal(isLegacyEncrypted(envelope), true);
  assert.equal(detectBackupKind(envelope), 'legacy-encrypted');
  const pending = importAnyBackup(envelope);
  assert.equal(pending.ok, false);
  assert.equal(pending.requiresPassphrase, true);

  const decrypted = await decryptLegacyBackup(envelope, 'TestPass1234');
  const res = importAnyBackup(decrypted);
  assert.equal(res.ok, true);
  assert.equal(res.kind, 'mahfazati-single');
  assert.equal(res.summary.transactions, 1);
  assert.equal(res.summary.cashAccounts, 1);
});

test('a wrong passphrase fails closed', async () => {
  const envelope = await encryptLegacyForTest(wallet, 'TestPass1234');
  await assert.rejects(() => decryptLegacyBackup(envelope, 'WrongPass'), /DECRYPT_FAILED/);
});

test('a tampered ciphertext fails closed', async () => {
  const envelope = await encryptLegacyForTest(wallet, 'TestPass1234');
  const bytes = Buffer.from(envelope.ct, 'base64');
  bytes[0] = bytes[0] ^ 0xff;
  const tampered = { ...envelope, ct: bytes.toString('base64') };
  await assert.rejects(() => decryptLegacyBackup(tampered, 'TestPass1234'), /DECRYPT_FAILED/);
});

test('absurd iteration counts are refused before any work', async () => {
  const envelope = await encryptLegacyForTest(wallet, 'TestPass1234');
  await assert.rejects(() => decryptLegacyBackup({ ...envelope, it: 10 }, 'TestPass1234'), /BAD_ITERATIONS/);
  await assert.rejects(() => decryptLegacyBackup({ ...envelope, it: 9e9 }, 'TestPass1234'), /BAD_ITERATIONS/);
});

test('Arabic-Indic digits in the passphrase are normalised like the old app', () => {
  assert.equal(normalizeLegacyPassphrase('١٢٣٤٥٦٧٨'), '12345678');
});

test('an envelope with a missing field is not treated as legacy-encrypted', () => {
  assert.equal(isLegacyEncrypted({ mahfazati_enc: 1, salt: 'a', iv: 'b' }), false);
});
