// إدخال الأسهم: DOM فقط، دون innerHTML.
import { tradeStock, setPrice, setPlatformCash } from '../../../packages/core-ledger/src/index.mjs';

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const select = (options) => h('select', {}, ...options.map(([value, text]) => h('option', { value }, text)));
const number = () => h('input', { type: 'number', step: 'any', inputMode: 'decimal' });
const field = (label, control) => h('label', { className: 'field' }, h('span', {}, label), control);

function form(title, fields, button, onSubmit) {
  const submit = h('button', { type: 'submit', className: 'btn' }, button);
  const node = h('form', {}, ...fields, submit);
  node.addEventListener('submit', async (e) => {
    e.preventDefault();
    submit.disabled = true;
    try { await onSubmit(); } finally { submit.disabled = false; }
  });
  return h('details', {}, h('summary', {}, title), node);
}

export function renderEntry(root, basira, today, apply) {
  root.replaceChildren(h('h2', {}, 'إدخال وتعديل'));
  const side = select([['buy', 'شراء (يخصم من الكاش)'], ['sell', 'بيع'], ['existing', 'سهم أملكه من قبل (لا يمس الكاش)']]);
  const sym = h('input', { type: 'text', maxLength: 13, dir: 'ltr', autocomplete: 'off' });
  const qty = number();
  const price = number();
  const date = h('input', { type: 'date', value: today });
  root.append(form('صفقة', [field('النوع', side), field('رمز السهم', sym), field('الكمية', qty), field('متوسط الشراء أو سعر البيع', price), field('التاريخ', date)], 'حفظ الصفقة',
    () => apply((s) => tradeStock(s, { side: side.value, sym: sym.value, qty: qty.value, price: price.value, date: date.value }))));

  const holdings = basira.holdings || [];
  if (holdings.length) {
    const pick = select(holdings.map((x) => [x.sym, `${x.sym} (${x.price})`]));
    const now = number();
    root.append(form('تحديث سعر سهم', [field('السهم', pick), field('السعر الحالي', now)], 'حفظ السعر',
      () => apply((s) => setPrice(s, { sym: pick.value, price: now.value, today }))));
  }

  const cash = number();
  cash.placeholder = String(basira.capital?.cash ?? 0);
  root.append(form('الكاش داخل المنصة', [field('الرصيد الحالي', cash)], 'حفظ الكاش',
    () => apply((s) => setPlatformCash(s, { amount: cash.value, today }))));
}
