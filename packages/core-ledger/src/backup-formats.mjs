import { fnv1aHex, canonicalJson } from './v555-importer.mjs';
import { validateUnifiedData, validateWallet, validateBasiraState, parseJsonField, summarizeData } from './structural-validation.mjs';
import { isLegacyEncrypted } from './legacy-crypto.mjs';

const UNIFIED_APP = 'mahfazati_basira_daily_unified';
const ENCRYPTED_FORMAT = 'mb-encrypted-vault';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** شكل المحفظة المفردة: كائن فيه حقول المحفظة المعروفة. */
export function looksLikeWallet(obj) {
  if (!isPlainObject(obj)) return false;
  const marks = ['tx', 'cash', 'man', 'zk', 'usd', 'oz', 'im', 'properties', 'cert'];
  const hits = marks.filter((k) => k in obj).length;
  return hits >= 2 && ('tx' in obj || 'cash' in obj || 'man' in obj || 'zk' in obj);
}

/** شكل حالة بصيرة المفردة. */
export function looksLikeBasiraState(obj) {
  if (!isPlainObject(obj)) return false;
  const marks = ['capital', 'holdings', 'bars', 'flows', 'egx'];
  const hits = marks.filter((k) => k in obj).length;
  return hits >= 1 && ('capital' in obj || 'holdings' in obj);
}

/** يحدد نوع الملف قبل أي استيراد. */
export function detectBackupKind(parsed) {
  if (!isPlainObject(parsed)) return 'unknown';
  if (parsed.format === ENCRYPTED_FORMAT) return 'encrypted-vault';
  if (isLegacyEncrypted(parsed)) return 'legacy-encrypted';
  if (parsed.app === UNIFIED_APP) return 'unified';
  if (['mahfazati', 'basira', 'mahfazati_basira'].includes(parsed.app) && isPlainObject(parsed.data ?? parsed.payload)) {
    return parsed.app === 'basira' ? 'basira-single' : parsed.app === 'mahfazati' ? 'mahfazati-single' : 'wrapped-suite';
  }
  if (looksLikeWallet(parsed)) return 'mahfazati-single';
  if (looksLikeBasiraState(parsed)) return 'basira-single';
  return 'unknown';
}

function parseInput(raw) {
  if (typeof raw !== 'string') return { ok: true, value: raw };
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return { ok: false, code: 'EMPTY_FILE' };
  if (cleaned.length > 10 * 1024 * 1024) return { ok: false, code: 'PAYLOAD_TOO_LARGE' };
  try {
    const value = JSON.parse(cleaned, (k, v) => (['__proto__', 'constructor', 'prototype'].includes(k) ? undefined : v));
    return { ok: true, value };
  } catch {
    return { ok: false, code: 'NOT_JSON' };
  }
}

function verifyChecksum(wrapper, report) {
  if (!wrapper.checksum) {
    report.warn('CHECKSUM_MISSING', 'checksum', 'الملف بدون بصمة سلامة');
    return;
  }
  if (typeof wrapper.checksum !== 'string') {
    report.err('BAD_CHECKSUM', 'checksum', 'البصمة ليست نصًا');
    return;
  }
  const expected = fnv1aHex(canonicalJson(wrapper.data ?? wrapper.payload ?? {}));
  if (expected !== wrapper.checksum.toLowerCase()) {
    report.err('CHECKSUM_MISMATCH', 'checksum', 'الملف مُعدَّل أو تالف');
  }
}

function str(v) {
  if (typeof v === 'string') return v;
  try { return JSON.stringify(v); } catch { return ''; }
}

/**
 * يستورد أي نسخة مدعومة إلى بيانات خزنة موحّدة `{ key: string }`.
 * يرفض ما لا يستطيع تشغيل التطبيق عليه، ويُرجع تقريرًا بما قُبل وحُذف.
 */
