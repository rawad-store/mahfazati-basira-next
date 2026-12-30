// أدوات النقد: تحويل بين الحسابات + عائد كل حساب + تثبيت رصيد ربع.
// كل تعديل يمرّ عبر applyChange نفسه (تحديث الزكاة + مزامنة بصيرة + حفظ مشفّر).
import { transfer, availableFor, cashAmt, setCashYield, cashYield } from '../../../packages/core-ledger/src/index.mjs';
import { quarterLabel, snapshotQuarter, quarterSeries } from '../../../packages/core-ledger/src/index.mjs';
import { computeWealth } from '../../../packages/core-ledger/src/index.mjs';
import { svgIcon } from '../../../packages/ui-kit/src/ui.mjs';

function h(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const fmt = (v) => (Number.isFinite(Number(v)) ? Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 }) : '—');

export function mountCashTools({ host, getWlt, apply, getToday }) {
  if (!host) return;
  const msg = h('p', { className: 'ct-msg', role: 'status' });

  function rerender() {
    host.replaceChildren();
    const wlt = getWlt() || {};
    const today = getToday();
    host.append(h('h2', '', 'أدوات النقد'), msg);
    msg.textContent = '';

    // --- تحويل بين الحسابات ---
    const cash = Array.isArray(wlt.cash) ? wlt.cash : [];
    if (cash.length >= 2) {
      host.append(h('h3', '', 'تحويل بين الحسابات'));
      const mkSelect = (id, sel) => {
        const s = h('select', { id });
        cash.forEach((c, i) => s.append(h('option', { value: String(i), selected: i === sel }, `${c[0]} (${c[1]}) · ${fmt(cashAmt(wlt, c))}`)));
        return s;
      };
      const fromSel = mkSelect('ctFrom', 0);
      const toSel = mkSelect('ctTo', 1);
      const amt = h('input', { type: 'number', step: 'any', inputMode: 'decimal', placeholder: '0', 'aria-label': 'المبلغ', dir: 'ltr' });
      const hint = h('p', 'hint', '');
      const updHint = () => {
        const i = Number(fromSel.value);
        hint.textContent = `المتاح للتحويل من ${cash[i] ? cash[i][0] : '—'}: ${fmt(availableFor(wlt, i))}`;
      };
      fromSel.addEventListener('change', updHint);
      updHint();
      const allBtn = h('button', { type: 'button', className: 'btn btn-sec' }, 'كل المتاح');
      allBtn.addEventListener('click', () => { amt.value = String(availableFor(wlt, Number(fromSel.value))); });
      const goBtn = h('button', { type: 'button', className: 'btn' }, 'تحويل');
      goBtn.addEventListener('click', () => {
        const r = transfer(wlt, { from: fromSel.value, to: toSel.value, amount: amt.value });
        if (!r.ok) { msg.textContent = r.error; return; }
        apply(() => r.wlt);
      });
      const row1 = h('div', 'row');
      row1.append(h('span', '', 'من'), fromSel);
      const row2 = h('div', 'row');
      row2.append(h('span', '', 'إلى'), toSel);
      const row3 = h('div', 'row');
      row3.append(h('span', '', 'المبلغ'), amt);
      host.append(row1, row2, row3, hint, allBtn, goBtn);
    }

    // --- عائد كل حساب ---
    host.append(h('h3', '', 'عائد سنوي لكل حساب (%)'));
    cash.forEach((c) => {
      const inp = h('input', { type: 'number', step: 'any', inputMode: 'decimal', dir: 'ltr', value: String(cashYield(wlt, c[0]) || ''), 'aria-label': `عائد ${c[0]}` });
      inp.addEventListener('change', () => {
        const next = setCashYield(getWlt() || {}, c[0], inp.value);
        apply(() => next);
      });
      const row = h('div', 'row');
      row.append(h('span', '', `${c[0]} (${c[1]})`), inp);
      host.append(row);
    });

    // --- تثبيت رصيد ربع ---
    host.append(h('h3', '', 'تثبيت رصيد ربع'));
    const label = h('input', { type: 'text', value: quarterLabel(today), 'aria-label': 'وسم الربع', dir: 'ltr' });
    const snapBtn = h('button', { type: 'button', className: 'btn' }, 'ثبّت الرصيد الحالي');
    snapBtn.addEventListener('click', () => {
      const total = computeWealth(getWlt() || {}, today).total;
      const r = snapshotQuarter(getWlt() || {}, label.value, total);
      if (!r.ok) { msg.textContent = r.error; return; }
      apply(() => r.wlt);
    });
    host.append(label, snapBtn);

    const series = quarterSeries(wlt);
    if (series.length) {
      series.slice().reverse().forEach((q) => {
        const row = h('div', 'row');
        const val = h('span', `row-val ${Number.isFinite(q.change) ? (q.change >= 0 ? 'ok' : 'bad') : ''}`,
          `${fmt(q.total)}${Number.isFinite(q.change) ? ` · ${(q.change * 100).toFixed(1)}%` : ''}`);
        val.setAttribute('dir', 'ltr');
        row.append(h('span', '', q.label), val);
        host.append(row);
      });
    }
    host.append(h('p', 'hint', 'التحويل يعمل بين حسابين بنفس العملة. لو المبلغ أكبر من رصيد الحساب، الباقي يُسحب من وعاء تحويل العملة المسجّل في سجل الدخل.'));
  }

  rerender();
  return { refresh: rerender };
}
