/**
 * Privacy-first AI Copilot contract:
 * 1) Redacts absolute balances/names into ratios when privacy mode is enabled.
 * 2) Enforces strict structured JSON output validation (zero raw HTML allowed).
 * 3) Supports migrating legacy v555 AI reports via normalizeLegacyAiInsight().
 */
const ALLOWED_SEVERITIES = new Set(['info', 'watch', 'action']);
const HTML_TAG_RE = /<\s*\/?\s*[a-z][^>]*>/i;

const CONFIDENCE_LABEL_MAP = new Map([
  ['عالية', 0.85],
  ['متوسطة', 0.65],
  ['منخفضة', 0.4]
]);

export function buildPrivacySafeSnapshot(metrics, { privacyMode = true } = {}) {
  const total = Number(metrics?.totalEquity);
  const cash = Number(metrics?.cash);
  const equity = Number(metrics?.stocks);
  const zakatDue = Number(metrics?.zakatRemaining);

  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  const base = {
    allocationPct: {
      cash: safeTotal > 0 ? round2((Math.max(0, cash || 0) / safeTotal) * 100) : 0,
      stocks: safeTotal > 0 ? round2((Math.max(0, equity || 0) / safeTotal) * 100) : 0
    },
    zakatCoveragePct: safeTotal > 0 ? round2((Math.max(0, zakatDue || 0) / safeTotal) * 100) : 0,
    healthScore: Math.max(0, Math.min(100, Math.round(Number(metrics?.healthScore) || 0))),
    currency: String(metrics?.currency || 'EGP').slice(0, 6),
    privacyMode: Boolean(privacyMode)
  };

  if (!privacyMode) {
    base.absolute = {
      totalEquity: round2(safeTotal),
      cash: round2(Number.isFinite(cash) ? cash : 0),
      stocks: round2(Number.isFinite(equity) ? equity : 0),
      zakatRemaining: round2(Number.isFinite(zakatDue) ? zakatDue : 0)
    };
  }
  return base;
}

export function normalizeLegacyAiInsight(legacyObj) {
  if (!legacyObj || typeof legacyObj !== 'object') {
    throw new Error('AI_LEGACY_NOT_OBJECT');
  }
  if (typeof legacyObj.summary === 'string' && Array.isArray(legacyObj.actions)) {
    return validateAiInsightOutput(legacyObj);
  }
  const summary = requirePlainText(legacyObj.executiveVerdict, 'executiveVerdict', 600);
  const rawDecisions = Array.isArray(legacyObj.immediateDecisions) ? legacyObj.immediateDecisions : [];
  const actions = rawDecisions.slice(0, 8).map((d, idx) => {
    const prio = String(d?.priority || '');
    const severity = prio.includes('عاجل') ? 'action' : (prio.includes('اليوم') || prio.includes('مراقبة')) ? 'watch' : 'info';
    const title = requirePlainText(d?.decision || d?.domain, `immediateDecisions[${idx}].decision`, 120);
    const reasonParts = [d?.exactNumbers, d?.impact].filter((p) => typeof p === 'string' && p.trim());
    const reason = requirePlainText(reasonParts.join(' — ') || title, `immediateDecisions[${idx}].impact`, 300);
    return { title, reason, severity };
  });

  if (actions.length === 0) {
    throw new Error('AI_ACTIONS_INVALID');
  }

  const label = typeof legacyObj.confidenceLevel === 'string' ? legacyObj.confidenceLevel.trim() : '';
  const confidence = CONFIDENCE_LABEL_MAP.has(label) ? CONFIDENCE_LABEL_MAP.get(label) : 0.65;

  return validateAiInsightOutput({ summary, actions, confidence });
}

export function validateAiInsightOutput(obj) {
  if (!obj || typeof obj !== 'object') {
    throw new Error('AI_OUTPUT_NOT_OBJECT');
  }
  const summary = requirePlainText(obj.summary, 'summary', 600);
  if (!Array.isArray(obj.actions) || obj.actions.length === 0 || obj.actions.length > 8) {
    throw new Error('AI_ACTIONS_INVALID');
  }
  const actions = obj.actions.map((a, idx) => {
    if (!a || typeof a !== 'object') throw new Error(`AI_ACTION_${idx}_INVALID`);
    const title = requirePlainText(a.title, `actions[${idx}].title`, 120);
    const reason = requirePlainText(a.reason, `actions[${idx}].reason`, 300);
    const severity = ALLOWED_SEVERITIES.has(a.severity) ? a.severity : 'info';
    return { title, reason, severity };
  });

  const confidence = Number(obj.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error('AI_CONFIDENCE_INVALID');
  }

  return { summary, actions, confidence: round2(confidence) };
}

function requirePlainText(value, field, maxLen) {
  if (typeof value !== 'string' || !value.trim()) {
    throw new Error(`AI_FIELD_EMPTY:${field}`);
  }
  if (HTML_TAG_RE.test(value)) {
    throw new Error(`AI_HTML_FORBIDDEN:${field}`);
  }
  return value.trim().slice(0, maxLen);
}

function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
