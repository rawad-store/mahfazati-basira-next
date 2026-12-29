// شاشة الإدخال: DOM فقط، دون innerHTML.
import {
  TX_KINDS, BALANCE_FIELDS, PROPERTY_INTENTS, addTransaction, setBalances, setCash,
  addProperty, updateProperty, payZakat
} from '../../../packages/core-ledger/src/index.mjs';

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

const select = (options) => h('select', {}, ...options.map(([value, text]) => h('option', { value }, text)));
const input = (type, extra = {}) => h('input', { type, autocomplete: 'off', ...(type === 'number' ? { step: 'any', inputMode: 'decimal' } : {}), ...extra });
const field = (label, control) => h('label', { className: 'field' }, h('span', {}, label), control);

function form(title, fields, button, onSubmit) {
  const submit = h('button', { type: 'submit', className: 'btn' }, button);
  const node = h('form', {}, ...fields, submit);
  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true; // يمنع التسجيل المزدوج
    try { await onSubmit(); } finally { submit.disabled = false; }
  });
  return h('details', {}, h('summary', {}, title), node);
}

export function renderEntry(root, wlt, today, apply) {
  root.replaceChildren(h('h2', {}, 'إدخال وتعديل'));

  const kind = select(Object.entries(TX_KINDS).map(([k, v]) => [k, v.label]));
  const date = input('date', { value: today });
  const grams = input('number');
  const amount = input('number');
  const note = input('text', { maxLength: 120 });
  const gramsField = field('الجرامات', grams);
  const syncKind = () => { gramsField.hidden = !TX_KINDS[kind.value].grams; };
  kind.addEventListener('change', syncKind);
  syncKind();
  root.append(form('عملية جديدة', [field('النوع', kind), field('التاريخ', date), gramsField, field('المبلغ (ج.م)', amount), field('ملاحظة', note)], 'حفظ العملية',
    () => apply((w) => addTransaction(w, { kind: kind.value, date: date.value, grams: grams.value, amount: amount.value, note: note.value }), { kind: kind.value, amount: amount.value })));

  // قيمة الأسهم وكاش المنصة يُداران من بصيرة.
  const editable = Object.entries(BALANCE_FIELDS).filter(([k]) => k !== 'sm' && k !== 'sc');
  const balances = Object.fromEntries(editable.map(([k]) => {
    const current = k === 'usd' || k === 'oz' ? wlt[k] : wlt.man?.[k];
    return [k, input('number', { placeholder: String(current ?? 0) })];
  }));
  root.append(form('الأرصدة والأسعار (اترك ما لم يتغير فارغًا)', editable.map(([k, label]) => field(label, balances[k])), 'حفظ الأرصدة',
    () => apply((w) => setBalances(w, Object.fromEntries(Object.entries(balances).map(([k, el]) => [k, el.value])), today))));

  if (wlt.cash?.length) {
    const account = select(wlt.cash.map((c, i) => [String(i), `${c[0]} (${c[1]}): ${c[2]}`]));
    const value = input('number');
    root.append(form('رصيد نقدي', [field('الحساب', account), field('الرصيد الجديد', value)], 'حفظ الرصيد',
      () => apply((w) => setCash(w, Number(account.value), value.value))));
  }

  const intents = Object.entries(PROPERTY_INTENTS).map(([k, v]) => [k, v.label]);
  const name = input('text', { maxLength: 60 });
  const price = input('number');
  const intent = select([['', 'اختر النية'], ...intents]);
  root.append(form('إضافة عقار آخر', [field('الاسم', name), field('القيمة السوقية (ج.م)', price), field('النية', intent)], 'إضافة',
    () => apply((w) => addProperty(w, { name: name.value, value: price.value, intent: intent.value }))));

  (wlt.properties || []).forEach((p, i) => {
    const v = input('number', { value: String(p.value) });
    const it = select(intents);
    it.value = p.intent;
    const remove = h('button', { type: 'button', className: 'btn btn-sec' }, 'حذف العقار');
    remove.addEventListener('click', () => window.confirm(`حذف ${p.name}؟`) && apply((w) => updateProperty(w, i, { remove: true })));
    root.append(form(`عقار: ${p.name}`, [field('القيمة', v), field('النية', it), remove], 'حفظ التعديل',
      () => apply((w) => updateProperty(w, i, { value: v.value, intent: it.value }))));
  });

  const paid = input('number');
  const paidOn = input('date', { value: today });
  const paidNote = input('text', { maxLength: 80 });
  root.append(form('تسجيل دفعة زكاة', [field('المبلغ (ج.م)', paid), field('التاريخ', paidOn), field('ملاحظة', paidNote),
    h('p', { className: 'sub' }, 'بعد الحفظ حدّث الرصيد النقدي الذي دفعت منه.')], 'تسجيل الدفعة',
    () => apply((w) => payZakat(w, { amount: paid.value, date: paidOn.value, note: paidNote.value }))));
}
