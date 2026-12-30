// Mahfazati App — Modern Fintech UI + WebAuthn Biometric Unlock (Zero innerHTML, strict CSP safe)
import {
  CryptoVault,
  IndexedDBVaultStore,
  IndexedDBSessionCache,
  createAutoLock,
  isBiometricAvailable,
  isBiometricEnabled,
  enableBiometric,
  unlockWithBiometric,
  disableBiometric,
  LockoutGuard,
  formatWait,
  createTabSync
} from '../../../packages/crypto-vault/src/index.mjs';
import {
  importAnyBackup,
  importV555UnifiedBackup,
  decryptLegacyBackup,
  isLegacyEncrypted,
  zakatFromWallet,
  refreshZakatBase,
  mirrorToBasira,
  nisabFromGramPrice,
  OZ_TO_GRAMS,
  reconcileMahfazatiBasira,
  auditFlowsQuality,
  auditHistoricalBarsQuality,
  computeWealth,
  stressInputs,
  stressImpact,
  STRESS_SCENARIOS,
  xirrStocks,
  xirrGold,
  xirrCrypto
} from '../../../packages/core-ledger/src/index.mjs';
import { fetchFxAndGold } from '../../../packages/market-data/src/index.mjs';
import {
  el,
  clearNode,
  fmt,
  fmtCompact,
  animateCountUp,
  svgIcon,
  initTheme,
  attachThemeToggle,
  renderBottomNav,
  renderDonutChart,
  renderProgressRing
} from '../../../packages/ui-kit/src/ui.mjs';
import { renderEntry } from './entry.mjs';
import { mountCashTools } from './cash-tools.mjs';
import { mountQuickAdd } from './quick-add.mjs';

initTheme();
attachThemeToggle(document.getElementById('themeBtn'));
document.getElementById('brandIcon').appendChild(svgIcon('wallet', 'svg-icon'));
document.getElementById('vaultIcon').appendChild(svgIcon('lock', 'svg-icon-lg'));
const lockBtn = document.getElementById('lockBtn');
lockBtn.appendChild(svgIcon('lock', 'svg-icon'));
renderBottomNav('mahfazati');

const store = new IndexedDBVaultStore();
const sessionCache = new IndexedDBSessionCache();
const vault = new CryptoVault(store, { sessionCache });
const lockout = new LockoutGuard(store);

// مزامنة بين التبويبات: الرسالة تقول «تغيّر شيء» فقط، والتبويب الآخر يعيد القراءة.
const tabSync = createTabSync({
  onEvent: async (event) => {
    if (event.type === 'vault-saved') await refreshFromAnotherTab();
    else if (event.type === 'vault-locked') lockFromAnotherTab();
  }
});
const rawStoreSet = store.set.bind(store);
store.set = async (key, value) => {
  const result = await rawStoreSet(key, value);
  if (key === 'mb_vault_envelope_v3') tabSync.send('vault-saved');
  return result;
};
window.addEventListener('pagehide', () => tabSync.close(), { once: true });

let syncingFromTab = false;
async function refreshFromAnotherTab() {
  if (!vault.isUnlocked || !state.sessionPass || syncingFromTab) return;
  syncingFromTab = true;
  try {
    const { data } = await vault.unlock(state.sessionPass);
    state.payload = { data };
    renderDashboard({ data });
    setStatus('تم تحديث البيانات من تبويب آخر.', 'ok');
  } catch {
    // كلمة المرور تغيّرت في التبويب الآخر: نترك المستخدم يفتح من جديد
  } finally {
    syncingFromTab = false;
  }
}

function lockFromAnotherTab() {
  if (!vault.isUnlocked) return;
  lockBtn.click();
}

let state = { payload: null, previous: null, sessionPass: null };

function localToday() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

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

function showRecoveryKey(key) {
  const box = document.getElementById('recoveryBox');
  clearNode(box);
  if (!key) return;
  box.append(
    el('p', 'status warn', 'مفتاح الاسترداد: اكتبه على ورقة واحفظها في مكان آمن. لن يظهر مرة أخرى.'),
    el('p', 'mono', key)
  );
  // Keep vaultCard visible while recovery key is displayed
  document.getElementById('vaultCard').classList.remove('hidden');
}

function updateBackupBanner(data) {
  const banner = document.getElementById('backupBanner');
  if (!banner) return;
  const ts = Number(data?.lastBackup || 0);
  if (!Number.isFinite(ts) || ts <= 0) {
    banner.textContent = 'لم تُصدَّر نسخة احتياطية بعد — يُنصح بالضغط على «نسخة مشفّرة» بالأعلى.';
    banner.className = 'status warn';
    return;
  }
  const days = Math.floor(Math.max(0, Date.now() - ts) / 86_400_000);
  if (days >= 7) {
    banner.textContent = `مرّ ${days} يوم على آخر نسخة احتياطية — يُنصح بحفظ نسخة مشفّرة جديدة الآن.`;
    banner.className = 'status warn';
  } else {
    banner.textContent = days === 0
      ? '✓ تم تنزيل نسخة احتياطية مشفّرة اليوم.'
      : `✓ آخر نسخة احتياطية مشفّرة منذ ${days} يوم (محدّثة).`;
    banner.className = 'status ok';
  }
}

