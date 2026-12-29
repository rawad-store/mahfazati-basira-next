// وعاء الزكاة حسب قواعد صاحب المحفظة. لا توجد أي عمولة في أي حساب.
import { calcZakat, nisabFromGramPrice } from './zakat.mjs';

/** اسم العرض؛ مفتاح البيانات القديم يبقى "Library" للتوافق. */
export const BUSINESS_LABEL = 'الأدوات المكتبية والتصوير';

/** نية العقار تحدد دخوله في الوعاء: للتجارة (البيع) فقط يدخل بقيمته السوقية. */
export const PROPERTY_INTENTS = Object.freeze({
  own_use: { label: 'للسكن أو الاستخدام', zakatable: false },
  rental: { label: 'للإيجار', zakatable: false },
  trade: { label: 'للتجارة (بنية البيع)', zakatable: true }
});

const ASSETS = ['cash', 'gold', 'stocks', 'crypto', 'certificate', 'businessGoods'];

function amount(v, name) {
  const n = v === undefined || v === null || v === '' ? 0 : Number(v);
  if (!Number.isFinite(n) || n < 0) throw new Error(`INVALID_AMOUNT:${name}`);
  return n;
}

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

/**
 * businessGoods = قيمة البضاعة المعدّة للبيع فقط (لا تشمل ماكينات التصوير والأثاث).
 * debts = [{ a: المبلغ, on: يُخصم أم لا }] بنفس شكل النسخة القديمة.
 * manualBase = الوعاء المُدخل يدويًا، وله الأولوية كما في النسخة القديمة.
 */
export function computeZakat({ assets = {}, properties = [], debts = [], paid = 0, gramPrice, manualBase } = {}) {
  let gross = 0;
  for (const k of ASSETS) gross += amount(assets[k], k);

  const excluded = [];
  for (const p of properties) {
    const intent = PROPERTY_INTENTS[p.intent];
    if (!intent) throw new Error(`UNKNOWN_PROPERTY_INTENT:${p.name ?? ''}`);
    const value = amount(p.value, 'property');
    if (intent.zakatable) gross += value;
    else excluded.push({ name: p.name, value, intent: p.intent });
  }

  const deducted = debts.reduce((s, d) => s + (d.on ? amount(d.a, 'debt') : 0), 0);
  const autoBase = round2(Math.max(0, gross - deducted));
  const manual = manualBase !== undefined && manualBase !== null && manualBase !== '';
  const base = manual ? round2(amount(manualBase, 'manualBase')) : autoBase;
  const due = round2(calcZakat(base, gramPrice));

  return {
    autoBase,
    base,
    manual,
    deducted: round2(deducted),
    excluded,
    nisab: round2(nisabFromGramPrice(gramPrice)),
    nisabChecked: nisabFromGramPrice(gramPrice) > 0,
    due,
    remaining: round2(Math.max(0, due - amount(paid, 'paid')))
  };
}
