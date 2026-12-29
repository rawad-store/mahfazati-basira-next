import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanProxyBase,
  computeGram24Egp,
  fetchEgyptInflation,
  fetchFxAndGold,
  fetchStockQuote,
  isValidGoldOz,
  isValidUsdEgp,
  toYahooSymbol,
} from './index.mjs';

function mockJson(payload, ok = true) {
  return { ok, async json() { return payload; } };
}

test('validates proxy URLs, FX/gold bounds, gram24 formula, and Yahoo symbols', () => {
  assert.equal(cleanProxyBase('https://proxy.example.workers.dev/'), 'https://proxy.example.workers.dev');
  assert.equal(cleanProxyBase('http://insecure.example.com'), '');
  assert.equal(isValidUsdEgp(50.25), true);
  assert.equal(isValidUsdEgp(250), false);
  assert.equal(isValidUsdEgp(10, 50), false);
  assert.equal(isValidGoldOz(2650), true);
  assert.equal(isValidGoldOz(100), false);
  assert.equal(computeGram24Egp(3110.34768, 50), 5000);
  assert.equal(toYahooSymbol('AMOC'), 'AMOC.CA');
  assert.equal(toYahooSymbol('^CASE30'), '^CASE30');
  assert.equal(toYahooSymbol('EGX30'), '^CASE30');
  assert.throws(() => toYahooSymbol('bad/sym!'));
});

test('fetchFxAndGold reads primary TradingView response', async () => {
  const res = await fetchFxAndGold({
    fetchImpl: async () => mockJson({
      data: [
        { s: 'FX_IDC:USDEGP', d: [50.4] },
        { s: 'TVC:GOLD', d: [2620.5] },
      ],
    }),
  });
  assert.equal(res.usdEgp, 50.4);
  assert.equal(res.goldOz, 2620.5);
  assert.equal(res.source, 'TradingView');
  assert.ok(res.gram24Egp > 4200 && res.gram24Egp < 4300);
});

test('fetchFxAndGold falls back to ExchangeRate-API and Gold-API', async () => {
  const res = await fetchFxAndGold({
    fetchImpl: async (url) => {
      if (url.includes('open.er-api.com')) return mockJson({ rates: { EGP: 51.1 } });
      if (url.includes('api.gold-api.com')) return mockJson({ price: 2700.25 });
      return mockJson(null, false);
    },
  });
  assert.equal(res.usdEgp, 51.1);
  assert.equal(res.goldOz, 2700.25);
  assert.equal(res.source, 'ExchangeRate-API');
});

test('fetchEgyptInflation prefers IMF and falls back to World Bank CPI', async () => {
  const imfRes = await fetchEgyptInflation({
    year: '2026',
    fetchImpl: async (url) => {
      if (url.includes('imf.org')) return mockJson({ values: { PCPIPCH: { EGY: { 2025: 20.1, 2026: 14.3 } } } });
      return mockJson(null, false);
    },
  });
  assert.equal(imfRes.rate, 14.3);
  assert.equal(imfRes.source, 'IMF DataMapper');

  const wbRes = await fetchEgyptInflation({
    fetchImpl: async (url) => {
      if (url.includes('api.worldbank.org')) return mockJson([{ page: 1 }, [{ date: '2025', value: 18.7 }]]);
      return mockJson(null, false);
    },
  });
  assert.equal(wbRes.rate, 18.7);
  assert.equal(wbRes.source, 'World Bank CPI');
});

test('fetchStockQuote parses Yahoo chart metadata via proxy', async () => {
  let seenAuth = null;
  const quote = await fetchStockQuote('AMOC', {
    proxyBase: 'https://proxy.example.workers.dev',
    proxyToken: 'tok123',
    fetchImpl: async (_url, opts) => { seenAuth = opts?.headers?.Authorization || null; return mockJson({
      chart: {
        result: [{
          meta: {
            regularMarketPrice: 8.75,
            chartPreviousClose: 8.5,
            currency: 'EGP',
            regularMarketTime: 1735459200,
          },
        }],
      },
    }); },
  });
  assert.equal(quote.symbol, 'AMOC');
  assert.equal(quote.yahooSymbol, 'AMOC.CA');
  assert.equal(quote.price, 8.75);
  assert.equal(quote.prevClose, 8.5);
  assert.equal(quote.source, 'Yahoo (الوسيط)');
  assert.equal(seenAuth, 'Bearer tok123');
});