async function refreshBioUi() {
  const bioUnlockBtn = document.getElementById('bioUnlockBtn');
  try {
    const avail = await isBiometricAvailable();
    const enabled = avail ? await isBiometricEnabled(store) : false;
    if (enabled) {
      clearNode(bioUnlockBtn);
      bioUnlockBtn.append(svgIcon('fingerprint', 'svg-icon-lg'), el('span', '', 'فتح الخزنة بالبصمة'));
      bioUnlockBtn.classList.remove('hidden');
    } else {
      bioUnlockBtn.classList.add('hidden');
    }
  } catch {
    bioUnlockBtn.classList.add('hidden');
  }
}

async function renderSecurityPanel() {
  const panel = document.getElementById('securityPanel');
  clearNode(panel);
  panel.appendChild(el('h2', '', 'الأمان والبصمة'));

  const avail = await isBiometricAvailable();
  const enabled = avail ? await isBiometricEnabled(store) : false;

  const row = el('div', 'bio-row');
  const left = el('div', '');
  left.append(
    el('div', '', avail ? (enabled ? 'الدخول بالبصمة مفعّل ✓' : 'تفعيل الدخول بالبصمة / Face ID') : 'البصمة غير مدعومة على هذا المتصفح'),
    el('div', 'topbar-sub', avail ? 'يُحفظ مفتاحك مشفّراً ومحكومًا بالتحقق الحيوي للجهاز' : 'استمر باستخدام كلمة المرور ومفتاح الاسترداد')
  );
  row.appendChild(left);

  if (avail) {
    const btn = el('button', `btn ${enabled ? 'btn-danger' : ''}`, enabled ? 'إيقاف البصمة' : 'تفعيل الآن');
    btn.type = 'button';
    btn.addEventListener('click', async () => {
      try {
        if (enabled) {
          await disableBiometric(store);
          setStatus('تم إيقاف الدخول بالبصمة.', 'ok');
        } else {
          const pass = state.sessionPass || window.prompt('أدخل كلمة مرور الخزنة الحالية لتفعيل البصمة:');
          if (!pass) return;
          await vault.unlock(pass);
          const res = await enableBiometric(store, pass);
          state.sessionPass = pass;
          setStatus(res.mode === 'prf' ? 'تم تفعيل البصمة (حماية العتاد PRF).' : 'تم تفعيل الدخول بالبصمة بنجاح ✓', 'ok');
        }
        await refreshBioUi();
        await renderSecurityPanel();
      } catch (err) {
        setStatus(`تعذّر تحديث إعداد البصمة: ${err.message}`, 'bad');
      }
    });
    row.appendChild(btn);
  }
  panel.appendChild(row);
  // Encrypted Proxy Settings (stored inside CryptoVault v4 — never in public repo or localStorage)
  const pDet = el('details', 'vault-details');
  pDet.appendChild(el('summary', '', 'إعداد الوسيط الخاص (Cloudflare Worker)'));
  const curProxy = safeJson(state.payload?.data?.mb_proxy_cfg_v1) || {};
  const pForm = el('div', 'row-form mt');
  const pUrl = document.createElement('input');
  pUrl.type = 'text'; pUrl.dir = 'ltr'; pUrl.placeholder = 'https://your-worker.workers.dev';
  pUrl.value = curProxy.base || '';
  const pTok = document.createElement('input');
  pTok.type = 'password'; pTok.dir = 'ltr'; pTok.autocomplete = 'off';
  pTok.placeholder = 'التوكن السري (APP_TOKEN - اختياري)';
  pTok.value = curProxy.token || '';
  const pSave = el('button', 'btn', 'حفظ داخل الخزنة');
  pSave.type = 'button';
  pSave.addEventListener('click', async () => {
    try {
      const current = vault.readUnlocked();
      const next = structuredClone(current);
      const base = pUrl.value.trim().replace(/\/+$/, '');
      if (base && !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(base)) {
        setStatus('رابط الوسيط يجب أن يبدأ بـ https://', 'bad');
        return;
      }
      next.data.mb_proxy_cfg_v1 = JSON.stringify({ base, token: pTok.value.trim() });
      await vault.save(next);
      state.payload = next;
      setStatus(base ? 'تم حفظ رابط الوسيط والتوكن مشفّرين داخل الخزنة ✓' : 'تم مسح إعداد الوسيط الخاص.', 'ok');
    } catch (err) {
      setStatus(`تعذّر حفظ إعداد الوسيط: ${err.message}`, 'bad');
    }
  });
  pForm.append(
    el('label', 'lbl', 'رابط الـ Worker (يُحفظ مشفّراً داخل الخزنة وليس في GitHub):'),
    pUrl,
    el('label', 'lbl', 'توكن الحماية (Authorization Bearer):'),
    pTok,
    pSave
  );
  pDet.appendChild(pForm);
  panel.appendChild(pDet);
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
    setStatus('تم الحفظ بنجاح.', 'ok');
  } catch (err) {
    setStatus(`لم يُحفظ: ${err.message}`, 'bad');
  }
}

