const HTML_TAG_RE = /<\s*\/?\s*[a-z][^>]*>/i;
const ALLOWED_SEVERITIES = new Set(['info', 'watch', 'action']);
const SYMBOL_RE = /^[A-Z0-9._\-]{1,16}$/;
const UTF8_ENCODER = new TextEncoder();

const rateBuckets = new Map();

export function parseAllowedOrigins(env) {
  return String(env?.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export function buildCorsHeaders(origin, allowedOrigins) {
  if (origin && allowedOrigins.includes(origin)) {
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
  }
  return { 'Vary': 'Origin' };
}

const MAX_RATE_KEYS = 5_000;
const MAX_AI_BODY_BYTES = 64 * 1024;

export function checkRateLimit(clientKey, limit = 30, windowMs = 60_000, now = Date.now()) {
  if (rateBuckets.size > MAX_RATE_KEYS) {
    for (const [k, list] of rateBuckets.entries()) {
      const alive = list.filter((ts) => now - ts < windowMs);
      if (alive.length === 0) rateBuckets.delete(k);
      else rateBuckets.set(k, alive);
    }
  }
  const entry = rateBuckets.get(clientKey) || [];
  const fresh = entry.filter((ts) => now - ts < windowMs);
  if (fresh.length >= limit) {
    rateBuckets.set(clientKey, fresh);
    return false;
  }
  fresh.push(now);
  rateBuckets.set(clientKey, fresh);
  return true;
}

export function sanitizeInsightResponse(obj) {
  if (!obj || typeof obj !== 'object') throw new Error('AI_INVALID_OBJECT');
  const summary = assertPlainText(obj.summary, 'summary', 600);
  if (!Array.isArray(obj.actions) || obj.actions.length === 0 || obj.actions.length > 8) {
    throw new Error('AI_INVALID_ACTIONS');
  }
  const actions = obj.actions.map((a, i) => ({
    title: assertPlainText(a?.title, `actions[${i}].title`, 120),
    reason: assertPlainText(a?.reason, `actions[${i}].reason`, 300),
    severity: ALLOWED_SEVERITIES.has(a?.severity) ? a.severity : 'info'
  }));
  const confidence = Number(obj.confidence);
  if (!Number.isFinite(confidence) || confidence < 0 || confidence > 1) {
    throw new Error('AI_INVALID_CONFIDENCE');
  }
  return { summary, actions, confidence: Math.round(confidence * 100) / 100 };
}

function assertPlainText(val, field, maxLen) {
  if (typeof val !== 'string' || !val.trim()) throw new Error(`EMPTY:${field}`);
  if (HTML_TAG_RE.test(val)) throw new Error(`HTML_FORBIDDEN:${field}`);
  return val.trim().slice(0, maxLen);
}

function jsonResponse(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-store',
      ...headers
    }
  });
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = parseAllowedOrigins(env);
    const cors = buildCorsHeaders(origin, allowedOrigins);

    if (request.method === 'OPTIONS') {
      if (!origin || !allowedOrigins.includes(origin)) {
        return jsonResponse({ error: 'ORIGIN_FORBIDDEN' }, 403, cors);
      }
      return new Response(null, { status: 204, headers: cors });
    }

    if (origin && !allowedOrigins.includes(origin)) {
      return jsonResponse({ error: 'ORIGIN_FORBIDDEN' }, 403, cors);
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || 'local';
    if (!checkRateLimit(`${clientIp}:${url.pathname}`)) {
      return jsonResponse({ error: 'RATE_LIMITED' }, 429, cors);
    }

    if (url.pathname === '/api/health' && request.method === 'GET') {
      return jsonResponse({ ok: true, service: 'mahfazati-basira-edge-gateway' }, 200, cors);
    }

    if (url.pathname === '/api/quotes' && request.method === 'GET') {
      const symbol = (url.searchParams.get('symbol') || '').toUpperCase().trim();
      if (!SYMBOL_RE.test(symbol)) {
        return jsonResponse({ error: 'INVALID_SYMBOL' }, 400, cors);
      }
      return jsonResponse(
        { symbol, status: 'proxy_ready', note: 'Wire upstream quote provider here with Edge Cache.' },
        200,
        { ...cors, 'Cache-Control': 'public, max-age=60' }
      );
    }

    if (url.pathname === '/api/ai/insight' && request.method === 'POST') {
      if (!env.GEMINI_API_KEY) {
        return jsonResponse({ error: 'GEMINI_KEY_NOT_CONFIGURED' }, 503, cors);
      }
      let rawBody;
      try {
        rawBody = await request.text();
      } catch {
        return jsonResponse({ error: 'INVALID_BODY' }, 400, cors);
      }
      if (UTF8_ENCODER.encode(rawBody).byteLength > MAX_AI_BODY_BYTES) {
        return jsonResponse({ error: 'PAYLOAD_TOO_LARGE' }, 413, cors);
      }
      let snapshot;
      try {
        snapshot = JSON.parse(rawBody);
      } catch {
        return jsonResponse({ error: 'INVALID_JSON' }, 400, cors);
      }

      const model = encodeURIComponent(env.GEMINI_MODEL || 'gemini-2.5-flash');
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const prompt = [
        'أنت محلل مالي حذر وموضوعي. لا تحسب أرقامًا جديدة؛ حلل النسب المرسلة فقط.',
        'أرجع JSON مطابقًا للمخطط: { "summary": string, "actions": [{ "title": string, "reason": string, "severity": "info"|"watch"|"action" }], "confidence": 0..1 } دون أي وسوم HTML.',
        JSON.stringify(snapshot)
      ].join('\n');

      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
        })
      });

      if (!upstream.ok) {
        return jsonResponse({ error: 'UPSTREAM_AI_ERROR', status: upstream.status }, 502, cors);
      }
      const data = await upstream.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      try {
        const clean = sanitizeInsightResponse(JSON.parse(rawText));
        return jsonResponse(clean, 200, cors);
      } catch (err) {
        return jsonResponse({ error: 'AI_SCHEMA_REJECTED', detail: String(err.message) }, 422, cors);
      }
    }

    return jsonResponse({ error: 'NOT_FOUND' }, 404, cors);
  }
};
