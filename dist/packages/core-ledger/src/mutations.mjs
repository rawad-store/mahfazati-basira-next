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
  zakat: { label: 'زكاة', type: 'Zakat', amount: true },
  zakatStocks: { label: 'زكاة بورصة', type: 'ZakatStocks', amount: true },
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
  if (k.type === 'Zakat' || k.type === 'ZakatStocks') {
    next.zk = { ...next.zk };
    next.zk.paid = Math.round((Number(next.zk.paid || 0) + egp) * 100) / 100;
    next.zk.payments = [...(next.zk.payments || []), { d: date, a: egp, dest: k.type, n: text || k.label }];
  }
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

const r2 = (v) => Math.round((Number(v) || 0) * 100) / 100;

function fxRateFor(wlt, cur) {
  const u = Number(wlt?.usd || 0);
  if (cur === 'USD') return u > 0 ? u : 0;
  if (cur === 'QAR') return u > 0 ? u / 3.64 : 0;
  if (cur === 'SAR') return u > 0 ? u / 3.75 : 0;
  return 1;
}

/** يقرأ مصدر الخصم المحفوظ في وصف دفعة الزكاة: [zksrc:index:native] مع اسم الحساب وعملته. */
function zakatSourceFrom(desc) {
  const tag = String(desc || '').match(/\[zksrc:(\d+):([\d.]+)\]/);
  if (!tag) return null;
  const label = String(desc).match(/من: (.+?) \(([\d,.]+) ([A-Z]{3})\)/);
  return { idx: Number(tag[1]), native: Number(tag[2]), name: label ? label[1] : '', cur: label ? label[3] : '' };
}

/** يختار حساب النقد المقصود: بالاسم والعملة أولًا، ثم بالرقم المحفوظ. */
function cashIndexFor(wlt, src) {
  const cash = wlt.cash || [];
  const byName = cash.findIndex((c) => src.name && String(c?.[0] || '') === src.name && String(c?.[1] || '') === src.cur);
  if (byName >= 0) return byName;
  // الحساب الأصلي اختفى: نرجّع فقط لو فيه حساب واحد بنفس العملة.
  // الرجوع الصامت للفهرس القديم خطر — بعد الحذف يشير لحساب آخر (وربما عملة أخرى).
  if (src.cur) {
    const sameCur = cash.map((c, i) => (String(c?.[1] || '') === src.cur ? i : -1)).filter((i) => i >= 0);
    if (sameCur.length === 1) return sameCur[0];
  }
  return -1;
}

/** تسجيل دفعة زكاة (Zakat أو ZakatStocks) مع خصم اختياري من أحد الأرصدة النقدية وتسجيل العملية. */
export function payZakat(wlt, { amount, date, note = '', sourceIndex = -1, dest = 'Zakat' }) {
  if (!isDate(date)) throw new Error('أدخل التاريخ');
  const target = dest === 'ZakatStocks' ? 'ZakatStocks' : 'Zakat';
  const a = r2(num(amount, 'المبلغ', { positive: true }));
  const next = structuredClone(wlt);
  const srcIdx = sourceIndex === '' || sourceIndex === null || sourceIndex === undefined || sourceIndex === 'none'
    ? -1 : Number(sourceIndex);

  let srcMeta = null;
  let srcLabel = 'تسجيل مباشر';
  let tag = '';
  if (Number.isInteger(srcIdx) && srcIdx >= 0) {
    const acc = next.cash?.[srcIdx];
    if (!acc) throw new Error('الحساب المختار غير موجود');
    const name = String(acc[0] || 'رصيد');
    const cur = String(acc[1] || 'EGP');
    const avail = Number(acc[2] || 0);
    const rate = fxRateFor(next, cur);
    if (!(rate > 0)) throw new Error(`سعر صرف غير متاح للعملة: ${cur}`);
    const deduct = r2(a / rate);
    if (deduct > avail + 0.005) {
      throw new Error(`الرصيد غير كافٍ في "${name}": المتاح ${avail.toFixed(2)} ${cur} والمطلوب ${deduct.toFixed(2)} ${cur}`);
    }
    acc[2] = Math.max(0, r2(avail - deduct));
    srcMeta = { srcIdx, cur, nativeAmount: deduct, name };
    srcLabel = `${name} (${deduct.toFixed(2)} ${cur})`;
    tag = ` [zksrc:${srcIdx}:${deduct}]`;
  }

  const destLabel = target === 'ZakatStocks' ? 'زكاة بورصة' : 'الزكاة';
  const cleanNote = String(note || '').trim().slice(0, 80);
  const desc = `${cleanNote ? `${cleanNote} — ` : `دفع ${destLabel} — `}من: ${srcLabel} → إلى: ${destLabel}${tag}`;

  next.tx = [...(next.tx || []), [target, date, desc, 0, 0, a]];
  next.zk = { ...next.zk };
  next.zk.paid = r2(Number(next.zk.paid || 0) + a);
  next.zk.payments = [
    ...(next.zk.payments || []),
    { d: date, a, dest: target, n: cleanNote, ...(srcMeta ? { src: srcMeta } : {}) }
  ];
  return next;
}