async function handleExport() {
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
    setStatus('تم تنزيل النسخة المشفّرة وتحديث تاريخ النسخ.', 'ok');
  } catch (err) {
    setStatus(`تعذّر التصدير: ${err.message}`, 'bad');
  }
}

async function handleRefreshMarket(btn) {
  btn.disabled = true;
  const labelNode = btn.querySelector('span');
  const prev = labelNode ? labelNode.textContent : '';
  if (labelNode) labelNode.textContent = 'جارٍ التحديث…';
  try {
    const current = vault.readUnlocked();
    const wlt = safeJson(current?.data?.wlt1) || {};
    const proxyCfg = safeJson(current?.data?.mb_proxy_cfg_v1) || {};
    const quote = await fetchFxAndGold({ refUsd: wlt.usd, refOz: wlt.oz, proxyBase: proxyCfg.base || '', proxyToken: proxyCfg.token || '' });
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
    btn.disabled = false;
    if (labelNode) labelNode.textContent = prev;
  }
}

async function handleUndo() {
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
}

function renderDashboard(vaultPayload) {
  const data = vaultPayload?.data || {};
  updateBackupBanner(data);
  const wlt = safeJson(data.wlt1) || {};
  const basira = safeJson(data.basira_egx_state_v1) || {};
  const hist = safeJson(data.mf_egx_hist_v1) || {};

  const heroSection = document.getElementById('heroSection');
  const chartsSection = document.getElementById('chartsSection');
  const kpiGrid = document.getElementById('kpiGrid');
  const reconPanel = document.getElementById('reconPanel');
  const qualityPanel = document.getElementById('qualityPanel');
  const xirrPanel = document.getElementById('xirrPanel');
  const stressPanel = document.getElementById('stressPanel');

  clearNode(heroSection);
  clearNode(chartsSection);
  clearNode(kpiGrid);
  clearNode(reconPanel);
  clearNode(qualityPanel);
  if (xirrPanel) clearNode(xirrPanel);
  if (stressPanel) clearNode(stressPanel);
  document.querySelectorAll('.mb-sim-panel').forEach((n) => n.remove());

  const oz = Number(wlt.oz || 0);
  const usd = Number(wlt.usd || 0);
  const gp24 = oz > 0 && usd > 0 ? (oz / OZ_TO_GRAMS) * usd : 0;
  const nisab = nisabFromGramPrice(gp24);
  const today = localToday();
  const zakat = gp24 > 0 ? zakatFromWallet(wlt, today) : null;
  const holdings = Array.isArray(basira.holdings) ? basira.holdings : [];
  const sumMv = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.price || 0), 0);
  const sumCb = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.cost || 0), 0);
  const show = (v) => (zakat ? fmt(v) : 'غير محسوبة');

  // --- Hero Net Worth Card ---
  const hero = el('div', 'hero-card');
  const top = el('div', 'hero-top');
  top.append(
    (() => { const s = el('span', 'hero-label'); s.append(el('span', 'live-dot'), document.createTextNode(' إجمالي الثروة')); return s; })(),
    el('span', 'hero-chip', wlt.pd ? `آخر تحديث: ${wlt.pd}` : 'جاهز للتحديث')
  );
  const valRow = el('div', 'hero-value');
  const totalTarget = zakat ? zakat.wealth.total : sumMv;
  const heroNum = el('span', '', fmt(totalTarget));
  valRow.append(heroNum, el('span', 'hero-currency', 'EGP'));
  animateCountUp(heroNum, totalTarget, { decimals: 2 });

  const chips = el('div', 'hero-chips');
  if (usd > 0) chips.appendChild(el('span', 'hero-chip', `الدولار: ${fmt(usd, 2)}`));
  if (gp24 > 0) chips.appendChild(el('span', 'hero-chip hero-chip-gold', `عيار 24: ${fmt(gp24, 0)} جم`));
  if (zakat) chips.appendChild(el('span', 'hero-chip hero-chip-ok', `المتبقي للزكاة: ${fmt(zakat.remaining, 0)}`));

  const actions = el('div', 'hero-actions');
  const refreshBtn = el('button', 'hero-btn hero-btn-solid');
  refreshBtn.type = 'button';
  refreshBtn.append(svgIcon('refresh', 'svg-icon-sm'), el('span', '', 'تحديث الدولار والذهب'));
  refreshBtn.addEventListener('click', () => handleRefreshMarket(refreshBtn));

  const exportBtn = el('button', 'hero-btn');
  exportBtn.type = 'button';
  exportBtn.append(svgIcon('download', 'svg-icon-sm'), el('span', '', 'نسخة مشفّرة'));
  exportBtn.addEventListener('click', handleExport);

  const undoBtn = el('button', 'hero-btn');
  undoBtn.type = 'button';
  undoBtn.id = 'undoBtn';
  undoBtn.disabled = !state.previous;
  undoBtn.append(svgIcon('undo', 'svg-icon-sm'), el('span', '', 'تراجع'));
  undoBtn.addEventListener('click', handleUndo);

  actions.append(refreshBtn, exportBtn, undoBtn);
  hero.append(top, valRow, chips, actions);
  heroSection.appendChild(hero);

  // --- SVG Charts: Wealth Allocation Donut + Zakat Progress Ring ---
  if (zakat?.wealth?.assets) {
    const a = zakat.wealth.assets;
    const cashTotal = Number(a.cash || 0) + Number(a.bank || 0) + Number(a.usdCash || 0) + Number(a.platformCash || 0);
    const otherTotal = Math.max(0, Number(zakat.wealth.total || 0) - Number(a.gold || 0) - sumMv - Number(a.businessGoods || 0) - cashTotal - Number(a.realEstate || 0));
    chartsSection.appendChild(renderDonutChart({
      title: 'توزيع الثروة',
      centerLabel: 'الإجمالي',
      centerValue: fmtCompact(zakat.wealth.total),
      segments: [
        { label: 'الذهب', value: Number(a.gold || 0), color: '#d97706' },
        { label: 'البورصة (بصيرة)', value: sumMv, color: '#0f766e' },
        { label: 'النقدية والبنك', value: cashTotal, color: '#2563eb' },
        { label: 'الأدوات المكتبية', value: Number(a.businessGoods || 0), color: '#7c3aed' },
        { label: 'عقارات', value: Number(a.realEstate || 0), color: '#059669' },
        { label: 'أخرى', value: otherTotal, color: '#64748b' }
      ]
    }));

    const due = Number(zakat.due || 0);
    const paid = Number(zakat.paid || 0);
    const pctPaid = due > 0 ? (paid / due) * 100 : 100;
    chartsSection.appendChild(renderProgressRing({
      title: 'حالة الزكاة',
      percent: pctPaid,
      color: pctPaid >= 100 ? '#10b981' : '#d97706',
      mainText: `المدفوع: ${fmt(paid, 0)} من ${fmt(due, 0)}`,
      subText: zakat.remaining > 0 ? `متبقي: ${fmt(zakat.remaining, 0)} EGP` : 'مكتملة بالكامل ✓'
    }));
  }

  // --- Clean KPI Grid ---
  [
    ['قيمة الذهب', show(zakat?.wealth.assets.gold), ''],
    ['قيمة الأسهم (بصيرة)', fmt(sumMv), ''],
    ['الأدوات المكتبية والتصوير', show(zakat?.wealth.assets.businessGoods), ''],
    ['وعاء الزكاة', show(zakat?.base), ''],
    ['نصاب الزكاة (85 جم)', fmt(nisab), ''],
    ['الزكاة المتبقية', show(zakat?.remaining), zakat && zakat.remaining > 0 ? 'kpi-warn' : 'kpi-ok']
  ].forEach(([label, value, cls]) => {
    const box = el('div', `kpi${cls ? ` ${cls}` : ''}`);
    box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
    kpiGrid.appendChild(box);
  });


  // --- Interactive Gold & USD What-If Simulator (Read-Only Projection) ---
  if (zakat && oz > 0 && usd > 0) {
    const simCard = el('div', 'panel mb-sim-panel');
    const simHdr = el('h2', '', 'محاكاة تغيّر الدولار والذهب (دون حفظ)');
    const resetBtn = el('button', 'chip-btn', 'إعادة للأصل');
    resetBtn.type = 'button';
    simHdr.appendChild(resetBtn);
    simCard.appendChild(simHdr);

    const simBox = el('div', 'sim-box');
    const usdRow = el('div', 'sim-row');
    const usdLblLine = el('div', 'sim-lbl-line');
    const usdValLbl = el('span', 'sim-val', `${fmt(usd, 2)} EGP (0%)`);
    usdLblLine.append(el('span', '', 'سعر الدولار (±15%)'), usdValLbl);
    const usdSlider = document.createElement('input');
    usdSlider.type = 'range'; usdSlider.min = '-15'; usdSlider.max = '15'; usdSlider.step = '1'; usdSlider.value = '0'; usdSlider.className = 'sim-slider';
    usdRow.append(usdLblLine, usdSlider);

    const ozRow = el('div', 'sim-row');
    const ozLblLine = el('div', 'sim-lbl-line');
    const ozValLbl = el('span', 'sim-val', `$${fmt(oz, 0)} (0%)`);
    ozLblLine.append(el('span', '', 'أونصة الذهب (±20%)'), ozValLbl);
    const ozSlider = document.createElement('input');
    ozSlider.type = 'range'; ozSlider.min = '-20'; ozSlider.max = '20'; ozSlider.step = '1'; ozSlider.value = '0'; ozSlider.className = 'sim-slider';
    ozRow.append(ozLblLine, ozSlider);

    const resGrid = el('div', 'sim-results');
    const sW = el('div', 'drawer-stat'); const sWVal = el('strong', '', fmt(zakat.wealth.total)); sW.append(el('span', '', 'إجمالي الثروة المتوقع'), sWVal);
    const sG = el('div', 'drawer-stat'); const sGVal = el('strong', '', fmt(zakat.wealth.assets.gold)); sG.append(el('span', '', 'قيمة الذهب المتوقعة'), sGVal);
    const sN = el('div', 'drawer-stat'); const sNVal = el('strong', '', fmt(nisab)); sN.append(el('span', '', 'نصاب الزكاة (85 جم)'), sNVal);
    const sZ = el('div', 'drawer-stat'); const sZVal = el('strong', '', fmt(zakat.remaining)); sZ.append(el('span', '', 'الزكاة المتبقية المتوقعة'), sZVal);
    resGrid.append(sW, sG, sN, sZ);

    const updateSim = () => {
      const du = Number(usdSlider.value);
      const dz = Number(ozSlider.value);
      const simUsd = usd * (1 + du / 100);
      const simOz = oz * (1 + dz / 100);
      usdValLbl.textContent = `${fmt(simUsd, 2)} EGP (${du > 0 ? '+' : ''}${du}%)`;
      ozValLbl.textContent = `$${fmt(simOz, 0)} (${dz > 0 ? '+' : ''}${dz}%)`;
      const simWlt = { ...wlt, usd: simUsd, oz: simOz };
      const simGp24 = (simOz / OZ_TO_GRAMS) * simUsd;
      const simZakat = zakatFromWallet(simWlt, today);
      sWVal.textContent = fmt(simZakat.wealth.total);
      sGVal.textContent = fmt(simZakat.wealth.assets.gold);
      sNVal.textContent = fmt(nisabFromGramPrice(simGp24));
      sZVal.textContent = fmt(simZakat.remaining);
      const diffW = simZakat.wealth.total - zakat.wealth.total;
      sWVal.className = diffW > 1 ? 'ok' : diffW < -1 ? 'bad' : '';
    };

    usdSlider.addEventListener('input', updateSim);
    ozSlider.addEventListener('input', updateSim);
    resetBtn.addEventListener('click', () => { usdSlider.value = '0'; ozSlider.value = '0'; updateSim(); });

    simBox.append(usdRow, ozRow, resGrid);
    simCard.appendChild(simBox);
    kpiGrid.parentNode.insertBefore(simCard, kpiGrid.nextSibling);
  }

  // --- Reconciliation Card ---
  const txs = Array.isArray(wlt.tx) ? wlt.tx : [];
  const divs = txs.filter((t) => t[0] === 'Profit' && String(t[2]).includes('توزيعات')).reduce((s, t) => s + Number(t[5] || 0), 0);
  const closures = txs.filter((t) => t[0] === 'Profit' && String(t[2]).includes('إغلاق')).reduce((s, t) => s + Number(t[5] || 0), 0);

  const recon = reconcileMahfazatiBasira({
    mahfazati: { capital: wlt.egx?.cap?.ops, cash: wlt.man?.sc, realizedProfit: closures, dividends: divs },
    basira: { capital: basira.capital?.ops, cash: basira.capital?.cash, realizedProfit: basira.capital?.realized, dividends: basira.capital?.divs },
    tolerance: 1
  });

  const reconHdr = el('h2', '', 'المطابقة مع بصيرة');
  reconHdr.appendChild(el('span', `pill ${recon.allMatched ? 'pill-ok' : 'pill-bad'}`, recon.allMatched ? 'متطابق ✓' : `${recon.mismatchCount} فرق`));
  reconPanel.appendChild(reconHdr);
  recon.rows.filter((r) => r.key !== 'unrealizedProfit').forEach((r) => {
    const row = el('div', 'row');
    row.append(
      el('span', '', r.label),
      el('span', `row-val ${r.matched ? 'ok' : 'bad'}`, r.matched ? `✓ ${fmt(r.basira)}` : `⚠ فرق ${fmt(r.diff)}`)
    );
    reconPanel.appendChild(row);
  });

  // --- XIRR Card (العائد المرجّح بالمال) ---
  if (xirrPanel) {
    const wealthNow = computeWealth(wlt, today);
    const st = xirrStocks(wlt, today);
    const gd = xirrGold(wlt, today, wealthNow.assets.gold);
    const cr = xirrCrypto(wlt, today, wealthNow.assets.crypto / (Number(wlt.usd) || 1) * (Number(wlt.usd) || 1));
    const pct = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
    xirrPanel.appendChild(el('h2', '', 'العائد المرجّح بالمال (XIRR)'));
    const rows = [
      ['البورصة', st],
      ['الذهب', gd],
      ['الكريبتو (بالدولار)', cr]
    ];
    rows.forEach(([label, res]) => {
      const row = el('div', 'row');
      row.append(
        el('span', '', label),
        el('span', `row-val ${Number.isFinite(res.value) ? (res.value >= 0 ? 'ok' : 'bad') : ''}`, Number.isFinite(res.value) ? `${pct(res.value)}${res.from ? ` · منذ ${res.from}` : ''}` : '—')
      );
      xirrPanel.appendChild(row);
    });
    xirrPanel.appendChild(el('p', 'hint', 'يُحسب فقط عند وجود ضخّ مال وعائد ومدى 180 يومًا على الأقل.'));
  }

  // --- Stress Tests Card (اختبارات الضغط) ---
  if (stressPanel) {
    const inputs = stressInputs(wlt, today);
    const pctTxt = (v) => (Number.isFinite(v) ? `${(v * 100).toFixed(1)}%` : '—');
    const egp = (v) => fmt(Math.round(v), 0);
    const sh2 = el('h2', '', 'اختبارات الضغط');
    sh2.appendChild(el('span', 'pill', 'بالجنيه'));
    stressPanel.appendChild(sh2);
    STRESS_SCENARIOS.forEach((sc) => {
      const r = stressImpact(inputs, sc.shock);
      const row = el('div', 'row');
      const val = el('span', `row-val ${r.tot < 0 ? 'bad' : 'ok'}`, `${egp(r.tot)} · ${pctTxt(r.pct)}`);
      val.setAttribute('dir', 'ltr');
      row.append(el('span', '', sc.label), val);
      stressPanel.appendChild(row);
    });

    const customTitle = el('h3', '', 'سيناريو مخصّص (%)');
    stressPanel.appendChild(customTitle);
    const grid = el('div', 'sx-grid');
    const fields = [
      ['g', 'الذهب عالميًا %'],
      ['s', 'الأسهم %'],
      ['c', 'الكريبتو %'],
      ['u', 'الدولار مقابل الجنيه %']
    ];
    const out = el('div', 'row sx-out');
    const state = { g: 0, s: 0, c: 0, u: 0 };
    const refresh = () => {
      const r = stressImpact(inputs, state);
      clearNode(out);
      const oval = el('span', `row-val ${r.tot < 0 ? 'bad' : 'ok'}`, `${egp(r.tot)} · ${pctTxt(r.pct)}`);
      oval.setAttribute('dir', 'ltr');
      out.append(el('span', '', 'الأثر الكلي'), oval);
    };
    fields.forEach(([key, label]) => {
      const inp = el('input', { type: 'number', step: 'any', inputMode: 'decimal', value: '0', 'aria-label': label });
      inp.addEventListener('input', () => { state[key] = Number(inp.value) || 0; refresh(); });
      const wrap = el('label', 'sx-field');
      wrap.append(el('span', '', label), inp);
      grid.appendChild(wrap);
    });
    stressPanel.append(grid, out);
    refresh();
    stressPanel.appendChild(el('p', 'hint', 'النموذج: الذهب والكريبتو والنقد الأجنبي تتأثر بالدولار والسعر العالمي معًا؛ الأسهم بتغيّرها فقط؛ الشهادة والعقار والنقد بالجنيه بلا تغيير. ليست توقعًا.'));
  }

  // --- Data Quality Card ---
  const flowReport = auditFlowsQuality(basira.flows || []);
  const histReport = auditHistoricalBarsQuality(hist, wlt.egx?.q || {});
  qualityPanel.appendChild(el('h2', '', 'فحص جودة البيانات'));

  const sRow = el('div', 'row');
  sRow.append(el('span', '', 'تدفقات الجلسات'), el('span', flowReport.healthy ? 'ok' : 'warn', `${flowReport.totalSessions} جلسة · ${flowReport.issuesCount} ملاحظة`));
  qualityPanel.appendChild(sRow);

  const hRow = el('div', 'row');
  hRow.append(el('span', '', 'الشموع التاريخية'), el('span', histReport.healthy ? 'ok' : 'warn', `${histReport.totalSymbols} أسهم · ${histReport.issuesCount} ملاحظة`));
  qualityPanel.appendChild(hRow);

  histReport.findings.slice(0, 6).forEach((f) => {
    const row = el('div', 'row');
    row.append(el('span', '', `${f.sym} · ${f.date}`), el('span', f.severity === 'warn' ? 'bad' : 'warn', f.detail));
    qualityPanel.appendChild(row);
  });

  document.getElementById('dashboard').classList.remove('hidden');
  document.getElementById('vaultCard').classList.add('hidden');
  lockBtn.classList.remove('hidden');

  state = { payload: vaultPayload, previous: state.previous, sessionPass: state.sessionPass };
  renderEntry(document.getElementById('entryPanel'), wlt, today, applyChange);
  mountQuickAdd({ getWlt: () => safeJson(state.payload?.data?.wlt1), apply: applyChange });
  mountCashTools({ host: document.getElementById('cashToolsPanel'), getWlt: () => safeJson(state.payload?.data?.wlt1), apply: applyChange, getToday: localToday });
  renderSecurityPanel();
}


