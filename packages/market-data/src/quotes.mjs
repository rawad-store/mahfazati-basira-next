export const DEFAULT_PROXY_BASE = '';
export const TROY_OUNCE_GRAMS = 31.1034768;

const GOLD_TICKERS = ['TVC:GOLD', 'OANDA:XAUUSD', 'FX_IDC:XAUUSD'];

export function cleanProxyBase(url) {
  const s = String(url || '').trim().replace(/\/+$/, '');
  return /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(s) ? s : '';
}

export function isValidUsdEgp(value, ref = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 10 || n > 200) return false;
  if (Number.isFinite(ref) && ref > 0) return n >= 0.4 * ref && n <= 2.5 * ref;
  return true;
}

export function isValidGoldOz(value, ref = 0) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 500 || n > 15000) return false;
  if (Number.isFinite(ref) && ref > 0) return n >= 0.4 * ref && n <= 2.5 * ref;
  return true;
}

export function computeGram24Egp(ozUsd, usdEgp) {
  const oz = Number(ozUsd);
  const fx = Number(usdEgp);
  if (!Number.isFinite(oz) || oz <= 0 || !Number.isFinite(fx) || fx <= 0) return null;
  return Number(((oz / TROY_OUNCE_GRAMS) * fx).toFixed(2));
}

