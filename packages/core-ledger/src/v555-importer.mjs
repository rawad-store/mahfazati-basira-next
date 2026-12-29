import { isAllowedKey, EXCLUDED_SECRETS } from './constants.mjs';
import { validateUnifiedData } from './structural-validation.mjs';

export function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8);
}

export function canonicalJson(obj) {
  const keys = Object.keys(obj || {}).sort();
  const out = {};
  for (const k of keys) out[k] = obj[k];
  return JSON.stringify(out);
}

/**
 * Strictly validates and imports a legacy v555 unified backup (`mahfazati_basira_daily_unified`).
 * Mirrors the v555 rule: missing checksum is rejected, secrets are stripped, unknown keys ignored.
 */
export function importV555UnifiedBackup(rawOrObject) {
  let parsed = rawOrObject;
  if (typeof rawOrObject === 'string') {
    const cleaned = rawOrObject.replace(/^\uFEFF/, '').trim();
    if (cleaned.length > 10 * 1024 * 1024) {
      throw new Error('PAYLOAD_TOO_LARGE');
    }
    parsed = JSON.parse(cleaned, (k, v) =>
      k === '__proto__' || k === 'constructor' || k === 'prototype' ? undefined : v
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new Error('INVALID_BACKUP_OBJECT');
  }
  if (parsed.app !== 'mahfazati_basira_daily_unified' || !parsed.data || typeof parsed.data !== 'object') {
    throw new Error('NOT_UNIFIED_V555_BACKUP');
  }
  if (!parsed.checksum || typeof parsed.checksum !== 'string') {
    throw new Error('checksum-missing');
  }

  const expected = fnv1aHex(canonicalJson(parsed.data));
  if (expected !== parsed.checksum.toLowerCase()) {
    throw new Error('CHECKSUM_MISMATCH');
  }

  const cleanData = {};
  const skippedKeys = [];
  const strippedSecrets = [];

  for (const [k, v] of Object.entries(parsed.data)) {
    if (EXCLUDED_SECRETS.includes(k)) {
      strippedSecrets.push(k);
      continue;
    }
    if (!isAllowedKey(k)) {
      skippedKeys.push(k);
      continue;
    }
    cleanData[k] = v;
  }

  // البصمة تثبت عدم التعديل، والتحقق البنيوي يثبت أن البيانات قابلة للتشغيل.
  const structure = validateUnifiedData(cleanData);
  if (!structure.ok) {
    const first = structure.errors[0];
    const err = new Error(`STRUCTURE_INVALID:${first.code}:${first.path}`);
    err.code = 'STRUCTURE_INVALID';
    err.details = structure.errors;
    throw err;
  }

  return {
    schemaVersion: 3,
    sourceVersion: parsed.version || 'v555',
    importedAt: new Date().toISOString(),
    acceptedKeysCount: Object.keys(cleanData).length,
    strippedSecrets,
    skippedKeys,
    warnings: structure.warnings,
    data: cleanData
  };
}