const IMPORT_ERRORS = {
  NEEDS_PASSPHRASE: 'هذا ملف مشفّر — أدخل كلمة المرور في خانة كلمة المرور ثم أعد الاستيراد.',
  DECRYPT_FAILED: 'كلمة المرور غير صحيحة أو الملف تالف.',
  PASSPHRASE_REQUIRED: 'أدخل كلمة المرور لفك النسخة المشفّرة.',
  BAD_ITERATIONS: 'إعدادات التشفير داخل الملف غير صالحة.',
  DECRYPTED_NOT_JSON: 'محتوى الملف بعد الفك ليس JSON صالحًا.',
  NOT_LEGACY_ENVELOPE: 'الملف ليس نسخة مشفّرة معروفة.',
  UNKNOWN_FORMAT: 'شكل الملف غير معروف. المدعوم: النسخة الموحّدة، نسخة محفظتي، نسخة بصيرة، أو النسخة المشفّرة.',
  NOT_JSON: 'الملف ليس JSON صالحًا.',
  EMPTY_FILE: 'الملف فارغ.',
  PAYLOAD_TOO_LARGE: 'حجم الملف أكبر من الحد المسموح (10 ميجابايت).',
  CHECKSUM_MISMATCH: 'بصمة الملف لا تطابق محتواه — الملف تالف أو مُعدَّل.',
  BAD_CHECKSUM: 'بصمة الملف غير صالحة.',
  BAD_WLT1: 'بيانات محفظتي داخل الملف ليست JSON صالحًا.',
  MISSING_WLT1: 'الملف لا يحتوي بيانات محفظة.',
  BAD_BASIRA: 'بيانات بصيرة داخل الملف ليست JSON صالحًا.',
  NOTHING_TO_IMPORT: 'الملف لا يحتوي أي بيانات معروفة.',
  STRUCTURE_INVALID: 'الملف سليم البصمة لكن بنيته غير صالحة.',
  BAD_CASH: 'حسابات النقد داخل الملف غير صالحة (لازم تكون قائمة حسابات).',
  BAD_CASH_ACCOUNT: 'أحد حسابات النقد ناقص أو شكله غير صالح.',
  BAD_CASH_CURRENCY: 'عملة أحد حسابات النقد غير صالحة.',
  BAD_TX: 'قائمة العمليات داخل الملف غير صالحة.',
  BAD_TX_ROW: 'إحدى الحركات ناقصة الحقول.',
  BAD_TX_TYPE: 'إحدى الحركات بنوع غير معروف.',
  BAD_TX_DATE: 'إحدى الحركات بتاريخ غير صالح.',
  BAD_ZK: 'بيانات الزكاة داخل الملف غير صالحة.',
  BAD_PROPERTY: 'بيانات العقارات داخل الملف غير صالحة.',
  BAD_BASIRA_CAPITAL: 'بيانات رأس المال في بصيرة غير صالحة.'
};

