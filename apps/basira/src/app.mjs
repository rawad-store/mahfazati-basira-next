// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)
import { CryptoVault, IndexedDBVaultStore, createAutoLock } from '../../../packages/crypto-vault/src/index.mjs';
import { auditFlowsQuality, auditHistoricalBarsQuality } from '../../../packages/core-ledger/src/index.mjs';

import { fetchStockQuote, summarizeFlows, classifyFlowSession } from '../../../packages/market-data/src/index.mjs';
import { renderEntry } from './entry.mjs';

const vault = new CryptoVault(new IndexedDBVaultStore());

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

function clearNode(node) {
  while (node.firstChild) node.removeChild(node.firstChild);
}

function fmt(n, d = 2) {
  const val = Number(n);
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

function setStatus(msg, kind = '') {
  const statusEl = document.getElementById('statusMsg');
  statusEl.textContent = msg;
  statusEl.className = kind ? `status ${kind}` : 'status';
}

function safeJson(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

let state = { payload: null, previous: null };

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function save(payload) {
  try {
    await vault.save(payload);
  } catch (err) {
    // خزنة قديمة: تُرقّى من محفظتي حيث يظهر مفتاح الاسترداد.
    if (err.message === 'VAULT_LOCKED') throw new Error('افتح الخزنة من محفظتي مرة واحدة أولًا');
    throw err;
  }
}

async function applyChange(mutate) {
  try {
    const before = state.payload;
    const wlt = safeJson(before.data.wlt1);
    const basira = safeJson(before.data.basira_egx_state_v1);
    if (!wlt || !basira) throw new Error('بيانات محفظتي أو بصيرة غير موجودة في الخزنة');
    const pair = mutate({ wlt, basira });
    const next = structuredClone(before);
    next.data.wlt1 = JSON.stringify(pair.wlt);
    next.data.basira_egx_state_v1 = JSON.stringify(pair.basira);
    await save(next);
    state.previous = before;
    renderDashboard(next);
    setStatus('تم الحفظ.', 'ok');
  } catch (err) {
    setStatus(`لم يُحفظ: ${err.message}`, 'bad');
  }
}

function renderDashboard(vaultPayload) {
  const data = vaultPayload?.data || {};
  const wlt = safeJson(data.wlt1) || {};
  const basira = safeJson(data.basira_egx_state_v1) || {};
  const hist = safeJson(data.mf_egx_hist_v1) || {};

  const kpiGrid = document.getElementById('kpiGrid');
  const holdingsPanel = document.getElementById('holdingsPanel');
  const flowsPanel = document.getElementById('flowsPanel');
  clearNode(kpiGrid);
  clearNode(holdingsPanel);
  clearNode(flowsPanel);

  const holdings = Array.isArray(basira.holdings) ? basira.holdings : [];
  const limitPct = Number(basira.limitPct || 30);
  const sumMv = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.price || 0), 0);
  const sumCb = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.cost || 0), 0);
  const unreal = sumMv - sumCb;
  const unrealPct = sumCb > 0 ? (unreal / sumCb) * 100 : 0;

  [
    ['قيمة الأسهم (EGP)', fmt(sumMv)],
    ['التكلفة (CB)', fmt(sumCb)],
    ['الأرباح غير المحققة', `${fmt(unreal)} (${fmt(unrealPct, 1)}%)`],
    ['الأرباح المحققة', fmt(basira.capital?.realized || 0)],
    ['التوزيعات', fmt(basira.capital?.divs || 0)],
    ['سقف التركّز', `${fmt(limitPct, 0)}%`]
  ].forEach(([label, value]) => {
    const box = el('div', 'kpi');
    box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
    kpiGrid.appendChild(box);
  });

  holdingsPanel.appendChild(el('h2', '', `المراكز المفتوحة (${holdings.length} أسهم)`));
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const hrow = document.createElement('tr');
  ['السهم', 'الكمية', 'المتوسط', 'السعر', 'القيمة', 'الربح %', 'الوزن %'].forEach((t) => hrow.appendChild(el('th', '', t)));
  thead.appendChild(hrow);
  table.appendChild(thead);

  const tbody = document.createElement('tbody');
  holdings.slice().sort((a, b) => (b.qty * b.price) - (a.qty * a.price)).forEach((h) => {
    const qty = Number(h.qty || 0);
    const cost = Number(h.cost || 0);
    const price = Number(h.price || 0);
    const mv = qty * price;
    const pnlPct = cost > 0 ? ((price - cost) / cost) * 100 : 0;
    const weightPct = sumMv > 0 ? (mv / sumMv) * 100 : 0;

    const tr = document.createElement('tr');
    tr.appendChild(el('td', '', h.sym || '—'));
    tr.appendChild(el('td', '', fmt(qty, 0)));
    tr.appendChild(el('td', '', fmt(cost, 2)));
    tr.appendChild(el('td', '', fmt(price, 2)));
    tr.appendChild(el('td', '', fmt(mv, 2)));
    tr.appendChild(el('td', pnlPct >= 0 ? 'ok' : 'bad', `${fmt(pnlPct, 2)}%`));
    tr.appendChild(el('td', weightPct > limitPct ? 'warn' : '', `${fmt(weightPct, 1)}%${weightPct > limitPct ? ' ⚠' : ''}`));
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  holdingsPanel.appendChild(table);

  const flowReport = auditFlowsQuality(basira.flows || []);
  const histReport = auditHistoricalBarsQuality(hist, wlt.egx?.q || {});
  flowsPanel.appendChild(el('h2', '', 'جودة تدفقات السوق والبيانات التاريخية'));

  const r1 = el('div', 'row');
  r1.append(el('span', '', 'تدفقات الجلسات'), el('span', flowReport.healthy ? 'ok' : 'warn', `${flowReport.totalSessions} جلسة · ${flowReport.issuesCount} ملاحظة`));
  flowsPanel.appendChild(r1);

  const r2 = el('div', 'row');
  r2.append(el('span', '', 'الشموع التاريخية'), el('span', histReport.healthy ? 'ok' : 'warn', `${histReport.totalSymbols} أسهم · ${histReport.issuesCount} ملاحظة`));
  flowsPanel.appendChild(r2);

  const flowList = Array.isArray(basira.flows) ? basira.flows : [];
  if (flowList.length > 0) {
    const flSum = summarizeFlows(flowList, 10);
    const latest = flowList.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];
    const r3 = el('div', 'row');
    r3.append(
      el('span', '', `صافي آخر ${flSum.count} جلسات (أجانب / مؤسسات / مصريون)`),
      el('span', '', `${fmt(flSum.fo, 1)} / ${fmt(flSum.inst, 1)} / ${fmt(flSum.eg, 1)} م`)
    );
    flowsPanel.appendChild(r3);

    const r4 = el('div', 'row');
    r4.append(
      el('span', '', `تصنيف آخر جلسة (${latest?.date || '—'})`),
      el('span', '', classifyFlowSession(latest))
    );
    flowsPanel.appendChild(r4);
  }

  histReport.findings.slice(0, 6).forEach((f) => {
    const r = el('div', 'row');
    r.append(el('span', '', `${f.sym} · ${f.date}`), el('span', f.severity === 'warn' ? 'bad' : 'warn', f.detail));
    flowsPanel.appendChild(r);
  });

  document.getElementById('dashboard').classList.remove('hidden');

  state = { payload: vaultPayload, previous: state.previous };
  renderEntry(document.getElementById('entryPanel'), basira, localToday(), applyChange);
  document.getElementById('undoBtn').disabled = !state.previous;
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  try {
    const payload = await vault.unlock(pass);
    autoLock.start();
    renderDashboard(payload);
    setStatus('تم فتح الخزنة وعرض بيانات بصيرة بنجاح.', 'ok');
  } catch (err) {
    setStatus(`تعذّر فتح الخزنة: ${err.message}`, 'bad');
  }
});

