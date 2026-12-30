// Daily Advisor App — Modern Fintech UI + Biometric Unlock (Zero innerHTML, strict CSP safe)
import {
  CryptoVault,
  IndexedDBVaultStore,
  IndexedDBSessionCache,
  createTabSync,
  createAutoLock,
  isBiometricAvailable,
  isBiometricEnabled,
  unlockWithBiometric
} from '../../../packages/crypto-vault/src/index.mjs';
import {
  computeAlphaWindow,
  normalizeLegacyAiInsight,
  auditSyncFreshness
} from '../../../packages/core-ledger/src/index.mjs';
import {
  el,
  clearNode,
  fmt,
  svgIcon,
  initTheme,
  attachThemeToggle,
  renderBottomNav
} from '../../../packages/ui-kit/src/ui.mjs';

initTheme();
attachThemeToggle(document.getElementById('themeBtn'));
document.getElementById('brandIcon').appendChild(svgIcon('spark', 'svg-icon'));
document.getElementById('vaultIcon').appendChild(svgIcon('lock', 'svg-icon-lg'));
const lockBtn = document.getElementById('lockBtn');
lockBtn.appendChild(svgIcon('lock', 'svg-icon'));
renderBottomNav('daily');

const store = new IndexedDBVaultStore();
const sessionCache = new IndexedDBSessionCache();
const vault = new CryptoVault(store, { sessionCache });
const tabSync = createTabSync({
  onEvent: (ev) => { if (ev.type === 'vault-locked' && vault.isUnlocked) lockBtn.click(); }
});

function safeJson(raw) {
  try { return JSON.parse(raw); } catch { return null; }
}

function setStatus(msg, kind = '') {
  const isOpen = !document.getElementById('dashboard').classList.contains('hidden');
  const elTarget = document.getElementById(isOpen ? 'dashStatusMsg' : 'statusMsg');
  const otherEl = document.getElementById(isOpen ? 'statusMsg' : 'dashStatusMsg');
  if (otherEl) { otherEl.textContent = ''; otherEl.className = 'status'; }
  if (!elTarget) return;
  elTarget.textContent = msg;
  elTarget.className = kind ? `status ${kind}` : 'status';
}

async function refreshBioUi() {
  const bioUnlockBtn = document.getElementById('bioUnlockBtn');
  try {
    const avail = await isBiometricAvailable();
    const enabled = avail ? await isBiometricEnabled(store) : false;
    if (enabled) {
      clearNode(bioUnlockBtn);
      bioUnlockBtn.append(svgIcon('fingerprint', 'svg-icon-lg'), el('span', '', 'فتح المستشار بالبصمة'));
      bioUnlockBtn.classList.remove('hidden');
    } else {
      bioUnlockBtn.classList.add('hidden');
    }
  } catch {
    bioUnlockBtn.classList.add('hidden');
  }
}

