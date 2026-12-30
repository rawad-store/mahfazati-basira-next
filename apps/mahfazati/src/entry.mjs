// شاشة الإدخال: DOM فقط، دون innerHTML.
import {
  TX_KINDS, BALANCE_FIELDS, PROPERTY_INTENTS, addTransaction, setBalances, setCash,
  addProperty, updateProperty, payZakat, undoZakatPayment, zakatFromWallet, updateTransaction, deleteTransaction, addDebt, removeDebt, exportTransactionsCsv, addJournalEntry, removeJournalEntry
} from '../../../packages/core-ledger/src/index.mjs';
import { svgIcon } from '../../../packages/ui-kit/src/ui.mjs';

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

  const srcOpts = [['none', 'تسجيل فقط (بدون خصم من رصيد)'], ...(wlt.cash || []).map((c, i) => [String(i), `${c[0]} (${c[1]}): ${c[2]}`])];
  const zkSrc = select(srcOpts);
  const zkDest = select([['Zakat', 'الزكاة (عام)'], ['ZakatStocks', 'زكاة بورصة']]);
  const paid = input('number');
  const paidOn = input('date', { value: today });
  const paidNote = input('text', { maxLength: 80 });
  const zkInfo = zakatFromWallet(wlt, today);
  const zkFields = [
    field('من رصيد (الخصم)', zkSrc),
    field('إلى (البند)', zkDest),
    field('المبلغ (ج.م)', paid),
    field('التاريخ', paidOn),
    field('ملاحظة', paidNote)
  ];
  if (zkInfo && zkInfo.remaining > 0) {
    const fillBtn = h('button', { type: 'button', className: 'btn btn-sec' }, `تعبئة المتبقي (${zkInfo.remaining.toFixed(2)} ج.م)`);
    fillBtn.addEventListener('click', () => { paid.value = zkInfo.remaining.toFixed(2); });
    zkFields.push(fillBtn);
  }
  const zkItems = [];
  (wlt.tx || []).forEach((r, idx) => {
    if (r && (r[0] === 'Zakat' || r[0] === 'ZakatStocks')) zkItems.push({ idx, r });
  });
  if (zkItems.length) {
    const histBox = h('div', { className: 'sub' });
    histBox.append(h('div', {}, `آخر دفعات الزكاة (${zkItems.length}):`));
    zkItems.slice(-5).reverse().forEach(({ idx, r }) => {
      const undoBtn = h('button', { type: 'button', className: 'btn btn-sec' }, 'تراجع');
      undoBtn.addEventListener('click', () => apply((w) => undoZakatPayment(w, idx)));
      const clean = String(r[2] || '').replace(/\s*\[zksrc:\d+:[\d.]+\]/g, '');
      histBox.append(h('div', { className: 'row' }, h('span', {}, `${r[0] === 'ZakatStocks' ? 'زكاة بورصة' : 'زكاة'} · ${r[1]} · ${r[5]} ج.م (${clean})`), undoBtn));
    });
    zkFields.push(histBox);
  }
  root.append(form('دفع زكاة بالتحويل (من رصيد ← إلى الزكاة)', zkFields, 'تنفيذ الدفع والترحيل',
    () => apply((w) => payZakat(w, {
      amount: paid.value, date: paidOn.value, note: paidNote.value,
      sourceIndex: zkSrc.value, dest: zkDest.value
    }))));

  // --- إدارة الديون المخصومة من وعاء الزكاة ---
  const debtName = input('text', { maxLength: 60, placeholder: 'مثال: قرض أو التزام مستحق' });
  const debtAmt = input('number');
  const debtFields = [field('اسم الدين / الالتزام', debtName), field('المبلغ (ج.م)', debtAmt)];
  const debts = Array.isArray(wlt.zk?.debts) ? wlt.zk.debts : [];
  if (debts.length) {
    const dList = h('div', { className: 'sub' });
    debts.forEach((d, i) => {
      const label = Array.isArray(d) ? `${d[0]}: ${d[1]} ج.م` : `${d.n || d.name || d.l || 'دين'}: ${d.a || d.amount || 0} ج.م`;
      const rm = h('button', { type: 'button', className: 'btn btn-sec' }, 'حذف');
      rm.addEventListener('click', () => apply((w) => removeDebt(w, i)));
      dList.append(h('div', { className: 'row' }, h('span', {}, label), rm));
    });
    debtFields.push(dList);
  }
  root.append(form(`الديون المخصومة من الزكاة (${debts.length})`, debtFields, 'إضافة دين',
    () => apply((w) => addDebt(w, { name: debtName.value, amount: debtAmt.value }))));

  // --- سجل العمليات الكامل (بحث + فلترة + تعديل + حذف + تصدير CSV/PDF محلي) ---
  const txSection = h('details', {});
  const txList = Array.isArray(wlt.tx) ? wlt.tx : [];
  txSection.append(h('summary', {}, `سجل العمليات الكامل (${txList.length}) — بحث / تعديل / حذف`));
  const txWrap = h('div', { className: 'sub' });

  const searchInp = input('search', { placeholder: 'ابحث في الوصف أو التاريخ أو النوع...' });
  const exportCsvBtn = h('button', { type: 'button', className: 'btn btn-sec' }, 'تصدير CSV (محلي)');
  exportCsvBtn.prepend(svgIcon('download', 'svg-icon btn-ico'));
  exportCsvBtn.addEventListener('click', () => {
    const csv = exportTransactionsCsv(wlt);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `mahfazati_tx_${today}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  const printBtn = (() => { const b = h('button', { type: 'button', className: 'btn btn-sec' }, 'طباعة / PDF'); b.prepend(svgIcon('printer', 'svg-icon btn-ico')); return b; })();
  printBtn.addEventListener('click', () => window.print());
  txWrap.append(h('div', { className: 'row' }, searchInp, exportCsvBtn, printBtn));

  const rowsHost = h('div', {});
  const renderTxRows = () => {
    const q = (searchInp.value || '').trim().toLowerCase();
    const mapped = txList.map((r, idx) => ({ r, idx })).filter(({ r }) => {
      if (!q) return true;
      return `${r[0]} ${r[1]} ${r[2] || ''} ${r[5]}`.toLowerCase().includes(q);
    }).reverse();
    rowsHost.replaceChildren();
    mapped.slice(0, 40).forEach(({ r, idx }) => {
      const cleanDesc = String(r[2] || '').replace(/\s*\[zksrc:\d+:[\d.]+\]/g, '');
      const delBtn = h('button', { type: 'button', className: 'btn btn-sec' }, 'حذف');
      delBtn.addEventListener('click', () => {
        if (window.confirm(`حذف العملية (${r[0]} · ${r[1]} · ${r[5]} ج.م)؟`)) {
          apply((w) => deleteTransaction(w, idx));
        }
      });
      const editBtn = h('button', { type: 'button', className: 'btn btn-sec' }, 'تعديل');
      editBtn.addEventListener('click', () => {
        const nextAmt = window.prompt(`المبلغ الجديد لـ "${cleanDesc}" (ج.م):`, String(Math.abs(Number(r[5] || 0))));
        if (nextAmt === null) return;
        const guessKind = Object.keys(TX_KINDS).find((k) => TX_KINDS[k].type === r[0] && (r[5] < 0 ? TX_KINDS[k].sign === -1 : TX_KINDS[k].sign !== -1)) || 'stockDeposit';
        apply((w) => updateTransaction(w, idx, { kind: guessKind, date: r[1], note: cleanDesc, grams: Math.abs(Number(r[4] || 0)) || undefined, amount: nextAmt }));
      });
      const acts = h('span', {}, editBtn, ' ', delBtn);
      rowsHost.append(h('div', { className: 'row' }, h('span', {}, `${r[0]} · ${r[1]} · ${cleanDesc} · ${r[5]} ج.م`), acts));
    });
    if (mapped.length > 40) rowsHost.append(h('p', { className: 'sub' }, `عرض أحدث 40 عملية من أصل ${mapped.length}. استخدم البحث لتصفية الباقي.`));
  };
  searchInp.addEventListener('input', renderTxRows);
  renderTxRows();
  txWrap.append(rowsHost);
  txSection.append(txWrap);
  root.append(txSection);

  // --- سجل القرارات المحلي (Journal) ---
  const jDate = input('date', { value: today });
  const jTitle = input('text', { maxLength: 80, placeholder: 'مثال: تخفيف تركّز الذهب' });
  const jDec = input('text', { maxLength: 400, placeholder: 'سبب القرار والخطة...' });
  const jOut = input('text', { maxLength: 300, placeholder: 'النتيجة المتوقعة (اختياري)' });
  const jList = Array.isArray(wlt.journal) ? wlt.journal : [];
  const jFields = [field('التاريخ', jDate), field('عنوان القرار', jTitle), field('التفاصيل والسبب', jDec), field('النتيجة', jOut)];
  if (jList.length) {
    const jb = h('div', { className: 'sub' });
    jList.slice(0, 10).forEach((e, i) => {
      const rm = h('button', { type: 'button', className: 'btn btn-sec' }, 'حذف');
      rm.addEventListener('click', () => apply((w) => removeJournalEntry(w, i)));
      jb.append(h('div', { className: 'row' }, h('span', {}, `${e.d} · ${e.t}: ${e.dec}`), rm));
    });
    jFields.push(jb);
  }
  root.append(form(`سجل القرارات المحلي (${jList.length})`, jFields, 'حفظ القرار',
    () => apply((w) => addJournalEntry(w, { date: jDate.value, title: jTitle.value, decision: jDec.value, outcome: jOut.value }))));

}
