import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNIFIED_KEYS,
  isAllowedKey,
  calcZakat,
  nisabFromGramPrice,
  nisabFromOzUsd,
  fnv1aHex,
  canonicalJson,
  importV555UnifiedBackup
} from './index.mjs';

test('isAllowedKey enforces exact v555 allowlist and blocks secrets & logs', () => {
  assert.equal(UNIFIED_KEYS.length, 38);
  assert.equal(isAllowedKey('wlt1'), true);
  assert.equal(isAllowedKey('basira_egx_state_v1'), true);
  assert.equal(isAllowedKey('mf_daily_ai_key_v1'), false);
  assert.equal(isAllowedKey('wlt1_lock'), false);
  assert.equal(isAllowedKey('mf_notif_log_v1'), false);
  assert.equal(isAllowedKey('random_unknown_key'), false);
});

test('zakat calculator matches v555 85g gold nisab rule exactly', () => {
  const gp = 4000;
  assert.equal(nisabFromGramPrice(gp), 340_000);
  assert.equal(calcZakat(300_000, gp), 0);
  assert.equal(calcZakat(400_000, gp), 10_000);
  const ozNisab = nisabFromOzUsd(2700, 50);
  assert.ok(ozNisab > 368_000 && ozNisab < 370_000);
});

test('v555 importer verifies FNV-1a checksum, rejects missing checksum, strips secrets', () => {
  const data = {
    wlt1: '{"usd":50,"tx":[],"cash":[]}',
    basira_egx_state_v1: '{"capital":{"cash":0},"holdings":[]}',
    mf_daily_ai_key_v1: 'SHOULD_BE_STRIPPED',
    unknown_key: 'IGNORED'
  };
  const validBackup = {
    app: 'mahfazati_basira_daily_unified',
    schemaVersion: 2,
    version: 'v555',
    checksum: fnv1aHex(canonicalJson(data)),
    data
  };

  const imported = importV555UnifiedBackup(validBackup);
  assert.equal(imported.schemaVersion, 3);
  assert.equal(imported.acceptedKeysCount, 2);
  assert.deepEqual(imported.strippedSecrets, ['mf_daily_ai_key_v1']);
  assert.deepEqual(imported.skippedKeys, ['unknown_key']);
  assert.equal(imported.data.mf_daily_ai_key_v1, undefined);

  // البصمة الصحيحة لا تكفي: الشكل القديم غير الصالح (cash رقم، capital رقم) صار يُرفض بنيويًا.
  const malformedData = {
    wlt1: '{"cash":1000}',
    basira_egx_state_v1: '{"capital":500}'
  };
  const malformed = {
    app: 'mahfazati_basira_daily_unified',
    schemaVersion: 2,
    version: 'v555',
    checksum: fnv1aHex(canonicalJson(malformedData)),
    data: malformedData
  };
  assert.throws(() => importV555UnifiedBackup(malformed), /STRUCTURE_INVALID/);

  const missingChecksum = { ...validBackup };
  delete missingChecksum.checksum;
  assert.throws(() => importV555UnifiedBackup(missingChecksum), /checksum-missing/);

  const badChecksum = { ...validBackup, checksum: 'deadbeef' };
  assert.throws(() => importV555UnifiedBackup(badChecksum), /CHECKSUM_MISMATCH/);
});
