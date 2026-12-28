// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)
import { CryptoVault, IndexedDBVaultStore } from '../../../packages/crypto-vault/src/index.mjs';
import {
  importV555UnifiedBackup,
  calcZakat,
  nisabFromGramPrice,
  OZ_TO_GRAMS,
  reconcileMahfazatiBasira,
  auditFlowsQuality,
  auditHistoricalBarsQuality
} from '../../../packages/core-ledger/src/index.mjs';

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

  const dashboard = document.getElementById('dashboard');
  const kpiGrid = document.getElementById('kpiGrid');
  const reconPanel = document.getElementById('reconPanel');
  const qualityPanel = document.getElementById('qualityPanel');

  clearNode(kpiGrid);
  clearNode(reconPanel);
  clearNode(qualityPanel);

  const oz = Number(wlt.oz || 0);
  const usd = Number(wlt.usd || 0);
  const gp24 = oz > 0 && usd > 0 ? (oz / OZ_TO_GRAMS) * usd : 0;
  const nisab = nisabFromGramPrice(gp24);
  const zkBase = Number(wlt.zk?.base || 0);
  const zkPaid = Number(wlt.zk?.paid || 0);
  const zkDue = calcZakat(zkBase, gp24);
  const zkRem = Math.max(0, zkDue - zkPaid);

  const holdings = Array.isArray(basira.holdings) ? basira.holdings : [];
  const sumMv = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.price || 0), 0);
  const sumCb = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.cost || 0), 0);
  const totalWealth = Number(basira.gold?.totalWealth || 0);
  const goldVal = Number(basira.gold?.goldValue || 0);

  [
    ['إجمالي الثروة (EGP)', fmt(totalWealth)],
    ['قيمة الذهب', fmt(goldVal)],
    ['قيمة الأسهم (بصيرة)', fmt(sumMv)],
    ['نصاب الزكاة (85 جم)', fmt(nisab)],
    ['الزكاة المتبقية', fmt(zkRem)]
  ].forEach(([label, value]) => {
    const box = el('div', 'kpi');
    box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
    kpiGrid.appendChild(box);
  });

  const txs = Array.isArray(wlt.tx) ? wlt.tx : [];
  const divs = txs.filter((t) => t[0] === 'Profit' && String(t[2]).includes('توزيعات')).reduce((s, t) => s + Number(t[5] || 0), 0);
  const closures = txs.filter((t) => t[0] === 'Profit' && String(t[2]).includes('إغلاق')).reduce((s, t) => s + Number(t[5] || 0), 0);
  const unreal = sumMv - sumCb;

  const recon = reconcileMahfazatiBasira({
    mahfazati: {
      capital: wlt.egx?.cap?.ops,
      cash: wlt.man?.sc,
      realizedProfit: closures,
      dividends: divs,
      unrealizedProfit: unreal
    },
    basira: {
      capital: basira.capital?.ops,
      cash: basira.capital?.cash,
      realizedProfit: basira.capital?.realized,
      dividends: basira.capital?.divs,
      unrealizedProfit: unreal
    },
    tolerance: 1
  });

  reconPanel.appendChild(el('h2', '', `2. المطابقة بين محفظتي وبصيرة (${recon.allMatched ? 'متطابق بالكامل' : `${recon.mismatchCount} فرق`})`));
  recon.rows.forEach((r) => {
    const row = el('div', 'row');
    row.append(
      el('span', '', r.label),
      el('span', r.matched ? 'ok' : 'bad', r.matched ? `✓ ${fmt(r.basira)}` : `⚠ فرق ${fmt(r.diff)}`)
    );
    reconPanel.appendChild(row);
  });

  const flowReport = auditFlowsQuality(basira.flows || []);
  const histReport = auditHistoricalBarsQuality(hist, wlt.egx?.q || {});
  qualityPanel.appendChild(el('h2', '', '3. فحص جودة البيانات التلقائي'));

  const summaryRow = el('div', 'row');
  summaryRow.append(
    el('span', '', 'تدفقات الجلسات'),
    el('span', flowReport.healthy ? 'ok' : 'warn', `${flowReport.totalSessions} جلسة · ${flowReport.issuesCount} ملاحظة`)
  );
  qualityPanel.appendChild(summaryRow);

  const histRow = el('div', 'row');
  histRow.append(
    el('span', '', 'الشموع التاريخية'),
    el('span', histReport.healthy ? 'ok' : 'warn', `${histReport.totalSymbols} أسهم · ${histReport.issuesCount} ملاحظة`)
  );
  qualityPanel.appendChild(histRow);

  histReport.findings.slice(0, 6).forEach((f) => {
    const row = el('div', 'row');
    row.append(el('span', '', `${f.sym} · ${f.date}`), el('span', f.severity === 'warn' ? 'bad' : 'warn', f.detail));
    qualityPanel.appendChild(row);
  });

  dashboard.classList.remove('hidden');
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  try {
    const payload = await vault.unlock(pass);
    renderDashboard(payload);
    setStatus('تم فتح الخزنة المشفّرة بنجاح.', 'ok');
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

document.getElementById('importBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  const fileInput = document.getElementById('backupFile');
  const file = fileInput.files?.[0];
  if (!pass || pass.length < 8) {
    setStatus('أدخل كلمة مرور من 8 أحرف على الأقل قبل الحفظ.', 'bad');
    return;
  }
  if (!file) {
    setStatus('اختر ملف النسخة الاحتياطية الموحّدة أولاً.', 'bad');
    return;
  }
  try {
    const raw = await file.text();
    const imported = importV555UnifiedBackup(raw);
    await vault.saveEncrypted(imported, pass);
    renderDashboard(imported);
    setStatus(`تم التحقق والتشفير والحفظ بنجاح (${imported.acceptedKeysCount} مفتاحاً).`, 'ok');
  } catch (err) {
    setStatus(`فشل الاستيراد: ${err.message}`, 'bad');
  }
});
