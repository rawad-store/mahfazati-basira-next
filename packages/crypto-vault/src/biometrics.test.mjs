import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MemoryVaultStore,
  isBiometricAvailable,
  isBiometricEnabled,
  disableBiometric,
  unlockWithBiometric,
  BIO_CRED_KEY
} from './index.mjs';

test('biometrics: reports unavailable safely in Node environment', async () => {
  const avail = await isBiometricAvailable();
  assert.equal(avail, false);
});

test('biometrics: isBiometricEnabled returns false on empty or corrupt store', async () => {
  const store = new MemoryVaultStore();
  assert.equal(await isBiometricEnabled(store), false);
  await store.set(BIO_CRED_KEY, '{bad-json');
  assert.equal(await isBiometricEnabled(store), false);
  await store.set(BIO_CRED_KEY, JSON.stringify({ version: 1, credentialId: 'abc', iv: 'def', ciphertext: 'ghi' }));
  assert.equal(await isBiometricEnabled(store), true);
  await disableBiometric(store);
  assert.equal(await isBiometricEnabled(store), false);
});

test('biometrics: unlockWithBiometric fails closed when not enabled or corrupt', async () => {
  const store = new MemoryVaultStore();
  await assert.rejects(() => unlockWithBiometric(store), /BIOMETRIC_NOT_ENABLED/);
  await store.set(BIO_CRED_KEY, '{invalid');
  await assert.rejects(() => unlockWithBiometric(store), /BIOMETRIC_RECORD_CORRUPT/);
});
