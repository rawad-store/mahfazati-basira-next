const HTML_TAG_RE = /<\s*\/?\s*[a-z][^>]*>/i;
const ALLOWED_SEVERITIES = new Set(['info', 'watch', 'action']);
const SYMBOL_RE = /^[A-Z0-9._\-]{1,16}$/;
const UTF8_ENCODER = new TextEncoder();
const webCrypto = globalThis.crypto?.subtle ? globalThis.crypto : (await import('node:crypto')).webcrypto;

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
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      'Vary': 'Origin'
    };
  }
  return { 'Vary': 'Origin' };
}

const MAX_RATE_KEYS = 5_000;
const MAX_AI_BODY_BYTES = 64 * 1024;
const QUOTE_TIMEOUT_MS = 5_000;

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

export function normalizeYahooQuote(symbol, payload) {
  const meta = payload?.chart?.result?.[0]?.meta;
  if (!meta || typeof meta !== 'object') {
    throw new Error('QUOTE_EMPTY_RESULT');
  }
  const price = Number(meta.regularMarketPrice);
  const prev = Number(meta.chartPreviousClose ?? meta.previousClose);
  if (!Number.isFinite(price) || price <= 0) {
    throw new Error('QUOTE_INVALID_PRICE');
  }
  const safePrev = Number.isFinite(prev) && prev > 0 ? prev : price;
  const chgPct = safePrev > 0 ? ((price - safePrev) / safePrev) * 100 : 0;
  return {
    symbol,
    price: Math.round(price * 10000) / 10000,
    prev: Math.round(safePrev * 10000) / 10000,
    chgPct: Math.round(chgPct * 1000) / 1000,
    currency: String(meta.currency || 'EGP').slice(0, 8),
    exchange: String(meta.exchangeName || '').slice(0, 24),
    marketTime: Number.isFinite(Number(meta.regularMarketTime)) ? Number(meta.regularMarketTime) * 1000 : Date.now(),
    source: 'Yahoo Finance'
  };
}

export async function fetchLiveQuote(symbol, env = {}, fetchImpl = globalThis.fetch) {
  const baseUrl = String(env?.QUOTE_UPSTREAM_BASE || 'https://query1.finance.yahoo.com/v8/finance/chart')
    .replace(/\/+$/, '');
  const target = `${baseUrl}/${encodeURIComponent(symbol)}?range=1d&interval=1d`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), QUOTE_TIMEOUT_MS);
  try {
    const res = await fetchImpl(target, {
      method: 'GET',
      headers: { Accept: 'application/json', 'User-Agent': 'Mozilla/5.0 MahfazatiBasiraGateway/1.4' },
      signal: controller.signal,
      cf: { cacheTtl: 60, cacheEverything: true }
    });
    if (!res.ok) {
      throw new Error(`UPSTREAM_HTTP_${res.status}`);
    }
    const json = await res.json();
    return normalizeYahooQuote(symbol, json);
  } finally {
    clearTimeout(timer);
  }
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

async function sameSecret(a, b) {
  const [x, y] = await Promise.all([a, b].map(async (v) =>
    new Uint8Array(await webCrypto.subtle.digest('SHA-256', UTF8_ENCODER.encode(v)))));
  return x.reduce((diff, byte, i) => diff | (byte ^ y[i]), 0) === 0;
}

export function filterSnapshot(input) {
  const num = (v) => (Number.isFinite(v) ? v : 0);
  return {
    allocationPct: { cash: num(input?.allocationPct?.cash), stocks: num(input?.allocationPct?.stocks) },
    zakatCoveragePct: num(input?.zakatCoveragePct),
    healthScore: num(input?.healthScore)
  };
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
  async fetch(request, env = {}, ctx = undefined, fetchImpl = globalThis.fetch) {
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
      return jsonResponse({ ok: true, version: '2.9.1', service: 'mahfazati-basira-edge-gateway' }, 200, cors);
    }

    if (url.pathname === '/api/quotes' && request.method === 'GET') {
      if (String(env?.REQUIRE_TOKEN_FOR_QUOTES || '').toLowerCase() === 'true') {
        if (!env.APP_TOKEN || env.APP_TOKEN.length < 32) {
          return jsonResponse({ error: 'APP_TOKEN_NOT_CONFIGURED' }, 503, cors);
        }
        if (!(await sameSecret(request.headers.get('Authorization') || '', `Bearer ${env.APP_TOKEN}`))) {
          return jsonResponse({ error: 'UNAUTHORIZED' }, 401, cors);
        }
      }
      const symbol = (url.searchParams.get('symbol') || '').toUpperCase().trim();
      if (!SYMBOL_RE.test(symbol)) {
        return jsonResponse({ error: 'INVALID_SYMBOL' }, 400, cors);
      }
      try {
        const quote = await fetchLiveQuote(symbol, env, fetchImpl);
        return jsonResponse(quote, 200, { ...cors, 'Cache-Control': 'public, max-age=60' });
      } catch (err) {
        return jsonResponse({ error: 'QUOTE_FETCH_FAILED', symbol, detail: String(err?.message || err) }, 502, cors);
      }
    }

    if (url.pathname === '/api/ai/insight' && request.method === 'POST') {
      if (!env.GEMINI_API_KEY) {
        return jsonResponse({ error: 'GEMINI_KEY_NOT_CONFIGURED' }, 503, cors);
      }
      // رأس Origin يمكن تزويره خارج المتصفح، فلا بد من رمز دخول. بدونه نرفض.
      if (!env.APP_TOKEN || env.APP_TOKEN.length < 32) {
        return jsonResponse({ error: 'APP_TOKEN_NOT_CONFIGURED' }, 503, cors);
      }
      if (!(await sameSecret(request.headers.get('Authorization') || '', `Bearer ${env.APP_TOKEN}`))) {
        return jsonResponse({ error: 'UNAUTHORIZED' }, 401, cors);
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

      // لا يصل إلى النموذج إلا نسب رقمية محددة، مهما أرسل العميل.
      snapshot = filterSnapshot(snapshot);

      const model = encodeURIComponent(env.GEMINI_MODEL || 'gemini-3.5-flash-lite');
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const prompt = [
        'أنت محلل مالي حذر وموضوعي. لا تحسب أرقامًا جديدة؛ حلل النسب المرسلة فقط.',
        'أرجع JSON مطابقًا للمخطط: { "summary": string, "actions": [{ "title": string, "reason": string, "severity": "info"|"watch"|"action" }], "confidence": 0..1 } دون أي وسوم HTML.',
        JSON.stringify(snapshot)
      ].join('\n');

      const upstream = await fetchImpl(endpoint, {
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
