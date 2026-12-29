// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)
import { CryptoVault, IndexedDBVaultStore, createAutoLock } from '../../../packages/crypto-vault/src/index.mjs';
import {
  importV555UnifiedBackup,
  zakatFromWallet,
  refreshZakatBase,
  mirrorToBasira,
  nisabFromGramPrice,
  OZ_TO_GRAMS,
  reconcileMahfazatiBasira,
  auditFlowsQuality,
  auditHistoricalBarsQuality
} from '../../../packages/core-ledger/src/index.mjs';

import { fetchFxAndGold } from '../../../packages/market-data/src/index.mjs';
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

function updateBackupBanner(data) {
  const banner = document.getElementById('backupBanner');
  if (!banner) return;
  const ts = Number(data?.lastBackup || 0);
  if (!Number.isFinite(ts) || ts <= 0) {
    banner.textContent = '⚠ لم تُصدَّر نسخة احتياطية بعد — يُنصح بالضغط على «تنزيل نسخة مشفّرة».';
    banner.className = 'status warn';
    return;
  }
  const days = Math.floor(Math.max(0, Date.now() - ts) / 86_400_000);
  if (days >= 7) {
    banner.textContent = `⚠ مرّ ${days} يوم على آخر نسخة احتياطية — يُنصح بالضغط على «تنزيل نسخة مشفّرة» الآن.`;
    banner.className = 'status warn';
  } else {
    banner.textContent = days === 0
      ? '✓ تم تنزيل نسخة احتياطية مشفّرة اليوم.'
      : `✓ آخر نسخة احتياطية مشفّرة منذ ${days} يوم (محدّثة).`;
    banner.className = 'status ok';
  }
}

function setStatus(msg, kind = '') {
  const statusEl = document.getElementById('statusMsg');
  statusEl.textContent = msg;
  statusEl.className = kind ? `status ${kind}` : 'status';
}

function showRecoveryKey(key) {
  const box = document.getElementById('recoveryBox');
  clearNode(box);
  if (!key) return;
  box.append(el('p', 'warn', 'مفتاح الاسترداد: اكتبه على ورقة واحفظها. لن يظهر مرة أخرى.'), el('p', 'mono', key));
}

function safeJson(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

let state = { payload: null, previous: null };

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function applyChange(mutate, meta) {
  try {
    const before = state.payload;
    const wlt = safeJson(before.data.wlt1);
    if (!wlt) throw new Error('لا توجد بيانات محفظتي في الخزنة');
    const next = structuredClone(before);
    let pair = { wlt: refreshZakatBase(mutate(wlt), localToday()), basira: safeJson(before.data.basira_egx_state_v1) };
    if (meta && pair.basira) pair = mirrorToBasira(pair, { ...meta, today: localToday() });
    next.data.wlt1 = JSON.stringify(pair.wlt);
    if (pair.basira) next.data.basira_egx_state_v1 = JSON.stringify(pair.basira);
    await vault.save(next);
    state.previous = before;
    renderDashboard(next);
    setStatus('تم الحفظ.', 'ok');
  } catch (err) {
    setStatus(`لم يُحفظ: ${err.message}`, 'bad');
  }
}

function renderDashboard(vaultPayload) {
  const data = vaultPayload?.data || {};
  updateBackupBanner(data);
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
  const today = localToday();
  const zakat = gp24 > 0 ? zakatFromWallet(wlt, today) : null;
  const holdings = Array.isArray(basira.holdings) ? basira.holdings : [];
  const sumMv = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.price || 0), 0);
  const sumCb = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.cost || 0), 0);
  const show = (v) => (zakat ? fmt(v) : 'غير محسوبة بعد');

  [
    ['إجمالي الثروة (EGP)', show(zakat?.wealth.total)],
    ['قيمة الذهب', show(zakat?.wealth.assets.gold)],
    ['الأدوات المكتبية والتصوير', show(zakat?.wealth.assets.businessGoods)],
    ['قيمة الأسهم (بصيرة)', fmt(sumMv)],
    ['وعاء الزكاة', show(zakat?.base)],
    ['نصاب الزكاة (85 جم)', fmt(nisab)],
    ['الزكاة المتبقية', show(zakat?.remaining)]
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
    },
    basira: {
      capital: basira.capital?.ops,
      cash: basira.capital?.cash,
      realizedProfit: basira.capital?.realized,
      dividends: basira.capital?.divs,
    },
    tolerance: 1
  });

  reconPanel.appendChild(el('h2', '', `2. المطابقة بين محفظتي وبصيرة (${recon.allMatched ? 'متطابق بالكامل' : `${recon.mismatchCount} فرق`})`));
  recon.rows.filter((r) => r.key !== 'unrealizedProfit').forEach((r) => {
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

  state = { payload: vaultPayload, previous: state.previous };
  renderEntry(document.getElementById('entryPanel'), wlt, today, applyChange);
  document.getElementById('undoBtn').disabled = !state.previous;
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  try {
    const { data: payload, recoveryKey } = await vault.unlockAndUpgrade(pass);
    showRecoveryKey(recoveryKey);
    autoLock.start();
    renderDashboard(payload);
    setStatus('تم فتح الخزنة المشفّرة بنجاح.', 'ok');
  } catch (err) {
    setStatus(`تعذّر فتح الخزنة: ${err.message}`, 'bad');
  }
});