function renderDashboard(vaultPayload) {
  const data = vaultPayload?.data || {};
  const wlt = safeJson(data.wlt1) || {};
  const basira = safeJson(data.basira_egx_state_v1) || {};
  const aiLast = safeJson(data.mf_daily_ai_last_v1) || null;
  const companion = safeJson(data.mf_daily_companion_v1) || [];
  const lastComp = Array.isArray(companion) && companion.length ? companion[companion.length - 1] : {};

  const heroSection = document.getElementById('heroSection');
  const kpiGrid = document.getElementById('kpiGrid');
  const aiPanel = document.getElementById('aiPanel');
  const syncPanel = document.getElementById('syncPanel');
  clearNode(heroSection);
  clearNode(kpiGrid);
  clearNode(aiPanel);
  clearNode(syncPanel);

  const alpha = computeAlphaWindow(wlt.mh || [], []);
  const totalWealth = lastComp.mfTotal || basira.gold?.totalWealth || 0;

  const hero = el('div', 'hero-card hero-card-slate');
  const top = el('div', 'hero-top');
  top.append(
    el('span', 'hero-label', 'ملخص الرفيق اليومي'),
    el('span', 'hero-chip', aiLast?.date || 'جاهز')
  );
  const valRow = el('div', 'hero-value');
  valRow.append(el('span', '', fmt(totalWealth, 0)), el('span', 'hero-currency', 'EGP'));
  const chips = el('div', 'hero-chips');
  if (alpha) chips.appendChild(el('span', `hero-chip ${alpha.simpleReturnPct >= 0 ? 'hero-chip-ok' : 'hero-chip-bad'}`, `تغيّر البورصة: ${fmt(alpha.simpleReturnPct, 2)}%`));
  chips.appendChild(el('span', 'hero-chip', `النقدية: ${fmt(lastComp.mfCash || basira.gold?.extCash || 0, 0)}`));
  hero.append(top, valRow, chips);
  heroSection.appendChild(hero);

  [
    ['قيمة البورصة (آخر رفيق)', fmt(lastComp.bsMv || 0, 0)],
    ['النقدية المتاحة', fmt(lastComp.mfCash || basira.gold?.extCash || 0, 0)]
  ].forEach(([label, value]) => {
    const box = el('div', 'kpi');
    box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
    kpiGrid.appendChild(box);
  });

  aiPanel.appendChild(el('h2', '', 'آخر توصية ذكاء اصطناعي'));
  if (aiLast?.structured) {
    try {
      const normalized = normalizeLegacyAiInsight(aiLast.structured);
      aiPanel.appendChild(el('p', '', normalized.summary));
      const conf = el('div', 'row');
      conf.append(
        el('span', '', `${aiLast.date || '—'} · ${aiLast.time || ''}`),
        el('span', 'pill pill-ok', `الثقة: ${Math.round(normalized.confidence * 100)}%`)
      );
      aiPanel.appendChild(conf);

      normalized.actions.forEach((a) => {
        const cardCls = a.severity === 'action' ? 'action-card action-card-bad'
          : a.severity === 'watch' ? 'action-card action-card-warn'
          : 'action-card';
        const card = el('div', cardCls);
        card.append(
          el('div', 'action-title', a.title),
          el('div', 'action-reason', a.reason)
        );
        aiPanel.appendChild(card);
      });
    } catch (err) {
      aiPanel.appendChild(el('p', 'bad', `تعذّر عرض التوصية لأسباب أمنية/بنيوية: ${err.message}`));
    }
  } else {
    aiPanel.appendChild(el('p', 'section-sub', 'لا توجد توصية محفوظة داخل الخزنة بعد.'));
  }

  const sync = auditSyncFreshness({
    egxLastFetch: wlt.egx?.lastFetch,
    fxLastFetch: Number(data.mf_fx_tv_ts_v1),
    flowsLastFetch: Number(data.mf_egx_flows_ts_v1),
    basiraSyncTs: Number(data.mf_basira_sync_ts),
    lastBackupTs: Number(data.lastBackup)
  });

  const sHdr = el('h2', '', 'حداثة المزامنة');
  sHdr.appendChild(el('span', `pill ${sync.allFresh ? 'pill-ok' : 'pill-warn'}`, sync.allFresh ? 'الكل محدّث ✓' : `${sync.staleCount} بحاجة لتحديث`));
  syncPanel.appendChild(sHdr);
  sync.results.forEach((r) => {
    const row = el('div', 'row');
    const ageLabel = r.ageMinutes === null ? 'غير متوفر' : `${r.ageMinutes} دقيقة`;
    row.append(
      el('span', '', r.label),
      el('span', `row-val ${r.fresh ? 'ok' : 'warn'}`, `${r.fresh ? '✓' : '⚠'} ${ageLabel}`)
    );
    syncPanel.appendChild(row);
  });

  document.getElementById('dashboard').classList.remove('hidden');
  document.getElementById('vaultCard').classList.add('hidden');
  lockBtn.classList.remove('hidden');
}

async function performUnlock(pass) {
  const payload = await vault.unlock(pass);
  autoLock.start();
  renderDashboard(payload);
  setStatus('تم فتح المستشار اليومي بنجاح.', 'ok');
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  try {
    await performUnlock(document.getElementById('passInput').value);
  } catch (err) {
    setStatus(`تعذّر فتح الخزنة: ${err.message}`, 'bad');
  }
});

document.getElementById('bioUnlockBtn').addEventListener('click', async () => {
  try {
    const pass = await unlockWithBiometric(store);
    await performUnlock(pass);
  } catch (err) {
    setStatus(`تعذّر الفتح بالبصمة: ${err.message}`, 'bad');
  }
});

lockBtn.addEventListener('click', async () => {
  autoLock.stop();
  await vault.lock();
  tabSync.send('vault-locked');
  ['heroSection', 'kpiGrid', 'aiPanel', 'syncPanel'].forEach((id) => clearNode(document.getElementById(id)));
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById('vaultCard').classList.remove('hidden');
  lockBtn.classList.add('hidden');
  document.getElementById('passInput').value = '';
  setStatus('تم قفل الخزنة ومسح البيانات من الذاكرة.');
  refreshBioUi();
});

const autoLock = createAutoLock({ onLock: () => lockBtn.click(), timeoutMs: 15 * 60_000 });
let _lastSessTouch = 0;
['pointerdown', 'keydown', 'scroll'].forEach((e) => window.addEventListener(e, () => {
  autoLock.touch();
  if (vault.isUnlocked && Date.now() - _lastSessTouch > 60_000) {
    _lastSessTouch = Date.now();
    vault.touchSession().catch(() => {});
  }
}, { passive: true }));
document.addEventListener('visibilitychange', () => autoLock.check());

refreshBioUi();

(async () => {
  try {
    const restored = await vault.tryRestoreSession();
    if (restored && restored.data) {
      autoLock.start();
      renderDashboard(restored.data);
      setStatus('تم استئناف جلسة المستشار اليومي تلقائياً.', 'ok');
    }
  } catch {}
})();
