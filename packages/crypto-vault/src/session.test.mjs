import test from 'node:test';
import assert from 'node:assert/strict';
import { CryptoVault, MemoryVaultStore, encryptEnvelope, createAutoLock } from './index.mjs';

const fast = { iterations: 100_000 };
const pass = 'StrongPass!2026';

test('edits are saved while unlocked and refused after lock', async () => {
  const vault = new CryptoVault(new MemoryVaultStore());
  await vault.create({ n: 1 }, pass, fast);
  await vault.save({ n: 2 });
  await vault.lock();
  await assert.rejects(() => vault.save({ n: 3 }), /VAULT_LOCKED/);
  assert.deepEqual(await vault.unlock(pass), { n: 2 });
});

test('recovery key resets the passphrase and is not stored', async () => {
  const store = new MemoryVaultStore();
  const vault = new CryptoVault(store);
  const key = await vault.create({ n: 7 }, pass, fast);
  assert.ok(!JSON.stringify(await store.snapshot()).includes(key.slice(0, 8)));
  await vault.lock();
  await assert.rejects(() => vault.recover('0'.repeat(64), 'NewStrong!2027'), /DECRYPTION_FAILED/);
  assert.deepEqual(await vault.recover(key, 'NewStrong!2027'), { n: 7 });
  await vault.lock();
  await assert.rejects(() => vault.unlock(pass), /DECRYPTION_FAILED/);
});

test('a stale tab cannot overwrite a replaced vault', async () => {
  const store = new MemoryVaultStore();
  const a = new CryptoVault(store);
  const b = new CryptoVault(store);
  await a.create({ n: 1 }, pass, fast);
  await b.create({ n: 2 }, pass, fast);
  await assert.rejects(() => a.save({ n: 9 }), /VAULT_CHANGED_ELSEWHERE/);
});

test('an old v3 vault is upgraded without losing data', async () => {
  const store = new MemoryVaultStore();
  await store.set('mb_vault_envelope_v3', JSON.stringify(await encryptEnvelope({ n: 5 }, pass, fast)));
  const vault = new CryptoVault(store);
  const res = await vault.unlockAndUpgrade(pass);
  assert.deepEqual(res.data, { n: 5 });
  assert.ok(res.recoveryKey);
  assert.equal(JSON.parse(await vault.exportEncryptedEnvelopeString()).schemaVersion, 4);
});

test('auto lock fires after idle time, and touch cannot revive it', () => {
  let t = 0;
  let locked = 0;
  const lock = createAutoLock({ onLock: () => locked++, timeoutMs: 100, now: () => t, every: () => 1, cancel: () => {} });
  lock.start();
  t = 90; lock.touch();
  t = 150; assert.equal(lock.check(), false);
  t = 500; lock.touch();
  assert.equal(locked, 1);
});

test('an encrypted backup restores only with its passphrase', async () => {
  const a = new CryptoVault(new MemoryVaultStore());
  await a.create({ n: 3 }, pass, fast);
  const raw = await a.exportEncryptedEnvelopeString();
  const b = new CryptoVault(new MemoryVaultStore());
  await assert.rejects(() => b.restore(raw, 'WrongPass!2026'), /DECRYPTION_FAILED/);
  assert.equal(await b.hasVault(), false);
  assert.deepEqual(await b.restore(raw, pass), { n: 3 });
});