document.getElementById('lockBtn').addEventListener('click', async () => {
  autoLock.stop();
  state = { payload: null, previous: null };
  clearNode(document.getElementById('entryPanel'));
  await vault.lock();
  ['kpiGrid', 'holdingsPanel', 'flowsPanel'].forEach((id) => clearNode(document.getElementById(id)));
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById('passInput').value = '';
  setStatus('تم قفل الخزنة ومسح البيانات من الذاكرة.');
});

// قفل تلقائي بعد 5 دقائق خمول.
const autoLock = createAutoLock({ onLock: () => document.getElementById('lockBtn').click() });
['pointerdown', 'keydown', 'scroll'].forEach((e) => window.addEventListener(e, () => autoLock.touch(), { passive: true }));
document.addEventListener('visibilitychange', () => autoLock.check());

document.getElementById('undoBtn').addEventListener('click', async () => {
  if (!state.previous) return;
  try {
    await save(state.previous);
    const restored = state.previous;
    state.previous = null;
    renderDashboard(restored);
    setStatus('تم التراجع عن آخر حفظ.', 'ok');
  } catch (err) {
    setStatus(`تعذّر التراجع: ${err.message}`, 'bad');
  }
});

const refreshStocksBtn = document.getElementById('refreshStocksBtn');
if (refreshStocksBtn) {
  refreshStocksBtn.addEventListener('click', async () => {
    if (!state.payload) return;
    refreshStocksBtn.disabled = true;
    const prevLabel = refreshStocksBtn.textContent;
    refreshStocksBtn.textContent = 'جاري جلب الأسعار…';
    try {
      const before = state.payload;
      const next = structuredClone(before);
      const basira = safeJson(next.data.basira_egx_state_v1);
      const wlt = safeJson(next.data.wlt1);
      if (!basira || !Array.isArray(basira.holdings) || basira.holdings.length === 0) {
        setStatus('لا توجد أسهم مفتوحة لتحديثها.', 'warn');
        return;
      }
      let updated = 0;
      const failed = [];
      for (const h of basira.holdings) {
        if (!h?.sym) continue;
        try {
          const q = await fetchStockQuote(h.sym);
          if (q && q.price > 0) {
            h.price = q.price;
            updated++;
          } else {
            failed.push(h.sym);
          }
        } catch {
          failed.push(h.sym);
        }
      }
      if (updated === 0) {
        setStatus('تعذّر تحديث أسعار الأسهم حالياً — تحقق من الاتصال.', 'bad');
        return;
      }
      const newSumMv = basira.holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.price || 0), 0);
      next.data.basira_egx_state_v1 = JSON.stringify(basira);
      if (wlt && wlt.man) {
        wlt.man.sm = Number(newSumMv.toFixed(2));
        wlt.man.sd = localToday();
        next.data.wlt1 = JSON.stringify(wlt);
      }
      await save(next);
      state.previous = before;
      renderDashboard(next);
      const suffix = failed.length ? ` (تعذّر: ${failed.join('، ')})` : '';
      setStatus(`تم تحديث ${updated} أسهم بنجاح${suffix}.`, 'ok');
    } catch (err) {
      setStatus(`تعذّر تحديث الأسعار: ${err.message}`, 'bad');
    } finally {
      refreshStocksBtn.disabled = false;
      refreshStocksBtn.textContent = prevLabel;
    }
  });
}
