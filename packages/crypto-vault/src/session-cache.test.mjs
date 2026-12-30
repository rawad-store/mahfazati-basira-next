import test from 'node:test';
import assert from 'node:assert/strict';
import { CryptoVault, MemoryVaultStore, MemorySessionCache } from './index.mjs';

test('tryRestoreSession restores unlocked v4 vault across simulated reload without passphrase', async () => {
  const store = new MemoryVaultStore();
  const cache = new MemorySessionCache();
  const vault1 = new CryptoVault(store, { sessionCache: cache, sessionTtlMs: 60_000 });
  await vault1.create({ usd: 50, cash: [['نقدي', 'EGP', 1000]] }, 'StrongPass!123', { iterations: 100_000 });

  const vault2 = new CryptoVault(store, { sessionCache: cache, sessionTtlMs: 60_000 });
  assert.equal(vault2.isUnlocked, false);
  const restored = await vault2.tryRestoreSession();
  assert.ok(restored && restored.data);
  assert.equal(restored.data.usd, 50);
  assert.equal(vault2.isUnlocked, true);
});

test('lock() clears session cache so reload requires unlocking again', async () => {
  const store = new MemoryVaultStore();
  const cache = new MemorySessionCache();
  const vault1 = new CryptoVault(store, { sessionCache: cache });
  await vault1.create({ usd: 49 }, 'StrongPass!123', { iterations: 100_000 });
  await vault1.lock();

  const vault2 = new CryptoVault(store, { sessionCache: cache });
  const restored = await vault2.tryRestoreSession();
  assert.equal(restored, null);
  assert.equal(vault2.isUnlocked, false);
});

test('expired session cache fails closed and clears itself', async () => {
  const store = new MemoryVaultStore();
  const cache = new MemorySessionCache();
  const vault1 = new CryptoVault(store, { sessionCache: cache });
  await vault1.create({ usd: 51 }, 'StrongPass!123', { iterations: 100_000 });
  const entry = await cache.get();
  await cache.set({ ...entry, expiresAt: Date.now() - 1000 });

  const vault2 = new CryptoVault(store, { sessionCache: cache });
  assert.equal(await vault2.tryRestoreSession(), null);
  assert.equal(await cache.get(), null);
});

test('touchSession extends sliding expiration without re-entering passphrase', async () => {
  const store = new MemoryVaultStore();
  const cache = new MemorySessionCache();
  const vault = new CryptoVault(store, { sessionCache: cache, sessionTtlMs: 60_000 });
  await vault.create({ usd: 50 }, 'StrongPass!123', { iterations: 100_000 });
  const before = (await cache.get()).expiresAt;
  await cache.set({ ...(await cache.get()), expiresAt: before - 30_000 });
  const ok = await vault.touchSession();
  assert.equal(ok, true);
  const after = (await cache.get()).expiresAt;
  assert.ok(after > before - 10_000);
});