/** التراجع عن عملية زكاة (Zakat أو ZakatStocks) مع استرجاع الرصيد المخصوم وخفض المدفوع بالدورة. */
export function undoZakatPayment(wlt, txIndex) {
  const next = structuredClone(wlt);
  const row = next.tx?.[txIndex];
  if (!row || (row[0] !== 'Zakat' && row[0] !== 'ZakatStocks')) {
    throw new Error('العملية غير موجودة أو ليست دفعة زكاة');
  }
  const a = r2(Number(row[5] || 0));
  const desc = String(row[2] || '');
  const src = zakatSourceFrom(desc);
  if (src) {
    const si = cashIndexFor(next, src);
    if (si < 0 || !next.cash?.[si]) {
      throw new Error('الحساب الذي خُصمت منه الدفعة لم يبقَ في قائمة حسابات النقد — أعد إضافة الحساب بنفس الاسم والعملة ثم اضغط «تراجع»');
    }
    if (Number.isFinite(src.native) && src.native > 0) {
      next.cash[si][2] = r2(Number(next.cash[si][2] || 0) + src.native);
    }
  }
  next.tx.splice(txIndex, 1);
  next.zk = { ...next.zk };
  next.zk.paid = Math.max(0, r2(Number(next.zk.paid || 0) - a));
  if (Array.isArray(next.zk.payments)) {
    const pIdx = next.zk.payments.findIndex((p) => p && p.d === row[1] && r2(p.a) === a);
    if (pIdx >= 0) next.zk.payments.splice(pIdx, 1);
  }
  return next;
}

/** قبل موعد الحول يتبع الوعاء المحفوظ الحساب الحي، وبعده يبقى مثبتًا. */
export function refreshZakatBase(wlt, today) {
  if (wlt.zk?.manual || !wlt.zk?.due || today >= wlt.zk.due || !(wlt.usd > 0 && wlt.oz > 0)) return wlt;
  const base = zakatFromWallet(wlt, today).autoBase;
  return { ...wlt, zk: { ...wlt.zk, base, last: { d: today, v: base } } };
}

/** تعديل عملية قائمة في wlt.tx مع مزامنة الزكاة إذا كان النوع Zakat أو ZakatStocks. */
export function updateTransaction(wlt, txIndex, { kind, date, note = '', grams, amount }) {
  const prev = wlt.tx?.[txIndex];
  if (!prev) throw new Error('العملية غير موجودة');
  const k = TX_KINDS[kind];
  if (!k) throw new Error('اختر نوع العملية');
  if (!isDate(date)) throw new Error('أدخل التاريخ');
  const sign = k.sign ?? 1;
  const g = k.grams ? sign * num(grams, 'الجرامات', { positive: true }) : 0;
  const egp = k.amount ? sign * num(amount, 'المبلغ', { positive: !k.grams }) : 0;
  let text = String(note).trim().slice(0, 120);
  if (kind.startsWith('trade') && /توزيع/.test(text)) throw new Error('ملاحظة الصفقة لا تحتوي كلمة «توزيع»');
  if (k.prefix && !text.startsWith(k.prefix)) text = `${k.prefix} ${text}`.trim();

  const next = structuredClone(wlt);
  const oldType = prev[0];
  const oldAmt = r2(Number(prev[5] || 0));

  const wasZk = oldType === 'Zakat' || oldType === 'ZakatStocks';
  const isZk = k.type === 'Zakat' || k.type === 'ZakatStocks';
  const prevSrc = wasZk ? zakatSourceFrom(prev[2]) : null;
  let descOut = text || k.label;
  if (prevSrc) {
    const si = cashIndexFor(next, prevSrc);
    if (si >= 0 && next.cash?.[si]) {
      const acc = next.cash[si];
      if (isZk) {
        // دفعة زكاة مخصومة: تعديل المبلغ يحرّك الخصم معه ويحدّث وسم المصدر
        const cur = String(acc[1] || 'EGP');
        const rate = fxRateFor(next, cur);
        if (!(rate > 0)) throw new Error(`سعر صرف غير متاح للعملة: ${cur}`);
        const newNative = r2(Math.abs(egp) / rate);
        const delta = r2(newNative - prevSrc.native);
        const avail = Number(acc[2] || 0);
        if (delta > 0 && delta > avail + 0.005) {
          throw new Error(`الرصيد غير كافٍ في "${acc[0]}": المتاح ${avail.toFixed(2)} ${cur} والمطلوب ${delta.toFixed(2)} ${cur}`);
        }
        acc[2] = r2(Math.max(0, avail - delta));
        const destLabel = k.type === 'ZakatStocks' ? 'زكاة بورصة' : 'الزكاة';
        const cleanNote = String(descOut).replace(/\s*من: .+? → إلى: [^\[]+/, '').replace(/\s*\[zksrc:[^\]]+\]/, '').replace(/[\s—–-]+$/, '').trim();
        descOut = `${cleanNote ? `${cleanNote} — ` : ''}من: ${acc[0]} (${newNative.toFixed(2)} ${cur}) → إلى: ${destLabel} [zksrc:${si}:${newNative}]`;
      } else {
        // لم تبقَ دفعة زكاة: يُرجَع المبلغ المخصوم إلى الحساب
        acc[2] = r2(Number(acc[2] || 0) + prevSrc.native);
      }
    }
  }
  next.tx[txIndex] = [k.type, date, descOut, 0, g, egp];
  if (wasZk || isZk) {
    next.zk = { ...next.zk };
    const delta = (isZk ? r2(egp) : 0) - (wasZk ? oldAmt : 0);
    next.zk.paid = Math.max(0, r2(Number(next.zk.paid || 0) + delta));
  }
  return next;
}