export function toYahooSymbol(symbol) {
  const s = String(symbol || '').trim().toUpperCase();
  if (!s) throw new Error('EMPTY_SYMBOL');
  if (s === '^CASE30' || s === 'EGX30') return '^CASE30';
  if (s.endsWith('.CA') || s.includes('=') || s.startsWith('^')) return s;
  if (!/^[A-Z0-9]{2,10}$/.test(s)) throw new Error('INVALID_SYMBOL');
  return `${s}.CA`;
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 8000, fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('FETCH_UNAVAILABLE');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, { ...options, signal: controller.signal, cache: 'no-store' });
    if (!res || !res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchFxAndGold(opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const proxyBase = cleanProxyBase(opts.proxyBase) || DEFAULT_PROXY_BASE;
  const proxyHeaders = opts.proxyToken ? { Authorization: `Bearer ${String(opts.proxyToken).trim()}` } : {};
  const refUsd = Number(opts.refUsd || 0);
  const refOz = Number(opts.refOz || 0);

  let usdEgp = null;
  let goldOz = null;
  let source = '';

  // 1) Primary: TradingView Scanner
  const tvBody = JSON.stringify({
    symbols: { tickers: ['FX_IDC:USDEGP', ...GOLD_TICKERS] },
    columns: ['close'],
  });
  const tvData = await fetchJsonWithTimeout(
    'https://scanner.tradingview.com/global/scan',
    { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: tvBody },
    opts.timeoutMs || 9000,
    fetchImpl,
  );
  if (tvData && Array.isArray(tvData.data)) {
    const map = {};
    for (const row of tvData.data) {
      const val = row && Array.isArray(row.d) ? Number(row.d[0]) : NaN;
      if (row && row.s && Number.isFinite(val)) map[row.s] = val;
    }
    if (isValidUsdEgp(map['FX_IDC:USDEGP'], refUsd)) usdEgp = Number(map['FX_IDC:USDEGP'].toFixed(2));
    for (const tk of GOLD_TICKERS) {
      if (isValidGoldOz(map[tk], refOz)) {
        goldOz = Number(map[tk].toFixed(2));
        break;
      }
    }
    if (usdEgp !== null || goldOz !== null) source = 'TradingView';
  }

  // 2) Secondary: TradingView via proxy
  if ((usdEgp === null || goldOz === null) && proxyBase) {
    if (usdEgp === null) {
      const d = await fetchJsonWithTimeout(`${proxyBase}/tv?s=${encodeURIComponent('FX_IDC:USDEGP')}`, { headers: proxyHeaders }, 8000, fetchImpl);
      const val = Number(d?.data?.[0]?.d?.[0]);
      if (isValidUsdEgp(val, refUsd)) {
        usdEgp = Number(val.toFixed(2));
        if (!source) source = 'TradingView (الوسيط)';
      }
    }
    if (goldOz === null) {
      for (const tk of GOLD_TICKERS) {
        const d = await fetchJsonWithTimeout(`${proxyBase}/tv?s=${encodeURIComponent(tk)}`, { headers: proxyHeaders }, 8000, fetchImpl);
        const val = Number(d?.data?.[0]?.d?.[0]);
        if (isValidGoldOz(val, refOz)) {
          goldOz = Number(val.toFixed(2));
          if (!source) source = 'TradingView (الوسيط)';
          break;
        }
      }
    }
  }

  // 3) Tertiary: Direct open FX & Gold APIs
  if (usdEgp === null || goldOz === null) {
    const [curRes, erRes, goldRes] = await Promise.allSettled([
      fetchJsonWithTimeout('https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json', {}, 6000, fetchImpl),
      usdEgp === null ? fetchJsonWithTimeout('https://open.er-api.com/v6/latest/USD', {}, 6000, fetchImpl) : Promise.resolve(null),
      goldOz === null ? fetchJsonWithTimeout('https://api.gold-api.com/price/XAU', {}, 6000, fetchImpl) : Promise.resolve(null),
    ]);
    const cur = curRes.status === 'fulfilled' ? curRes.value : null;
    if (cur?.usd) {
      if (usdEgp === null && isValidUsdEgp(cur.usd.egp, refUsd)) {
        usdEgp = Number(Number(cur.usd.egp).toFixed(2));
        if (!source) source = 'Currency-API';
      }
      const xau = Number(cur.usd.xau);
      if (goldOz === null && xau > 0 && isValidGoldOz(1 / xau, refOz)) {
        goldOz = Number((1 / xau).toFixed(2));
        if (!source) source = 'Currency-API';
      }
    }
    const er = erRes.status === 'fulfilled' ? erRes.value : null;
    if (usdEgp === null && er?.rates && isValidUsdEgp(er.rates.EGP, refUsd)) {
      usdEgp = Number(Number(er.rates.EGP).toFixed(2));
      if (!source) source = 'ExchangeRate-API';
    }
    const gold = goldRes.status === 'fulfilled' ? goldRes.value : null;
    if (goldOz === null && isValidGoldOz(gold?.price, refOz)) {
      goldOz = Number(Number(gold.price).toFixed(2));
      if (!source) source = 'Gold-API';
    }
  }

  return {
    usdEgp,
    goldOz,
    gram24Egp: computeGram24Egp(goldOz, usdEgp),
    source: source || null,
    fetchedAt: Date.now(),
  };
}

export async function fetchEgyptInflation(opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const proxyBase = cleanProxyBase(opts.proxyBase) || DEFAULT_PROXY_BASE;
  const currentYear = String(opts.year || new Date().getFullYear());

  // 1) Primary: IMF DataMapper (direct, then via proxy)
  const imfUrl = 'https://www.imf.org/external/datamapper/api/v1/PCPIPCH/EGY';
  let imf = await fetchJsonWithTimeout(imfUrl, {}, 7000, fetchImpl);
  if (!imf && proxyBase) {
    imf = await fetchJsonWithTimeout(`${proxyBase}/?url=${encodeURIComponent(imfUrl)}`, { headers: opts.proxyToken ? { Authorization: `Bearer ${String(opts.proxyToken).trim()}` } : {} }, 8000, fetchImpl);
  }
  const map = imf?.values?.PCPIPCH?.EGY;
  if (map && typeof map === 'object') {
    const years = Object.keys(map)
      .filter((y) => /^\d{4}$/.test(y) && Number.isFinite(Number(map[y])) && Number(map[y]) >= 0.5 && Number(map[y]) <= 80)
      .sort();
    const chosen = map[currentYear] != null && Number(map[currentYear]) >= 0.5
      ? currentYear
      : years.filter((y) => y <= currentYear).pop() || years.pop();
    if (chosen) {
      return {
        rate: Number(Number(map[chosen]).toFixed(1)),
        year: chosen,
        source: 'IMF DataMapper',
        fetchedAt: Date.now(),
      };
    }
  }

  // 2) Fallback: World Bank CPI
  const wbUrl = 'https://api.worldbank.org/v2/country/EGY/indicator/FP.CPI.TOTL.ZG?format=json&mrv=6';
  const wb = await fetchJsonWithTimeout(wbUrl, {}, 8000, fetchImpl);
  const rows = Array.isArray(wb) && Array.isArray(wb[1]) ? wb[1] : [];
  const match = rows.find((r) => r && r.value != null && Number.isFinite(Number(r.value)) && Number(r.value) >= 0.5 && Number(r.value) <= 80);
  if (match) {
    return {
      rate: Number(Number(match.value).toFixed(1)),
      year: String(match.date || ''),
      source: 'World Bank CPI',
      fetchedAt: Date.now(),
    };
  }

  return null;
}

export async function fetchStockQuote(symbol, opts = {}) {
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const proxyBase = cleanProxyBase(opts.proxyBase) || DEFAULT_PROXY_BASE;
  const proxyHeaders = opts.proxyToken ? { Authorization: `Bearer ${String(opts.proxyToken).trim()}` } : {};
  const yahooSym = toYahooSymbol(symbol);
  const rawUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(yahooSym)}?range=5d&interval=1d&includePrePost=false`;

  const candidates = proxyBase
    ? [`${proxyBase}/?url=${encodeURIComponent(rawUrl)}`, rawUrl]
    : [rawUrl];

  for (const url of candidates) {
    const isProxy = Boolean(proxyBase && url.startsWith(proxyBase));
    const json = await fetchJsonWithTimeout(url, isProxy ? { headers: proxyHeaders } : {}, opts.timeoutMs || 8000, fetchImpl);
    const meta = json?.chart?.result?.[0]?.meta;
    const price = Number(meta?.regularMarketPrice);
    if (Number.isFinite(price) && price > 0) {
      const prevClose = Number(meta?.chartPreviousClose ?? meta?.previousClose);
      return {
        symbol: String(symbol).trim().toUpperCase(),
        yahooSymbol: yahooSym,
        price: Number(price.toFixed(2)),
        prevClose: Number.isFinite(prevClose) && prevClose > 0 ? Number(prevClose.toFixed(2)) : null,
        currency: String(meta?.currency || 'EGP'),
        marketTime: Number(meta?.regularMarketTime || 0) * 1000 || null,
        source: isProxy ? 'Yahoo (الوسيط)' : 'Yahoo',
        fetchedAt: Date.now(),
      };
    }
  }
  return null;
}