export function importAnyBackup(rawOrObject) {
  const parsedResult = parseInput(rawOrObject);
  if (!parsedResult.ok) {
    return { ok: false, kind: 'invalid', code: parsedResult.code, errors: [{ code: parsedResult.code, path: '$' }], warnings: [] };
  }
  const parsed = parsedResult.value;
  const kind = detectBackupKind(parsed);

  if (kind === 'legacy-encrypted') {
    return { ok: false, kind, code: 'NEEDS_PASSPHRASE', errors: [{ code: 'NEEDS_PASSPHRASE', path: '$' }], warnings: [], requiresPassphrase: true };
  }
  if (kind === 'encrypted-vault') {
    return { ok: false, kind, code: 'NEEDS_PASSPHRASE', errors: [{ code: 'NEEDS_PASSPHRASE', path: '$' }], warnings: [], requiresPassphrase: true };
  }
  if (kind === 'unknown') {
    return {
      ok: false,
      kind,
      code: 'UNKNOWN_FORMAT',
      errors: [{ code: 'UNKNOWN_FORMAT', path: '$', detail: 'شكل غير معروف — المدعوم: النسخة الموحّدة، نسخة محفظتي، نسخة بصيرة، النسخة المشفّرة' }],
      warnings: []
    };
  }

  // ----- unified (v555 / v556 / v565 ...) -----
  if (kind === 'unified') {
    const report = { errors: [], warnings: [] };
    const probe = { errors: [], warnings: [], err(c, p, d = '') { this.errors.push({ code: c, path: p, detail: d }); }, warn(c, p, d = '') { this.warnings.push({ code: c, path: p, detail: d }); } };
    verifyChecksum(parsed, probe);
    if (probe.errors.length) return { ok: false, kind, code: probe.errors[0].code, errors: probe.errors, warnings: probe.warnings };
    const data = {};
    const skipped = [];
    for (const [k, v] of Object.entries(parsed.data || {})) {
      if (k === 'wlt1_lock' || k === 'mf_daily_ai_key_v1' || /_notif_log_v\d+$/.test(k)) { skipped.push(k); continue; }
      data[k] = str(v);
    }
    const struct = validateUnifiedData(data);
    return {
      ok: struct.ok,
      kind,
      code: struct.ok ? null : struct.errors[0].code,
      sourceVersion: parsed.version || '',
      data: struct.ok ? data : null,
      errors: struct.errors,
      warnings: [...probe.warnings, ...struct.warnings],
      skipped,
      summary: summarizeData(data)
    };
  }

  // ----- single app backup, raw or wrapped -----
  const wrapper = isPlainObject(parsed) && isPlainObject(parsed.data ?? parsed.payload) && parsed.app ? parsed : null;
  const body = wrapper ? (wrapper.data ?? wrapper.payload) : parsed;
  const report = { errors: [], warnings: [], err(c, p, d = '') { this.errors.push({ code: c, path: p, detail: d }); }, warn(c, p, d = '') { this.warnings.push({ code: c, path: p, detail: d }); } };
  if (wrapper) verifyChecksum(wrapper, report);
  if (report.errors.length) return { ok: false, kind, code: report.errors[0].code, errors: report.errors, warnings: report.warnings };

  // wrapped suites may carry several keys already
  const data = {};
  const skipped = [];
  const keys = ['wlt1', 'basira_egx_state_v1'];
  for (const [k, v] of Object.entries(body)) {
    if (k === 'wlt1_lock' || k === 'mf_daily_ai_key_v1' || /_notif_log_v\d+$/.test(k)) { skipped.push(k); continue; }
    if (keys.includes(k)) data[k] = str(v);
  }

  const walletLike = kind === 'mahfazati-single' ? body : (body.wallet ?? body.wlt1);
  const basiraLike = kind === 'basira-single' ? body : (body.basira ?? body.state);

  if (walletLike !== undefined && data.wlt1 === undefined) {
    const w = typeof walletLike === 'string' ? parseJsonField(walletLike) : { ok: true, value: walletLike };
    if (!w.ok) return { ok: false, kind, code: 'BAD_WLT1', errors: [{ code: 'BAD_WLT1', path: 'wlt1', detail: w.code }], warnings: report.warnings };
    const wr = validateWallet(w.value);
    if (!wr.ok) return { ok: false, kind, code: wr.errors[0].code, errors: wr.errors, warnings: [...report.warnings, ...wr.warnings] };
    data.wlt1 = str(w.value);
    report.warnings.push(...wr.warnings);
  }

  if (basiraLike !== undefined && data.basira_egx_state_v1 === undefined) {
    const b = typeof basiraLike === 'string' ? parseJsonField(basiraLike) : { ok: true, value: basiraLike };
    if (!b.ok) return { ok: false, kind, code: 'BAD_BASIRA', errors: [{ code: 'BAD_BASIRA', path: 'basira', detail: b.code }], warnings: report.warnings };
    const br = validateBasiraState(b.value);
    if (!br.ok) return { ok: false, kind, code: br.errors[0].code, errors: br.errors, warnings: [...report.warnings, ...br.warnings] };
    data.basira_egx_state_v1 = str(b.value);
    report.warnings.push(...br.warnings);
  }

  if (!Object.keys(data).length) {
    return { ok: false, kind, code: 'NOTHING_TO_IMPORT', errors: [{ code: 'NOTHING_TO_IMPORT', path: '$', detail: 'لا توجد بيانات معروفة داخل الملف' }], warnings: report.warnings };
  }

  return {
    ok: true,
    kind,
    sourceVersion: wrapper?.version || '',
    data,
    errors: [],
    warnings: report.warnings,
    skipped,
    summary: summarizeData(data)
  };
}
