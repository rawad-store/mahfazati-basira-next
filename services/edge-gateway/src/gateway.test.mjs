import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { sanitizeInsightResponse, checkRateLimit, normalizeYahooQuote } from './worker.mjs';

const env = { ALLOWED_ORIGINS: 'https://rawad-store.github.io' };
const aiEnv = { ...env, GEMINI_API_KEY: 'dummy-test-key', APP_TOKEN: 't'.repeat(32) };
const auth = { Authorization: `Bearer ${'t'.repeat(32)}` };

test('rejects disallowed Origin with 403 and allows configured Origin', async () => {
  const blocked = await worker.fetch(
    new Request('https://gw.example/api/health', { headers: { Origin: 'https://evil.example' } }),
    env
  );
  assert.equal(blocked.status, 403);

  const ok = await worker.fetch(
    new Request('https://gw.example/api/health', { headers: { Origin: 'https://rawad-store.github.io' } }),
    env
  );
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('Access-Control-Allow-Origin'), 'https://rawad-store.github.io');
  const body = await ok.json();
  assert.equal(body.version, '2.9.1');
});

test('validates symbol and normalizes live quote response on /api/quotes', async () => {
  const bad = await worker.fetch(new Request('https://gw.example/api/quotes?symbol=../../etc'), env);
  assert.equal(bad.status, 400);

  const mockFetch = async () => new Response(JSON.stringify({
    chart: {
      result: [{
        meta: {
          regularMarketPrice: 11.3,
          chartPreviousClose: 11.27,
          currency: 'EGP',
          exchangeName: 'EGX',
          regularMarketTime: 1798451000
        }
      }]
    }
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const good = await worker.fetch(
    new Request('https://gw.example/api/quotes?symbol=AMOC.CA'),
    env,
    undefined,
    mockFetch
  );
  assert.equal(good.status, 200);
  const body = await good.json();
  assert.equal(body.symbol, 'AMOC.CA');
  assert.equal(body.price, 11.3);
  assert.equal(body.prev, 11.27);
  assert.equal(body.currency, 'EGP');
  assert.equal(body.chgPct, 0.266);

  const failingFetch = async () => new Response('boom', { status: 503 });
  const failRes = await worker.fetch(
    new Request('https://gw.example/api/quotes?symbol=SWDY.CA'),
    env,
    undefined,
    failingFetch
  );
  assert.equal(failRes.status, 502);
});

test('normalizeYahooQuote rejects invalid or missing price', () => {
  assert.throws(() => normalizeYahooQuote('AMOC.CA', {}), /QUOTE_EMPTY_RESULT/);
  assert.throws(
    () => normalizeYahooQuote('AMOC.CA', { chart: { result: [{ meta: { regularMarketPrice: 0 } }] } }),
    /QUOTE_INVALID_PRICE/
  );
});

test('sanitizeInsightResponse rejects HTML and normalizes severity', () => {
  assert.throws(
    () => sanitizeInsightResponse({
      summary: '<img src=x onerror=alert(1)>',
      actions: [{ title: 't', reason: 'r', severity: 'info' }],
      confidence: 0.7
    }),
    /HTML_FORBIDDEN/
  );
  const clean = sanitizeInsightResponse({
    summary: 'السيولة في نطاق متوازن.',
    actions: [{ title: 'مراقبة التركّز', reason: 'أعلى سهم يتجاوز الحد.', severity: 'unknown' }],
    confidence: 0.8123
  });
  assert.equal(clean.actions[0].severity, 'info');
  assert.equal(clean.confidence, 0.81);
});

test('rate limiter blocks requests past threshold', () => {
  const key = 'test-ip-rl';
  assert.equal(checkRateLimit(key, 2, 10_000, 1000), true);
  assert.equal(checkRateLimit(key, 2, 10_000, 2000), true);
  assert.equal(checkRateLimit(key, 2, 10_000, 3000), false);
});

test('rejects oversized AI payload (>64KB UTF-8 bytes) including multi-byte Arabic text', async () => {
  const big = 'x'.repeat(70_000);
  const res = await worker.fetch(
    new Request('https://gw.example/api/ai/insight', {
      method: 'POST',
      headers: auth,
      body: big
    }),
    aiEnv
  );
  assert.equal(res.status, 413);

  const arabicBig = 'م'.repeat(40_000);
  const resAr = await worker.fetch(
    new Request('https://gw.example/api/ai/insight', {
      method: 'POST',
      headers: auth,
      body: arabicBig
    }),
    aiEnv
  );
  assert.equal(resAr.status, 413);
});

test('AI route refuses callers without the token, and fails closed if unset', async () => {
  const call = (e, headers) => worker.fetch(new Request('https://gw.example/api/ai/insight', { method: 'POST', body: '{}', headers }), e);
  assert.equal((await call(aiEnv)).status, 401);
  assert.equal((await call(aiEnv, { Authorization: 'Bearer wrong' })).status, 401);
  assert.equal((await call({ ...aiEnv, APP_TOKEN: '' }, auth)).status, 503);
});

test('CORS preflight allows Authorization header for allowed Origin', async () => {
  const res = await worker.fetch(
    new Request('https://gw.example/api/ai/insight', { method: 'OPTIONS', headers: { Origin: 'https://rawad-store.github.io' } }),
    env
  );
  assert.equal(res.status, 204);
  assert.match(res.headers.get('Access-Control-Allow-Headers') || '', /Authorization/);
});

test('/api/quotes enforces APP_TOKEN when REQUIRE_TOKEN_FOR_QUOTES is true', async () => {
  const token = 'a'.repeat(40);
  const env = { ALLOWED_ORIGINS: 'https://rawad-store.github.io', APP_TOKEN: token, REQUIRE_TOKEN_FOR_QUOTES: 'true' };
  const fakeFetch = async () => new Response(JSON.stringify({
    chart: { result: [{ meta: { regularMarketPrice: 12.5, previousClose: 12, currency: 'EGP' } }] }
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const unauth = await worker.fetch(
    new Request('https://gw.example.workers.dev/api/quotes?symbol=AMOC.CA', { headers: { Origin: 'https://rawad-store.github.io' } }),
    env, undefined, fakeFetch
  );
  assert.equal(unauth.status, 401);

  const auth = await worker.fetch(
    new Request('https://gw.example.workers.dev/api/quotes?symbol=AMOC.CA', {
      headers: { Origin: 'https://rawad-store.github.io', Authorization: `Bearer ${token}` }
    }),
    env, undefined, fakeFetch
  );
  assert.equal(auth.status, 200);
});
