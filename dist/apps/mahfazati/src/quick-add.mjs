// زر عائم سريع: تسجيل دخل / مصروف / عملية في ثوانٍ — يمرّر التغيير عبر applyChange نفسه
// (نفس مسار الحفظ المشفّر + تحديث الزكاة + مزامنة بصيرة)، بدون innerHTML.
import { TX_KINDS, setCash, addTransaction } from '../../../packages/core-ledger/src/index.mjs';
import { svgIcon } from '../../../packages/ui-kit/src/ui.mjs';

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const num = (v) => Number(String(v).replace(/[^\d.-]/g, '')) || 0;
const todayStr = () => new Date().toISOString().slice(0, 10);

export function mountQuickAdd({ getWlt, apply }) {
  if (document.getElementById('mbQuickFab')) return;

  const fab = h('button', { id: 'mbQuickFab', type: 'button', className: 'mb-fab', 'aria-label': 'تسجيل سريع' });
  fab.append(
    h('span', { className: 'mb-fab-plus', 'aria-hidden': 'true' }, '+'),
    h('span', { className: 'mb-fab-lbl' }, 'تسجيل')
  );

  const overlay = h('div', { id: 'mbQuickSheet', className: 'mb-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'تسجيل سريع' });
  const panel = h('div', { className: 'mb-sheet-panel' });
  overlay.append(panel);

  const close = () => { overlay.classList.remove('is-open'); document.body.classList.remove('mb-sheet-open'); };

  const feedback = h('p', { className: 'mb-sheet-msg', role: 'status' });
  const setOk = (text) => { feedback.replaceChildren(document.createTextNode(text), svgIcon('check', 'svg-icon msg-ico')); };

  function build() {
    const wlt = getWlt() || {};
    const accounts = (wlt.cash || []).map((c, i) => [String(i), `${c[0]} (${c[1]}): ${c[2]}`]);
    const accountSel = (id) => h('select', { id },
      ...accounts.map(([v, t]) => h('option', { value: v }, t)));
    const amountIn = (id, ph) => h('input', { id, type: 'number', step: 'any', inputMode: 'decimal', placeholder: ph || 'المبلغ (ج.م)' });

    const tabs = h('div', { className: 'mb-sheet-tabs', role: 'tablist' });
    const body = h('div', { className: 'mb-sheet-body' });

    const mkTab = (key, icon, label, buildForm) => {
      const b = h('button', { type: 'button', className: 'mb-sheet-tab', 'data-tab': key, role: 'tab' });
      b.append(svgIcon(icon, 'svg-icon tab-ico'), h('span', {}, label));
      b.addEventListener('click', () => {
        tabs.querySelectorAll('.mb-sheet-tab').forEach((x) => x.classList.remove('is-active'));
        b.classList.add('is-active');
        body.replaceChildren(buildForm());
        feedback.textContent = '';
      });
      return b;
    };

    const incomeForm = () => {
      const acc = accountSel('qa-acc');
      const amt = amountIn('qa-amt');
      const note = h('input', { id: 'qa-note', type: 'text', maxLength: 60, placeholder: 'من أين؟ (اختياري)' });
      const btn = h('button', { type: 'submit', className: 'btn mb-sheet-submit' }, 'سجّل الدخل');
      const f = h('form', {}, h('label', { className: 'field' }, h('span', {}, 'الحساب'), acc), h('label', { className: 'field' }, h('span', {}, 'المبلغ'), amt), h('label', { className: 'field' }, h('span', {}, 'ملاحظة'), note), btn, feedback);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = num(amt.value);
        if (v <= 0) { feedback.textContent = 'أدخل مبلغًا أكبر من صفر'; feedback.className = 'mb-sheet-msg bad'; return; }
        btn.disabled = true;
        try {
          await apply((w) => {
            const i = Number(acc.value);
            const cur = Number(w.cash?.[i]?.[2] || 0);
            const next = setCash(w, i, Math.round((cur + v) * 100) / 100);
            const label = String(note.value || '').trim();
            next.tx = [...(next.tx || []), ['Income', todayStr(), label ? `دخل: ${label}` : 'دخل', 0, 0, v]];
            return next;
          });
          setOk(`تم تسجيل دخل ${v.toLocaleString('ar-EG')} ج.م`);
          feedback.className = 'mb-sheet-msg ok';
          amt.value = '';
          setTimeout(close, 900);
        } catch (err) {
          feedback.textContent = `لم يُسجَّل: ${err.message}`;
          feedback.className = 'mb-sheet-msg bad';
        } finally { btn.disabled = false; }
      });
      return f;
    };

    const expenseForm = () => {
      const acc = accountSel('qe-acc');
      const amt = amountIn('qe-amt');
      const note = h('input', { id: 'qe-note', type: 'text', maxLength: 60, placeholder: 'على إيه؟ (اختياري)' });
      const btn = h('button', { type: 'submit', className: 'btn mb-sheet-submit' }, 'سجّل المصروف');
      const f = h('form', {}, h('label', { className: 'field' }, h('span', {}, 'الحساب'), acc), h('label', { className: 'field' }, h('span', {}, 'المبلغ'), amt), h('label', { className: 'field' }, h('span', {}, 'ملاحظة'), note), btn, feedback);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        const v = num(amt.value);
        if (v <= 0) { feedback.textContent = 'أدخل مبلغًا أكبر من صفر'; feedback.className = 'mb-sheet-msg bad'; return; }
        btn.disabled = true;
        try {
          await apply((w) => {
            const i = Number(acc.value);
            const cur = Number(w.cash?.[i]?.[2] || 0);
            if (v > cur && !window.confirm('المبلغ أكبر من رصيد الحساب. هل تتابع؟')) throw new Error('أُلغي');
            const next = setCash(w, i, Math.round((cur - v) * 100) / 100);
            const label = String(note.value || '').trim();
            next.tx = [...(next.tx || []), ['Expense', todayStr(), label ? `مصروف: ${label}` : 'مصروف', 0, 0, -v]];
            return next;
          });
          setOk(`تم تسجيل مصروف ${v.toLocaleString('ar-EG')} ج.م`);
          feedback.className = 'mb-sheet-msg ok';
          amt.value = '';
          setTimeout(close, 900);
        } catch (err) {
          feedback.textContent = `لم يُسجَّل: ${err.message}`;
          feedback.className = 'mb-sheet-msg bad';
        } finally { btn.disabled = false; }
      });
      return f;
    };

    const txForm = () => {
      const kind = h('select', { id: 'qt-kind' }, ...Object.entries(TX_KINDS).map(([k, v]) => h('option', { value: k }, v.label)));
      const date = h('input', { id: 'qt-date', type: 'date', value: todayStr() });
      const grams = h('input', { id: 'qt-grams', type: 'number', step: 'any', inputMode: 'decimal', placeholder: 'الجرامات' });
      const amt = amountIn('qt-amt');
      const note = h('input', { id: 'qt-note', type: 'text', maxLength: 100, placeholder: 'ملاحظة (اختياري)' });
      const gramsField = h('label', { className: 'field' }, h('span', {}, 'الجرامات'), grams);
      const sync = () => { gramsField.hidden = !TX_KINDS[kind.value]?.grams; };
      kind.addEventListener('change', sync); sync();
      const btn = h('button', { type: 'submit', className: 'btn mb-sheet-submit' }, 'سجّل العملية');
      const f = h('form', {}, h('label', { className: 'field' }, h('span', {}, 'النوع'), kind), h('label', { className: 'field' }, h('span', {}, 'التاريخ'), date), gramsField, h('label', { className: 'field' }, h('span', {}, 'المبلغ (ج.م)'), amt), h('label', { className: 'field' }, h('span', {}, 'ملاحظة'), note), btn, feedback);
      f.addEventListener('submit', async (e) => {
        e.preventDefault();
        btn.disabled = true;
        try {
          await apply((w) => addTransaction(w, { kind: kind.value, date: date.value, grams: grams.value, amount: amt.value, note: note.value }), { kind: kind.value, amount: amt.value });
          setOk('تم تسجيل العملية');
          feedback.className = 'mb-sheet-msg ok';
          setTimeout(close, 900);
        } catch (err) {
          feedback.textContent = `لم تُسجَّل: ${err.message}`;
          feedback.className = 'mb-sheet-msg bad';
        } finally { btn.disabled = false; }
      });
      return f;
    };

    tabs.append(mkTab('income', 'in', 'دخل', incomeForm), mkTab('expense', 'out', 'مصروف', expenseForm), mkTab('tx', 'chart', 'عملية', txForm));
    const head = h('div', { className: 'mb-sheet-head' },
      h('strong', {}, 'تسجيل سريع'),
      h('button', { type: 'button', className: 'mb-sheet-x', 'aria-label': 'إغلاق' }, '×'));
    head.querySelector('.mb-sheet-x').addEventListener('click', close);
    panel.replaceChildren(head, tabs, body);
    tabs.querySelector('.mb-sheet-tab').click();
  }

  fab.addEventListener('click', () => {
    build();
    overlay.classList.add('is-open');
    document.body.classList.add('mb-sheet-open');
  });
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });

  document.body.append(fab, overlay);
}
