// كل تعديل يعيد نسخة جديدة بنفس صيغة wlt1، ولا يغيّر الأصل.
import { zakatFromWallet } from './wealth.mjs';
import { PROPERTY_INTENTS } from './zakat-base.mjs';

const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

function num(v, name, { positive = false } = {}) {
  const x = typeof v === 'string' && v.trim() === '' ? NaN : Number(v);
  if (!Number.isFinite(x) || x < 0 || (positive && x === 0)) throw new Error(`أدخل رقمًا صحيحًا: ${name}`);
  return x;
}

/** أنواع العمليات. col3 = دولار، col4 = جرام، col5 = جنيه. */
export const TX_KINDS = Object.freeze({
  goldBuy: { label: 'شراء ذهب', type: 'Gold', grams: true, amount: true, sign: 1 },
  goldSell: { label: 'بيع ذهب', type: 'Gold', grams: true, amount: true, sign: -1 },
  stockDeposit: { label: 'إيداع في البورصة', type: 'Stocks', amount: true },
  tradeProfit: { label: 'ربح إغلاق صفقة', type: 'Profit', amount: true, prefix: 'إغلاق' },
  tradeLoss: { label: 'خسارة إغلاق صفقة', type: 'Profit', amount: true, sign: -1, prefix: 'إغلاق' },
  dividend: { label: 'توزيعات أسهم', type: 'Profit', amount: true, prefix: 'توزيعات' },
  fee: { label: 'رسوم اشتراك', type: 'Fee', amount: true },
  purification: { label: 'تطهير', type: 'Tathir', amount: true },
  realEstate: { label: 'دفعة العقار الحالي', type: 'RealEstate', amount: true }
});

export function addTransaction(wlt, { kind, date, note = '', grams, amount }) {
  const k = TX_KINDS[kind];
  if (!k) throw new Error('اختر نوع العملية');
  if (!isDate(date)) throw new Error('أدخل التاريخ');
  const sign = k.sign ?? 1;
  const g = k.grams ? sign * num(grams, 'الجرامات', { positive: true }) : 0;
  const egp = k.amount ? sign * num(amount, 'المبلغ', { positive: !k.grams }) : 0;
  let text = String(note).trim().slice(0, 120);
  // التطبيق يميّز التوزيعات بكلمة «توزيع»، فلا نسمح بأن يلتبس النوعان.
  if (kind.startsWith('trade') && /توزيع/.test(text)) throw new Error('ملاحظة الصفقة لا تحتوي كلمة «توزيع»');
  if (k.prefix && !text.startsWith(k.prefix)) text = `${k.prefix} ${text}`.trim();
  const next = structuredClone(wlt);
  next.tx = [...(next.tx || []), [k.type, date, text || k.label, 0, g, egp]];
  return next;
}

export const BALANCE_FIELDS = Object.freeze({
  usd: 'سعر الدولار', oz: 'سعر أوقية الذهب (دولار)', sm: 'القيمة السوقية للأسهم',
  sc: 'كاش داخل البورصة', cr: 'رصيد الكريبتو (دولار)', lv: 'بضاعة الأدوات المكتبية والتصوير'
});

/** الحقول الفارغة تبقى كما هي. */
export function setBalances(wlt, values, today) {
  const next = structuredClone(wlt);
  next.man = { ...next.man };
  for (const [key, label] of Object.entries(BALANCE_FIELDS)) {
    if (values[key] === undefined || String(values[key]).trim() === '') continue;
    const v = num(values[key], label, { positive: key === 'usd' || key === 'oz' });
    if (key === 'usd' || key === 'oz') next[key] = v;
    else next.man[key] = v;
    if (key === 'sm' || key === 'sc') next.man.sd = today;
  }
  return next;
}

export function setCash(wlt, index, amount) {
  const next = structuredClone(wlt);
  if (!next.cash?.[index]) throw new Error('اختر الحساب');
  next.cash[index][2] = num(amount, 'الرصيد');
  return next;
}

export function addProperty(wlt, { name, value, intent }) {
  if (!String(name || '').trim()) throw new Error('أدخل اسم العقار');
  if (!PROPERTY_INTENTS[intent]) throw new Error('اختر نية العقار');
  const next = structuredClone(wlt);
  next.properties = [...(next.properties || []), { name: String(name).trim().slice(0, 60), value: num(value, 'القيمة', { positive: true }), intent }];
  return next;
}

export function updateProperty(wlt, index, changes) {
  const next = structuredClone(wlt);
  const p = next.properties?.[index];
  if (!p) throw new Error('العقار غير موجود');
  if (changes.remove) next.properties.splice(index, 1);
  else {
    if (!PROPERTY_INTENTS[changes.intent]) throw new Error('اختر نية العقار');
    p.intent = changes.intent;
    p.value = num(changes.value, 'القيمة', { positive: true });
  }
  return next;
}

/** تسجيل دفعة زكاة. رصيد النقدية يُحدَّث منفصلًا. */
export function payZakat(wlt, { amount, date, note = '' }) {
  if (!isDate(date)) throw new Error('أدخل التاريخ');
  const a = num(amount, 'المبلغ', { positive: true });
  const next = structuredClone(wlt);
  next.zk = { ...next.zk };
  next.zk.paid = Math.round((Number(next.zk.paid || 0) + a) * 100) / 100;
  next.zk.payments = [...(next.zk.payments || []), { d: date, a, n: String(note).trim().slice(0, 80) }];
  return next;
}

/** قبل موعد الحول يتبع الوعاء المحفوظ الحساب الحي، وبعده يبقى مثبتًا. */
export function refreshZakatBase(wlt, today) {
  if (wlt.zk?.manual || !wlt.zk?.due || today >= wlt.zk.due || !(wlt.usd > 0 && wlt.oz > 0)) return wlt;
  const base = zakatFromWallet(wlt, today).autoBase;
  return { ...wlt, zk: { ...wlt.zk, base, last: { d: today, v: base } } };
}
