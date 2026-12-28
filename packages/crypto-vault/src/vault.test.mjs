import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CryptoVault,
  MemoryVaultStore,
  encryptEnvelope,
  decryptEnvelope,
  safeJsonParse,
  clampIterations
} from './index.mjs';

test('encrypts and decrypts payload with AES-256-GCM and verifies integrity', async () => {
  const payload = { wlt1: { cash: 40124.42 }, app: 'mahfazati-next' };
  const env = await encryptEnvelope(payload, 'StrongPass!2026', { iterations: 100_000 });
  assert.equal(env.format, 'mb-encrypted-vault');
  assert.equal(env.schemaVersion, 3);
  assert.equal(env.cipher, 'AES-256-GCM');
  assert.equal(env.iter, 100_000);

  const dec = await decryptEnvelope(env, 'StrongPass!2026');
  assert.deepEqual(dec, payload);
});

test('rejects wrong passphrase and tampered ciphertext', async () => {
  const env = await encryptEnvelope({ secret: 123 }, 'CorrectHorse!99', { iterations: 100_000 });
  await assert.rejects(() => decryptEnvelope(env, 'WrongPass!99'), /DECRYPTION_FAILED/);

  const tampered = { ...env, ciphertext: env.ciphertext.slice(0, -2) + 'AA' };
  await assert.rejects(() => decryptEnvelope(tampered, 'CorrectHorse!99'), /DECRYPTION_FAILED/);
});

test('blocks prototype pollution in safeJsonParse', () => {
  const parsed = safeJsonParse('{"__proto__":{"polluted":true},"ok":1}');
  assert.equal(({}).polluted, undefined);
  assert.equal(parsed.ok, 1);
});

test('clampIterations falls back safely outside [100k, 5M]', () => {
  assert.equal(clampIterations(500), 600_000);
  assert.equal(clampIterations(99_999_999), 600_000);
  assert.equal(clampIterations(250_000), 250_000);
});

test('CryptoVault fails closed on corrupted stored lock', async () => {
  const store = new MemoryVaultStore();
  await store.set('mb_vault_envelope_v3', '{corrupted-json');
  const vault = new CryptoVault(store);
  await assert.rejects(() => vault.unlock('StrongPass!2026'), /VAULT_CORRUPTED_FAIL_CLOSED/);
  assert.equal(vault.isCorrupted, true);
  assert.equal(vault.isUnlocked, false);
});

test('rejects invalid salt/iv lengths and supports changePassphrase', async () => {
  const store = new MemoryVaultStore();
  const vault = new CryptoVault(store);
  await vault.saveEncrypted({ balance: 500 }, 'OldStrong!2026', { iterations: 100_000 });
  await vault.changePassphrase('OldStrong!2026', 'NewStrong!2027', { iterations: 100_000 });
  await assert.rejects(() => vault.unlock('OldStrong!2026'), /DECRYPTION_FAILED/);
  const unlocked = await vault.unlock('NewStrong!2027');
  assert.deepEqual(unlocked, { balance: 500 });

  const env = JSON.parse(await vault.exportEncryptedEnvelopeString());
  await assert.rejects(() => decryptEnvelope({ ...env, iv: 'AAAA' }, 'NewStrong!2027'), /ENVELOPE_INVALID_IV/);
});
