// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)
import { CryptoVault, IndexedDBVaultStore } from '../../../packages/crypto-vault/src/index.mjs';
import { auditFlowsQuality, auditHistoricalBarsQuality } from '../../../packages/core-ledger/src/index.mjs';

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

  histReport.findings.slice(0, 6).forEach((f) => {
    const r = el('div', 'row');
    r.append(el('span', '', `${f.sym} · ${f.date}`), el('span', f.severity === 'warn' ? 'bad' : 'warn', f.detail));
    flowsPanel.appendChild(r);
  });

  document.getElementById('dashboard').classList.remove('hidden');
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  try {
    const payload = await vault.unlock(pass);
    renderDashboard(payload);
    setStatus('تم فتح الخزنة وعرض بيانات بصيرة بنجاح.', 'ok');
  } catch (err) {
    setStatus(`تعذّر فتح الخزنة: ${err.message}`, 'bad');
  }
});

document.getElementById('lockBtn').addEventListener('click', async () => {
  await vault.lock();
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById('passInput').value = '';
  setStatus('تم قفل الخزنة ومسح البيانات من الذاكرة.');
});
