/**
 * التحقق البنيوي للنسخ الاحتياطية بعد التحقق من البصمة.
 *
 * البصمة تثبت أن الملف لم يُعدَّل، ولا تثبت أن داخله بيانات صالحة:
 * قد تكون `wlt1` رقمًا أو نصًا ليس JSON أو كائنًا ناقص الحقول. هنا نرفض
 * ما لا نستطيع تشغيل التطبيق عليه، ونحذّر عمّا يُشغَّل لكنه مشكوك فيه.
 */

export const STRUCT_LIMITS = Object.freeze({
  maxDepth: 12,
  maxNodes: 300000,
  maxBytes: 10 * 1024 * 1024,
  maxErrors: 40
});

const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
const TX_TYPES = new Set(['Gold', 'Stocks', 'Crypto', 'Cert', 'Fee', 'Tathir', 'Zakat', 'ZakatStocks', 'Profit', 'Other', 'Library', 'RealEstate']);
const PROPERTY_INTENTS = new Set(['own_use', 'rental', 'trade']);
const CURRENCIES = /^[A-Z]{3}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isFiniteNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isNumLike = (v) => (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)));
const isDate = (v) => {
  if (typeof v !== 'string' || !DATE_RE.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
};

function makeReport() {
  const errors = [];
  const warnings = [];
  return {
    errors,
    warnings,
    err(code, path, detail = '') {
      if (errors.length < STRUCT_LIMITS.maxErrors) errors.push({ code, path, detail });
    },
    warn(code, path, detail = '') {
      if (warnings.length < STRUCT_LIMITS.maxErrors) warnings.push({ code, path, detail });
    },
    get ok() {
      return errors.length === 0;
    }
  };
}

/** يمنع التلوث بالـ prototype ويتحقق من العمق وعدد العُقد والحجم. */
export function scanSafety(value, report, path = '$', depth = 0, counter = { n: 0 }) {
  counter.n += 1;
  if (counter.n > STRUCT_LIMITS.maxNodes) {
    report.err('TOO_MANY_NODES', path, `أكثر من ${STRUCT_LIMITS.maxNodes} عنصر`);
    return;
  }
  if (depth > STRUCT_LIMITS.maxDepth) {
    report.err('TOO_DEEP', path, `أعمق من ${STRUCT_LIMITS.maxDepth} مستوى`);
    return;
  }
  if (value === null || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    value.forEach((item, i) => scanSafety(item, report, `${path}[${i}]`, depth + 1, counter));
    return;
  }
  for (const key of Object.keys(value)) {
    if (FORBIDDEN.has(key)) {
      report.err('FORBIDDEN_KEY', `${path}.${key}`, 'مفتاح يلوّث prototype');
      continue;
    }
    scanSafety(value[key], report, `${path}.${key}`, depth + 1, counter);
  }
}

/** يتحقق أن نصًا يبدو JSON صالحًا فعلًا. */
export function parseJsonField(raw) {
  if (typeof raw !== 'string') return { ok: false, code: 'NOT_A_STRING' };
  const trimmed = raw.trim();
  if (!trimmed) return { ok: false, code: 'EMPTY_STRING' };
  if (trimmed.length > STRUCT_LIMITS.maxBytes) return { ok: false, code: 'TOO_LARGE' };
  if (!/^[[{]/.test(trimmed)) return { ok: false, code: 'NOT_JSON_TEXT' };
  try {
    const parsed = JSON.parse(trimmed, (k, v) => (FORBIDDEN.has(k) ? undefined : v));
    return { ok: true, value: parsed };
  } catch {
    return { ok: false, code: 'INVALID_JSON' };
  }
}

/** يتحقق من محفظة `wlt1`. */
export function validateWallet(wlt, report = makeReport()) {
  if (!isPlainObject(wlt)) {
    report.err('WALLET_NOT_OBJECT', 'wlt1', typeof wlt);
    return report;
  }
  scanSafety(wlt, report, 'wlt1');

  if (wlt.usd !== undefined && !isNumLike(wlt.usd)) report.err('BAD_USD', 'wlt1.usd');
  else if (isNumLike(wlt.usd) && Number(wlt.usd) <= 0) report.warn('ZERO_USD', 'wlt1.usd', 'سعر الدولار صفر أو أقل');
  if (wlt.oz !== undefined && !isNumLike(wlt.oz)) report.err('BAD_OZ', 'wlt1.oz');

  if (wlt.man !== undefined) {
    if (!isPlainObject(wlt.man)) report.err('BAD_MAN', 'wlt1.man');
    else for (const [k, v] of Object.entries(wlt.man)) {
      if (k === 'sd' || k === 'cd') continue;
      if (!isNumLike(v) && !(typeof v === 'string' && (v === '' || isDate(v)))) report.err('BAD_MAN_FIELD', `wlt1.man.${k}`);
    }
  }

  if (wlt.cash !== undefined) {
    if (!Array.isArray(wlt.cash)) report.err('BAD_CASH', 'wlt1.cash');
    else wlt.cash.forEach((acc, i) => {
      if (!Array.isArray(acc) || acc.length < 3) return report.err('BAD_CASH_ACCOUNT', `wlt1.cash[${i}]`);
      if (typeof acc[0] !== 'string' || !acc[0].trim()) report.err('BAD_CASH_NAME', `wlt1.cash[${i}][0]`);
      if (typeof acc[1] !== 'string' || !CURRENCIES.test(acc[1])) report.err('BAD_CASH_CURRENCY', `wlt1.cash[${i}][1]`);
      if (!isNumLike(acc[2])) report.err('BAD_CASH_BALANCE', `wlt1.cash[${i}][2]`);
      else if (Number(acc[2]) < 0) report.warn('NEGATIVE_CASH', `wlt1.cash[${i}][2]`);
    });
  }

  if (wlt.tx !== undefined) {
    if (!Array.isArray(wlt.tx)) report.err('BAD_TX', 'wlt1.tx');
    else wlt.tx.forEach((row, i) => {
      if (!Array.isArray(row) || row.length < 6) return report.err('BAD_TX_ROW', `wlt1.tx[${i}]`);
      if (!TX_TYPES.has(row[0])) report.err('BAD_TX_TYPE', `wlt1.tx[${i}][0]`, String(row[0]));
      if (!isDate(row[1])) report.err('BAD_TX_DATE', `wlt1.tx[${i}][1]`, String(row[1]));
      if (row[2] !== undefined && typeof row[2] !== 'string') report.err('BAD_TX_NOTE', `wlt1.tx[${i}][2]`);
      for (const j of [3, 4, 5]) {
        if (row[j] !== undefined && !isNumLike(row[j])) report.err('BAD_TX_NUMBER', `wlt1.tx[${i}][${j}]`);
      }
    });
  }

  if (wlt.im !== undefined) {
    if (!Array.isArray(wlt.im)) report.err('BAD_IM', 'wlt1.im');
    else wlt.im.forEach((m, i) => {
      if (!isPlainObject(m)) return report.err('BAD_IM_ROW', `wlt1.im[${i}]`);
      if (!isDate(m.d)) report.err('BAD_IM_DATE', `wlt1.im[${i}].d`, String(m.d));
      for (const k of ['q', 'tq', 'te', 'hm']) {
        if (m[k] !== undefined && !isNumLike(m[k])) report.err('BAD_IM_NUMBER', `wlt1.im[${i}].${k}`);
      }
      if (m.a !== undefined && !isPlainObject(m.a)) report.err('BAD_IM_ALLOC', `wlt1.im[${i}].a`);
      if (m.cx !== undefined && !Array.isArray(m.cx)) report.err('BAD_IM_CASH', `wlt1.im[${i}].cx`);
    });
  }

  if (wlt.properties !== undefined) {
    if (!Array.isArray(wlt.properties)) report.err('BAD_PROPERTIES', 'wlt1.properties');
    else wlt.properties.forEach((p, i) => {
      if (!isPlainObject(p)) return report.err('BAD_PROPERTY', `wlt1.properties[${i}]`);
      if (typeof p.name !== 'string' || !p.name.trim()) report.err('BAD_PROPERTY_NAME', `wlt1.properties[${i}].name`);
      if (!isNumLike(p.value)) report.err('BAD_PROPERTY_VALUE', `wlt1.properties[${i}].value`);
      if (!PROPERTY_INTENTS.has(p.intent)) report.err('BAD_PROPERTY_INTENT', `wlt1.properties[${i}].intent`, String(p.intent));
    });
  }

  if (wlt.zk !== undefined) {
    if (!isPlainObject(wlt.zk)) report.err('BAD_ZK', 'wlt1.zk');
    else {
      for (const k of ['base', 'paid']) {
        if (wlt.zk[k] !== undefined && !isNumLike(wlt.zk[k])) report.err('BAD_ZK_NUMBER', `wlt1.zk.${k}`);
      }
      if (wlt.zk.due !== undefined && wlt.zk.due !== null && wlt.zk.due !== '' && !isDate(wlt.zk.due)) {
        report.err('BAD_ZK_DUE', 'wlt1.zk.due', String(wlt.zk.due));
      }
      if (wlt.zk.debts !== undefined) {
        if (!Array.isArray(wlt.zk.debts)) report.err('BAD_ZK_DEBTS', 'wlt1.zk.debts');
        else wlt.zk.debts.forEach((d, i) => {
          if (!isPlainObject(d)) return report.err('BAD_DEBT', `wlt1.zk.debts[${i}]`);
          if (typeof d.n !== 'string' || !d.n.trim()) report.err('BAD_DEBT_NAME', `wlt1.zk.debts[${i}].n`);
          if (!isNumLike(d.a)) report.err('BAD_DEBT_AMOUNT', `wlt1.zk.debts[${i}].a`);
        });
      }
      if (wlt.zk.payments !== undefined && !Array.isArray(wlt.zk.payments)) report.err('BAD_ZK_PAYMENTS', 'wlt1.zk.payments');
    }
  }

  if (wlt.cert !== undefined && !isPlainObject(wlt.cert)) report.err('BAD_CERT', 'wlt1.cert');
  if (wlt.egx !== undefined && !isPlainObject(wlt.egx)) report.err('BAD_EGX', 'wlt1.egx');

  const known = new Set(['usd', 'oz', 'man', 'cash', 'tx', 'im', 'properties', 'zk', 'cert', 'egx', 'journal', 'goals', 'ack', 'hb', 'oxb', 'mh', 'car', 'cy', 'cut', 'due', 'q', 're', 'plan', 'alloc', 'pd', 'pdt', 'pds', 'schemaVersion', 'snaps', 'allocAuto']);
  for (const k of Object.keys(wlt)) {
    if (!known.has(k)) report.warn('UNKNOWN_WALLET_KEY', `wlt1.${k}`);
  }
  return report;
}

/** يتحقق من حالة بصيرة `basira_egx_state_v1`. */
export function validateBasiraState(state, report = makeReport()) {
  if (!isPlainObject(state)) {
    report.err('BASIRA_NOT_OBJECT', 'basira', typeof state);
    return report;
  }
  scanSafety(state, report, 'basira');
  if (state.capital !== undefined) {
    if (!isPlainObject(state.capital)) report.err('BAD_BASIRA_CAPITAL', 'basira.capital');
    else for (const k of ['cash', 'ops', 'realized', 'divs']) {
      if (state.capital[k] !== undefined && !isNumLike(state.capital[k])) report.err('BAD_BASIRA_CAPITAL_FIELD', `basira.capital.${k}`);
    }
  }
  if (state.holdings !== undefined) {
    if (!Array.isArray(state.holdings)) report.err('BAD_BASIRA_HOLDINGS', 'basira.holdings');
    else state.holdings.forEach((h, i) => {
      if (!isPlainObject(h)) return report.err('BAD_HOLDING', `basira.holdings[${i}]`);
      if (typeof h.sym !== 'string' || !h.sym.trim()) report.err('BAD_HOLDING_SYM', `basira.holdings[${i}].sym`);
      for (const k of ['qty', 'price']) {
        if (h[k] !== undefined && !isNumLike(h[k])) report.err('BAD_HOLDING_NUMBER', `basira.holdings[${i}].${k}`);
      }
    });
  }
  if (state.bars !== undefined && !isPlainObject(state.bars)) report.err('BAD_BASIRA_BARS', 'basira.bars');
  return report;
}

/**
 * يتحقق من بيانات النسخة الموحّدة: كل قيمة نص كما تخزّنها التطبيقات،
 * وأي قيمة تبدو JSON لازم تكون JSON صالحًا، و`wlt1` و`basira_egx_state_v1` صالحتان بنيويًا.
 */
export function validateUnifiedData(data) {
  const report = makeReport();
  if (!isPlainObject(data)) {
    report.err('DATA_NOT_OBJECT', 'data', typeof data);
    return report;
  }
  scanSafety(data, report, 'data');

  let totalBytes = 0;
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string') {
      totalBytes += value.length;
      if (totalBytes > STRUCT_LIMITS.maxBytes) {
        report.err('DATA_TOO_LARGE', `data.${key}`);
        break;
      }
      const trimmed = value.trim();
      if (/^[[{]/.test(trimmed)) {
        const parsed = parseJsonField(value);
        if (!parsed.ok) report.err('INVALID_JSON_FIELD', `data.${key}`, parsed.code);
      }
    }
  }

  if (!('wlt1' in data)) report.err('MISSING_WLT1', 'data.wlt1', 'لا توجد بيانات محفظة');
  else {
    const parsed = parseJsonField(data.wlt1);
    if (!parsed.ok) report.err('BAD_WLT1', 'data.wlt1', parsed.code);
    else validateWallet(parsed.value, report);
  }

  if ('basira_egx_state_v1' in data) {
    const parsed = parseJsonField(data.basira_egx_state_v1);
    if (!parsed.ok) report.err('BAD_BASIRA', 'data.basira_egx_state_v1', parsed.code);
    else validateBasiraState(parsed.value, report);
  }
  return report;
}

/** ملخّص مقروء للعرض قبل الحفظ. */
export function summarizeData(data) {
  const out = { keys: 0, transactions: 0, cashAccounts: 0, properties: 0, incomeMonths: 0, debts: 0, holdings: 0 };
  if (!isPlainObject(data)) return out;
  out.keys = Object.keys(data).length;
  const wlt = parseJsonField(data.wlt1 || '');
  if (wlt.ok && isPlainObject(wlt.value)) {
    out.transactions = Array.isArray(wlt.value.tx) ? wlt.value.tx.length : 0;
    out.cashAccounts = Array.isArray(wlt.value.cash) ? wlt.value.cash.length : 0;
    out.properties = Array.isArray(wlt.value.properties) ? wlt.value.properties.length : 0;
    out.incomeMonths = Array.isArray(wlt.value.im) ? wlt.value.im.length : 0;
    out.debts = Array.isArray(wlt.value.zk?.debts) ? wlt.value.zk.debts.length : 0;
  }
  const basira = parseJsonField(data.basira_egx_state_v1 || '');
  if (basira.ok && isPlainObject(basira.value)) {
    out.holdings = Array.isArray(basira.value.holdings) ? basira.value.holdings.length : 0;
  }
  return out;
}