function importErrorMessage(res) {
  const code = res?.code || '';
  const base = IMPORT_ERRORS[code] || `تعذّر الاستيراد (${code || 'خطأ غير معروف'}).`;
  const first = res?.errors?.[0];
  const specific = code && IMPORT_ERRORS[code] && !/^(STRUCTURE_INVALID|تعذّر)/.test(base);
  if (specific) return first && first.path ? `${base} (${first.path})` : base;
  return first && first.path ? `${base} (${first.code} عند ${first.path})` : base;
}

async function performUnlock(pass) {
  const gate = await lockout.status();
  if (gate.blocked) {
    throw new Error(`محاولات كثيرة خاطئة — أعد المحاولة بعد ${formatWait(gate.waitMs)}`);
  }
  let result;
  try {
    result = await vault.unlockAndUpgrade(pass);
  } catch (err) {
    const after = await lockout.registerFailure();
    if (after.blocked) {
      throw new Error(`كلمة المرور غير صحيحة — أعد المحاولة بعد ${formatWait(after.waitMs)}`);
    }
    // رسالة مفهومة بدل رمز داخلي
    throw new Error(`كلمة المرور غير صحيحة${after.failures ? ` (محاولة ${after.failures})` : ''}`);
  }
  await lockout.registerSuccess();
  const { data: payload, recoveryKey } = result;
  state.sessionPass = pass;
  showRecoveryKey(recoveryKey);
  autoLock.start();
  renderDashboard(payload);
  setStatus('تم فتح الخزنة بنجاح.', 'ok');
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  try {
    await performUnlock(pass);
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
  showRecoveryKey(null);
  state = { payload: null, previous: null, sessionPass: null };
  clearNode(document.getElementById('entryPanel'));
  await vault.lock();
  tabSync.send('vault-locked');
  document.querySelectorAll('.mb-sim-panel').forEach((n) => n.remove());
  ['heroSection', 'chartsSection', 'kpiGrid', 'reconPanel', 'qualityPanel', 'xirrPanel', 'stressPanel', 'securityPanel'].forEach((id) => clearNode(document.getElementById(id)));
  document.getElementById('dashboard').classList.add('hidden');
  document.getElementById('vaultCard').classList.remove('hidden');
  lockBtn.classList.add('hidden');
  const bb = document.getElementById('backupBanner'); if (bb) { bb.textContent = ''; bb.className = 'status'; }
  document.getElementById('passInput').value = '';
  setStatus('تم قفل الخزنة ومسح البيانات من الذاكرة.');
  refreshBioUi();
});

