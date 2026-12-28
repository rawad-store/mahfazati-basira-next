import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { sanitizeInsightResponse, checkRateLimit } from './worker.mjs';

const env = { ALLOWED_ORIGINS: 'https://rawad-store.github.io' };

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
});

test('validates stock symbol strictly on /api/quotes', async () => {
  const bad = await worker.fetch(new Request('https://gw.example/api/quotes?symbol=../../etc'), env);
  assert.equal(bad.status, 400);

  const good = await worker.fetch(new Request('https://gw.example/api/quotes?symbol=COMI.CA'), env);
  assert.equal(good.status, 200);
  const body = await good.json();
  assert.equal(body.symbol, 'COMI.CA');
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
      body: big
    }),
    { ...env, GEMINI_API_KEY: 'dummy-test-key' }
  );
  assert.equal(res.status, 413);

  // 40,000 Arabic chars < 64KB in UTF-16 length, but ~80,000 bytes in UTF-8
  const arabicBig = 'م'.repeat(40_000);
  const resAr = await worker.fetch(
    new Request('https://gw.example/api/ai/insight', {
      method: 'POST',
      body: arabicBig
    }),
    { ...env, GEMINI_API_KEY: 'dummy-test-key' }
  );
  assert.equal(resAr.status, 413);
});