document.getElementById('lockBtn').addEventListener('click', async () => {
  autoLock.stop();
  showRecoveryKey(null);
  state = { payload: null, previous: null };
  clearNode(document.getElementById('entryPanel'));
  await vault.lock();
  ['kpiGrid', 'reconPanel', 'qualityPanel'].forEach((id) => clearNode(document.getElementById(id)));
  document.getElementById('dashboard').classList.add('hidden');
  const bb = document.getElementById('backupBanner'); if (bb) { bb.textContent = ''; bb.className = 'status'; }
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
    // الاستيراد فوق خزنة موجودة يمحوها: نطلب كلمة مرورها الحالية أولاً ثم تأكيدًا.
    if (await vault.hasVault()) {
      await vault.unlock(pass);
      if (!window.confirm('سيحل الملف محل بيانات الخزنة الحالية. هل تتابع؟')) return;
    }
    const raw = await file.text();
    if (safeJson(raw)?.format === 'mb-encrypted-vault') {
      renderDashboard(await vault.restore(raw, pass));
      await vault.unlock(pass);
      autoLock.start();
      setStatus('تمت استعادة النسخة المشفّرة.', 'ok');
      return;
    }
    const imported = importV555UnifiedBackup(raw);
    showRecoveryKey(await vault.create(imported, pass));
    autoLock.start();
    renderDashboard(imported);
    setStatus(`تم التحقق والتشفير والحفظ بنجاح (${imported.acceptedKeysCount} مفتاحاً).`, 'ok');
  } catch (err) {
    setStatus(`فشل الاستيراد: ${err.message}`, 'bad');
  }
});

// قفل تلقائي بعد 5 دقائق خمول.
const autoLock = createAutoLock({ onLock: () => document.getElementById('lockBtn').click() });
['pointerdown', 'keydown', 'scroll'].forEach((e) => window.addEventListener(e, () => autoLock.touch(), { passive: true }));
document.addEventListener('visibilitychange', () => autoLock.check());

document.getElementById('recoverBtn').addEventListener('click', async () => {
  const input = document.getElementById('recoveryInput');
  try {
    renderDashboard(await vault.recover(input.value, document.getElementById('passInput').value));
    input.value = '';
    autoLock.start();
    setStatus('تم تعيين كلمة المرور الجديدة.', 'ok');
  } catch (err) {
    setStatus(`تعذّر الاسترداد: ${err.message}`, 'bad');
  }
});

document.getElementById('undoBtn').addEventListener('click', async () => {
  if (!state.previous) return;
  try {
    await vault.save(state.previous);
    const restored = state.previous;
    state.previous = null;
    renderDashboard(restored);
    setStatus('تم التراجع عن آخر حفظ.', 'ok');
  } catch (err) {
    setStatus(`تعذّر التراجع: ${err.message}`, 'bad');
  }
});

document.getElementById('exportBtn').addEventListener('click', async () => {
  try {
    const current = vault.readUnlocked();
    const updated = { ...current, data: { ...(current.data || {}), lastBackup: String(Date.now()) } };
    await vault.save(updated);
    updateBackupBanner(updated.data);
    const blob = new Blob([await vault.exportEncryptedEnvelopeString()], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `mahfazati_encrypted_${localToday()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    setStatus('تم تنزيل النسخة المشفّرة وتحديث تاريخ آخر نسخ احتياطي.', 'ok');
  } catch (err) {
    setStatus(`تعذّر التصدير: ${err.message}`, 'bad');
  }
});

const refreshMarketBtn = document.getElementById('refreshMarketBtn');
if (refreshMarketBtn) {
  refreshMarketBtn.addEventListener('click', async () => {
    refreshMarketBtn.disabled = true;
    const prevLabel = refreshMarketBtn.textContent;
    refreshMarketBtn.textContent = 'جاري جلب الأسعار…';
    try {
      const current = vault.readUnlocked();
      const wlt = safeJson(current?.data?.wlt1) || {};
      const quote = await fetchFxAndGold({ refUsd: wlt.usd, refOz: wlt.oz });
      if (quote.usdEgp === null && quote.goldOz === null) {
        setStatus('تعذّر جلب أسعار الدولار والذهب حالياً — تحقق من الاتصال.', 'bad');
        return;
      }
      const next = structuredClone(current);
      const updatedWlt = { ...wlt };
      if (quote.usdEgp !== null) updatedWlt.usd = quote.usdEgp;
      if (quote.goldOz !== null) updatedWlt.oz = quote.goldOz;
      updatedWlt.pd = localToday();
      updatedWlt.pdt = quote.fetchedAt;
      updatedWlt.pds = quote.source || 'TradingView';
      next.data.wlt1 = JSON.stringify(refreshZakatBase(updatedWlt, localToday()));
      await vault.save(next);
      state.previous = current;
      renderDashboard(next);
      setStatus(`تم تحديث الأسعار من ${updatedWlt.pds}: دولار ${updatedWlt.usd ?? '—'} · ذهب $${updatedWlt.oz ?? '—'}.`, 'ok');
    } catch (err) {
      setStatus(`تعذّر تحديث الأسعار: ${err.message}`, 'bad');
    } finally {
      refreshMarketBtn.disabled = false;
      refreshMarketBtn.textContent = prevLabel;
    }
  });
}