/** حذف أي عملية من wlt.tx؛ وإن كانت عملية زكاة يتم التراجع الآمن واسترداد الرصيد المخصوم. */
export function deleteTransaction(wlt, txIndex) {
  const row = wlt.tx?.[txIndex];
  if (!row) throw new Error('العملية غير موجودة');
  if (row[0] === 'Zakat' || row[0] === 'ZakatStocks') {
    return undoZakatPayment(wlt, txIndex);
  }
  const next = structuredClone(wlt);
  next.tx.splice(txIndex, 1);
  return next;
}

/** إضافة دين مخصوم من وعاء الزكاة. */
export function addDebt(wlt, { name, amount }) {
  const label = String(name || '').trim().slice(0, 60);
  if (!label) throw new Error('أدخل اسم الدين أو الالتزام');
  const amt = r2(num(amount, 'مبلغ الدين', { positive: true }));
  const next = structuredClone(wlt);
  next.zk = { ...next.zk };
  next.zk.debts = [...(next.zk.debts || []), { n: label, a: amt, on: true }];
  return next;
}

/** حذف دين من وعاء الزكاة. */
export function removeDebt(wlt, debtIndex) {
  const next = structuredClone(wlt);
  if (!next.zk?.debts?.[debtIndex]) throw new Error('الدين غير موجود');
  next.zk = { ...next.zk, debts: [...next.zk.debts] };
  next.zk.debts.splice(debtIndex, 1);
  return next;
}

/** تصدير جميع العمليات إلى CSV متوافق مع Excel العربي (محلي بالكامل). */
export function exportTransactionsCsv(wlt) {
  const esc = (v) => {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = ['النوع', 'التاريخ', 'الوصف', 'الدولار', 'الجرامات', 'المبلغ_ج.م'];
  const rows = (wlt?.tx || []).map((r) => [r[0], r[1], String(r[2] || '').replace(/\s*\[zksrc:\d+:[\d.]+\]/g, ''), r[3] ?? 0, r[4] ?? 0, r[5] ?? 0]);
  return '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

/** إضافة قيد في سجل القرارات المحلي (Journal). */
export function addJournalEntry(wlt, { date, title, decision, outcome = '' }) {
  if (!isDate(date)) throw new Error('أدخل التاريخ');
  const t = String(title || '').trim().slice(0, 80);
  const d = String(decision || '').trim().slice(0, 400);
  if (!t || !d) throw new Error('أدخل عنوان القرار وتفاصيله');
  const next = structuredClone(wlt);
  next.journal = [{ id: `${date}-${Date.now()}`, d: date, t, dec: d, out: String(outcome || '').trim().slice(0, 300) }, ...(next.journal || [])];
  return next;
}

/** حذف قيد من سجل القرارات المحلي. */
export function removeJournalEntry(wlt, idx) {
  const next = structuredClone(wlt);
  if (!next.journal?.[idx]) throw new Error('القيد غير موجود');
  next.journal = [...next.journal];
  next.journal.splice(idx, 1);
  return next;
}
