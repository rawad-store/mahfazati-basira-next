// الأسهم: متوسط الشراء هو ما يدخله المستخدم، دون أي عمولة.
import { refreshZakatBase, addTransaction } from './mutations.mjs';

const r2 = (v) => Math.round((v + Number.EPSILON) * 100) / 100;
const positive = (v, name) => {
  const x = Number(v);
  if (!Number.isFinite(x) || x <= 0) throw new Error(`أدخل رقمًا صحيحًا: ${name}`);
  return x;
};
const symbol = (v) => {
  const s = String(v || '').trim().toUpperCase().replace(/\.CA$/, '');
  if (!/^[A-Z0-9]{2,10}$/.test(s)) throw new Error('رمز السهم غير صحيح');
  return s;
};

function copy(basira) {
  const b = structuredClone(basira);
  b.holdings = b.holdings || [];
  b.capital = { ...b.capital };
  b.tradeLog = b.tradeLog || [];
  return b;
}

/** قيمة الأسهم والكاش في محفظتي تأتي من بصيرة. */
function syncWallet(wlt, b, today) {
  const sum = (col) => r2(b.holdings.reduce((s, h) => s + Number(h.qty) * Number(h[col]), 0));
  const next = { ...wlt, man: { ...wlt.man, sm: sum('price'), cb: sum('cost'), sc: r2(Number(b.capital.cash || 0)), sd: today } };
  return refreshZakatBase(next, today);
}

/**
 * side: buy | sell | existing (سهم مملوك من قبل، لا يمس الكاش).
 * price: متوسط سعر الشراء، أو سعر البيع.
 */
export function tradeStock({ wlt, basira }, { side, sym, qty, price, date }) {
  if (!['buy', 'sell', 'existing'].includes(side)) throw new Error('اختر نوع الصفقة');
  const code = symbol(sym);
  const q = positive(qty, 'الكمية');
  const p = positive(price, 'السعر');
  if (!Number.isInteger(q)) throw new Error('الكمية عدد صحيح');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('أدخل التاريخ');
  const b = copy(basira);
  let w = wlt;
  let h = b.holdings.find((x) => x.sym === code);
  const cash = Number(b.capital.cash || 0);
  let pnl = null;

  if (side === 'sell') {
    if (!h || q > h.qty) throw new Error('الكمية المباعة أكبر من المملوكة');
    pnl = r2((p - h.cost) * q);
    h.qty -= q;
    h.price = p;
    b.capital.cash = r2(cash + p * q);
    b.capital.realized = r2(Number(b.capital.realized || 0) + pnl);
    if (h.qty === 0) b.holdings = b.holdings.filter((x) => x !== h);
    if (pnl !== 0) w = addTransaction(w, { kind: pnl > 0 ? 'tradeProfit' : 'tradeLoss', date, amount: Math.abs(pnl), note: `إغلاق ${code}` });
  } else {
    if (side === 'buy') {
      if (r2(p * q) > cash) throw new Error('الكاش داخل المنصة لا يكفي؛ سجّل الإيداع أولًا');
      b.capital.cash = r2(cash - p * q);
    }
    if (h) {
      h.cost = (h.qty * h.cost + q * p) / (h.qty + q);
      h.qty += q;
    } else {
      h = { sym: code, name: code, sector: 'أخرى', qty: q, cost: p, price: p, prev: p, priceTs: Date.now() };
      b.holdings.push(h);
    }
  }
  if (side !== 'existing') {
    b.tradeLog = [...b.tradeLog, { side, sym: code, qty: q, price: p, realizedPnl: pnl, time: `${date}T12:00:00.000Z` }].slice(-200);
  }
  return { wlt: syncWallet(w, b, date), basira: b };
}

export function setPrice({ wlt, basira }, { sym, price, today }) {
  const b = copy(basira);
  const h = b.holdings.find((x) => x.sym === symbol(sym));
  if (!h) throw new Error('السهم غير موجود');
  h.prev = h.price;
  h.price = positive(price, 'السعر');
  h.priceTs = Date.now();
  return { wlt: syncWallet(wlt, b, today), basira: b };
}

export function setPlatformCash({ wlt, basira }, { amount, today }) {
  const a = Number(amount);
  if (String(amount).trim() === '' || !Number.isFinite(a) || a < 0) throw new Error('أدخل رقمًا صحيحًا: الكاش');
  const b = copy(basira);
  b.capital.cash = r2(a);
  return { wlt: syncWallet(wlt, b, today), basira: b };
}

/** يبقي أرقام بصيرة متفقة مع العمليات المدخلة في محفظتي. */
export function mirrorToBasira({ wlt, basira }, { kind, amount, today }) {
  const field = { stockDeposit: 'ops', dividend: 'divs', tradeProfit: 'realized', tradeLoss: 'realized' }[kind];
  if (!field) return { wlt, basira };
  const b = copy(basira);
  const signed = kind === 'tradeLoss' ? -Number(amount) : Number(amount);
  b.capital[field] = r2(Number(b.capital[field] || 0) + signed);
  if (kind !== 'stockDeposit') return { wlt, basira: b };
  b.capital.cash = r2(Number(b.capital.cash || 0) + signed);
  return { wlt: syncWallet(wlt, b, today), basira: b };
}
