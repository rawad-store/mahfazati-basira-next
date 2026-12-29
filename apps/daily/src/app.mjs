// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)
import { CryptoVault, IndexedDBVaultStore, createAutoLock } from '../../../packages/crypto-vault/src/index.mjs';
import {
  computeAlphaWindow,
  normalizeLegacyAiInsight,
  auditSyncFreshness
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
  const aiLast = safeJson(data.mf_daily_ai_last_v1) || null;
  const companion = safeJson(data.mf_daily_companion_v1) || [];
  const lastComp = Array.isArray(companion) && companion.length ? companion[companion.length - 1] : {};

  const kpiGrid = document.getElementById('kpiGrid');
  const aiPanel = document.getElementById('aiPanel');
  const syncPanel = document.getElementById('syncPanel');
  clearNode(kpiGrid);
  clearNode(aiPanel);
  clearNode(syncPanel);

  const alpha = computeAlphaWindow(wlt.mh || [], []);
  [
    ['إجمالي الثروة (آخر رفيق)', fmt(lastComp.mfTotal || basira.gold?.totalWealth || 0, 0)],
    ['قيمة البورصة (آخر رفيق)', fmt(lastComp.bsMv || 0, 0)],
    ['تغيّر قيمة البورصة (يشمل الإيداع والسحب)', alpha ? `${fmt(alpha.simpleReturnPct, 2)}%` : '—'],
    ['النقدية المتاحة', fmt(lastComp.mfCash || basira.gold?.extCash || 0, 0)]
  ].forEach(([label, value]) => {
    const box = el('div', 'kpi');
    box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
    kpiGrid.appendChild(box);
  });

  aiPanel.appendChild(el('h2', '', 'آخر توصية ذكاء اصطناعي (بعد التحقق والتطبيع)'));
  if (aiLast?.structured) {
    try {
      const normalized = normalizeLegacyAiInsight(aiLast.structured);
      aiPanel.appendChild(el('p', '', normalized.summary));
      const conf = el('div', 'row');
      conf.append(
        el('span', '', `التاريخ: ${aiLast.date || '—'} · ${aiLast.time || ''}`),
        el('span', 'ok', `الثقة: ${Math.round(normalized.confidence * 100)}%`)
      );
      aiPanel.appendChild(conf);

      normalized.actions.forEach((a) => {
        const card = el('div', 'action-card');
        card.append(
          el('div', `action-title ${a.severity === 'action' ? 'bad' : a.severity === 'watch' ? 'warn' : ''}`, a.title),
          el('div', 'action-reason', a.reason)
        );
        aiPanel.appendChild(card);
      });
    } catch (err) {
      aiPanel.appendChild(el('p', 'bad', `تعذّر عرض التوصية لأسباب أمنية/بنيوية: ${err.message}`));
    }
  } else {
    aiPanel.appendChild(el('p', 'sub', 'لا توجد توصية محفوظة داخل الخزنة بعد.'));
  }

  const sync = auditSyncFreshness({
    egxLastFetch: wlt.egx?.lastFetch,
    fxLastFetch: Number(data.mf_fx_tv_ts_v1),
    flowsLastFetch: Number(data.mf_egx_flows_ts_v1),
    basiraSyncTs: Number(data.mf_basira_sync_ts),
    lastBackupTs: Number(data.lastBackup)
  });

  syncPanel.appendChild(el('h2', '', `مراقبة حداثة المزامنة (${sync.allFresh ? 'الكل محدّث' : `${sync.staleCount} بحاجة لتحديث`})`));
  sync.results.forEach((r) => {
    const row = el('div', 'row');
    const ageLabel = r.ageMinutes === null ? 'غير متوفر' : `${r.ageMinutes} دقيقة`;
    row.append(
      el('span', '', r.label),
      el('span', r.fresh ? 'ok' : 'warn', `${r.fresh ? '✓' : '⚠'} ${ageLabel}`)
    );
    syncPanel.appendChild(row);
  });

  document.getElementById('dashboard').classList.remove('hidden');
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  try {
    const payload = await vault.unlock(pass);
    autoLock.start();
    renderDashboard(payload);
    setStatus('تم فتح الخزنة وعرض بيانات المستشار اليومي بنجاح.', 'ok');
  } catch (err) {
    setStatus(`تعذّر فتح الخزنة: ${err.message}`, 'bad');
  }
});

document.getElementById('lockBtn').addEventListener('click', async () => {
  autoLock.stop();
  await vault.lock();
  ['kpiGrid', 'aiPanel', 'syncPanel'].forEach((id) => clearNode(document.getElementById(id)));
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById('passInput').value = '';
  setStatus('تم قفل الخزنة ومسح البيانات من الذاكرة.');
});

// قفل تلقائي بعد 5 دقائق خمول.
const autoLock = createAutoLock({ onLock: () => document.getElementById('lockBtn').click() });
['pointerdown', 'keydown', 'scroll'].forEach((e) => window.addEventListener(e, () => autoLock.touch(), { passive: true }));
document.addEventListener('visibilitychange', () => autoLock.check());
