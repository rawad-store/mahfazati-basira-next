import test from 'node:test';
import assert from 'node:assert/strict';
import { LockoutGuard, delayForFailures, formatWait, LOCKOUT_DEFAULTS } from './lockout.mjs';
import { MemoryVaultStore } from './index.mjs';

test('the first five failures never block', async () => {
  const g = new LockoutGuard(new MemoryVaultStore());
  for (let i = 1; i <= 5; i++) {
    const st = await g.registerFailure(1_000_000);
    assert.equal(st.blocked, false, `failure ${i} must not block`);
    assert.equal(st.failures, i);
  }
});

test('the sixth failure blocks for 30 seconds and grows from there', async () => {
  const g = new LockoutGuard(new MemoryVaultStore());
  for (let i = 1; i <= 5; i++) await g.registerFailure(1_000_000);
  const sixth = await g.registerFailure(1_000_000);
  assert.equal(sixth.blocked, true);
  assert.equal(sixth.waitMs, 30_000);
  const seventh = await g.registerFailure(1_000_000);
  assert.equal(seventh.waitMs, 60_000);
  const eighth = await g.registerFailure(1_000_000);
  assert.equal(eighth.waitMs, 120_000);
});

test('the wait is capped and never permanent', async () => {
  assert.equal(delayForFailures(5), 0);
  assert.equal(delayForFailures(6), 30_000);
  assert.equal(delayForFailures(40), LOCKOUT_DEFAULTS.maxDelayMs);
  const g = new LockoutGuard(new MemoryVaultStore());
  for (let i = 0; i < 60; i++) await g.registerFailure(1_000_000);
  const st = await g.status(1_000_000);
  assert.ok(st.waitMs <= LOCKOUT_DEFAULTS.maxDelayMs);
});

test('the wait expires on its own', async () => {
  const g = new LockoutGuard(new MemoryVaultStore());
  for (let i = 1; i <= 6; i++) await g.registerFailure(1_000_000);
  assert.equal((await g.status(1_000_000)).blocked, true);
  assert.equal((await g.status(1_000_000 + 30_000)).blocked, false);
});

test('a successful unlock clears the counter and the wait', async () => {
  const g = new LockoutGuard(new MemoryVaultStore());
  for (let i = 1; i <= 7; i++) await g.registerFailure(1_000_000);
  const cleared = await g.registerSuccess();
  assert.equal(cleared.blocked, false);
  assert.equal(cleared.failures, 0);
  const again = await g.registerFailure(1_000_000);
  assert.equal(again.blocked, false);
});

test('the counter survives a reload (persisted in the store)', async () => {
  const store = new MemoryVaultStore();
  const first = new LockoutGuard(store);
  for (let i = 1; i <= 6; i++) await first.registerFailure(1_000_000);
  const second = new LockoutGuard(store);
  const st = await second.status(1_000_000);
  assert.equal(st.blocked, true);
  assert.equal(st.failures, 6);
});

test('a corrupted lockout record fails open, not closed', async () => {
  const store = new MemoryVaultStore();
  await store.set(LOCKOUT_DEFAULTS.key, '{not json');
  const g = new LockoutGuard(store);
  const st = await g.status(1_000_000);
  assert.equal(st.blocked, false);
  assert.equal(st.failures, 0);
});

test('wait times are formatted in Arabic', () => {
  assert.equal(formatWait(45_000), '45 ثانية');
  assert.equal(formatWait(60_000), '1 دقيقة');
  assert.equal(formatWait(150_000), '2 دقيقة و30 ثانية');
});