document.getElementById('importBtn').addEventListener('click', async () => {
  const pass = document.getElementById('passInput').value;
  const file = document.getElementById('backupFile').files?.[0];
  if (!pass || pass.length < 8) {
    setStatus('أدخل كلمة مرور من 8 أحرف على الأقل قبل الحفظ.', 'bad');
    return;
  }
  if (!file) {
    setStatus('اختر ملف النسخة الاحتياطية الموحّدة أولاً.', 'bad');
    return;
  }
  try {
    if (await vault.hasVault()) {
      await vault.unlock(pass);
      if (!window.confirm('سيحل الملف محل بيانات الخزنة الحالية. هل تتابع؟')) return;
    }
    const raw = await file.text();
    if (safeJson(raw)?.format === 'mb-encrypted-vault') {
      await vault.restore(raw, pass);
      await performUnlock(pass);
      setStatus('تمت استعادة النسخة المشفّرة.', 'ok');
      return;
    }
    let source = raw;
    if (isLegacyEncrypted(safeJson(raw))) {
      // نسخة v296 المشفّرة: تُفك بكلمة السر ثم تمرّ بنفس التحقق البنيوي.
      source = await decryptLegacyBackup(safeJson(raw), pass);
    }
    const parsed = importAnyBackup(source);
    if (!parsed.ok) throw new Error(importErrorMessage(parsed));
    const imported = {
      schemaVersion: 3,
      sourceVersion: parsed.sourceVersion || 'v565',
      importedAt: new Date().toISOString(),
      acceptedKeysCount: Object.keys(parsed.data).length,
      data: parsed.data
    };
    const rk = await vault.create(imported, pass);
    state.sessionPass = pass;
    autoLock.start();
    renderDashboard(imported);
    showRecoveryKey(rk);
    const s2 = parsed.summary || {};
    const warn = parsed.warnings?.length ? ` · ${parsed.warnings.length} تحذير` : '';
    setStatus(`تم الاستيراد (${imported.sourceVersion}): ${s2.transactions || 0} حركة، ${s2.cashAccounts || 0} حساب نقدي، ${s2.properties || 0} عقار، ${s2.holdings || 0} سهم${warn}.`, 'ok');
  } catch (err) {
    setStatus(`فشل الاستيراد: ${IMPORT_ERRORS[err.message] || err.message}`, 'bad');
  }
});

document.getElementById('recoverBtn').addEventListener('click', async () => {
  const input = document.getElementById('recoveryInput');
  const newPass = document.getElementById('passInput').value;
  try {
    const data = await vault.recover(input.value, newPass);
    input.value = '';
    state.sessionPass = newPass;
    autoLock.start();
    renderDashboard(data);
    setStatus('تم تعيين كلمة المرور الجديدة.', 'ok');
  } catch (err) {
    setStatus(`تعذّر الاسترداد: ${err.message}`, 'bad');
  }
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
      setStatus('تم استئناف الجلسة المفتوحة تلقائياً.', 'ok');
    }
  } catch {}
})();
