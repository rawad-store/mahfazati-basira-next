// Basira App — Interactive Fintech Portfolio Explorer + Biometrics (Zero innerHTML, strict CSP safe)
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
  auditFlowsQuality,
  auditHistoricalBarsQuality,
  refreshZakatBase
} from '../../../packages/core-ledger/src/index.mjs';
import { fetchStockQuote, summarizeFlows, classifyFlowSession } from '../../../packages/market-data/src/index.mjs';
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
  renderBarMeter,
  renderFlowBars,
  renderPnlDivergingBars,
  renderSessionFlowChart
} from '../../../packages/ui-kit/src/ui.mjs';
import { renderEntry } from './entry.mjs';

initTheme();
attachThemeToggle(document.getElementById('themeBtn'));
document.getElementById('brandIcon').appendChild(svgIcon('chart', 'svg-icon'));
document.getElementById('vaultIcon').appendChild(svgIcon('lock', 'svg-icon-lg'));
const lockBtn = document.getElementById('lockBtn');
lockBtn.appendChild(svgIcon('lock', 'svg-icon'));
renderBottomNav('basira');

const store = new IndexedDBVaultStore();
const sessionCache = new IndexedDBSessionCache();
const vault = new CryptoVault(store, { sessionCache });
const tabSync = createTabSync({
  onEvent: (ev) => { if (ev.type === 'vault-locked' && vault.isUnlocked) lockBtn.click(); }
});

let state = { payload: null, previous: null };
const uiState = {
  view: 'cards', // 'cards' | 'table'
  filter: 'all', // 'all' | 'win' | 'loss' | 'over'
  query: '',
  sortKey: 'mv', // 'sym' | 'mv' | 'pnlPct' | 'weightPct'
  sortDir: -1,   // -1 desc | 1 asc
  expandedSym: null,
  flowWindow: 10
};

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

async function refreshBioUi() {
  const bioUnlockBtn = document.getElementById('bioUnlockBtn');
  try {
    const avail = await isBiometricAvailable();
    const enabled = avail ? await isBiometricEnabled(store) : false;
    if (enabled) {
      clearNode(bioUnlockBtn);
      bioUnlockBtn.append(svgIcon('fingerprint', 'svg-icon-lg'), el('span', '', 'فتح بصيرة بالبصمة'));
      bioUnlockBtn.classList.remove('hidden');
    } else {
      bioUnlockBtn.classList.add('hidden');
    }
  } catch {
    bioUnlockBtn.classList.add('hidden');
  }
}

async function save(payload) {
  try {
    await vault.save(payload);
  } catch (err) {
    if (err.message === 'VAULT_LOCKED') throw new Error('افتح الخزنة من محفظتي مرة واحدة أولاً');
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
    next.data.wlt1 = JSON.stringify(refreshZakatBase(pair.wlt, localToday()));
    next.data.basira_egx_state_v1 = JSON.stringify(pair.basira);
    await save(next);
    state.previous = before;
    renderDashboard(next);
    setStatus('تم الحفظ بنجاح.', 'ok');
  } catch (err) {
    setStatus(`لم يُحفظ: ${err.message}`, 'bad');
  }
}

async function handleRefreshStocks(btn) {
  if (!state.payload) return;
  btn.disabled = true;
  const labelNode = btn.querySelector('span');
  const prev = labelNode ? labelNode.textContent : '';
  if (labelNode) labelNode.textContent = 'جارٍ جلب الأسعار…';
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
        const proxyCfg = safeJson(next?.data?.mb_proxy_cfg_v1) || {};
        const q = await fetchStockQuote(h.sym, { proxyBase: proxyCfg.base || '', proxyToken: proxyCfg.token || '' });
        if (q && q.price > 0) { h.price = q.price; updated++; }
        else failed.push(h.sym);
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
      next.data.wlt1 = JSON.stringify(refreshZakatBase(wlt, localToday()));
    }
    await save(next);
    state.previous = before;
    renderDashboard(next);
    const suffix = failed.length ? ` (تعذّر: ${failed.join('، ')})` : '';
    setStatus(`تم تحديث ${updated} أسهم ومزامنة وعاء الزكاة${suffix}.`, 'ok');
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
    await save(state.previous);
    const restored = state.previous;
    state.previous = null;
    renderDashboard(restored);
    setStatus('تم التراجع عن آخر حفظ.', 'ok');
  } catch (err) {
    setStatus(`تعذّر التراجع: ${err.message}`, 'bad');
  }
}

function buildStockDrawer(item, limitPct, sumMv) {
  const drawer = el('div', 'stock-drawer');
  drawer.addEventListener('click', (e) => e.stopPropagation());

  const capVal = (limitPct / 100) * sumMv;
  const excess = item.mv - capVal;
  const g1 = el('div', 'drawer-grid');
  const s1 = el('div', 'drawer-stat'); s1.append(el('span', '', 'التكلفة الإجمالية'), el('strong', '', fmt(item.cb)));
  const s2 = el('div', 'drawer-stat'); s2.append(el('span', '', 'الربح / الخسارة (EGP)'), el('strong', item.pnl >= 0 ? 'ok' : 'bad', `${item.pnl >= 0 ? '+' : ''}${fmt(item.pnl)}`));
  const s3 = el('div', 'drawer-stat'); s3.append(el('span', '', `سقف التركّز (${limitPct}%)`), el('strong', '', fmt(capVal)));
  const s4 = el('div', 'drawer-stat'); s4.append(
    el('span', '', excess > 0 ? 'مبلغ فوق السقف (لتخفيف التركّز)' : 'متاح قبل السقف'),
    el('strong', excess > 0 ? 'warn' : 'ok', fmt(Math.abs(excess)))
  );
  g1.append(s1, s2, s3, s4);
  drawer.appendChild(g1);

  // What-If Price Simulator
  const simBox = el('div', 'sim-box');
  const lblLine = el('div', 'sim-lbl-line');
  const simPctLbl = el('span', 'sim-val', '0%');
  lblLine.append(el('span', '', 'محاكاة تغيّر سعر السهم (±25%)'), simPctLbl);

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = '-25';
  slider.max = '25';
  slider.step = '1';
  slider.value = '0';
  slider.className = 'sim-slider';

  const resGrid = el('div', 'sim-results');
  const rVal = el('div', 'drawer-stat'); const rValStrong = el('strong', '', fmt(item.mv)); rVal.append(el('span', '', 'القيمة المتوقعة'), rValStrong);
  const rPnl = el('div', 'drawer-stat'); const rPnlStrong = el('strong', item.pnl >= 0 ? 'ok' : 'bad', `${item.pnl >= 0 ? '+' : ''}${fmt(item.pnl)}`); rPnl.append(el('span', '', 'الربح المتوقع'), rPnlStrong);
  resGrid.append(rVal, rPnl);

  slider.addEventListener('input', () => {
    const ch = Number(slider.value);
    simPctLbl.textContent = `${ch > 0 ? '+' : ''}${ch}%`;
    const newPrice = item.price * (1 + ch / 100);
    const newMv = newPrice * item.qty;
    const newPnl = newMv - item.cb;
    rValStrong.textContent = `${fmt(newMv)} (${fmt(newPrice, 2)})`;
    rPnlStrong.textContent = `${newPnl >= 0 ? '+' : ''}${fmt(newPnl)}`;
    rPnlStrong.className = newPnl >= 0 ? 'ok' : 'bad';
  });

  simBox.append(lblLine, slider, resGrid);
  drawer.appendChild(simBox);
  return drawer;
}

function renderHoldingsExplorer(container, enriched, limitPct, sumMv) {
  clearNode(container);
  const hdr = el('h2', '', `المراكز المفتوحة (${enriched.length} أسهم)`);
  hdr.appendChild(el('span', 'topbar-sub', ' اضغط على أي سهم للمحاكاة والتفاصيل'));
  container.appendChild(hdr);

  // Toolbar: search + view toggle + filter chips
  const toolbar = el('div', 'toolbar');
  const row1 = el('div', 'toolbar-row');

  const search = document.createElement('input');
  search.type = 'text';
  search.className = 'search-input';
  search.placeholder = 'ابحث برمز السهم (مثال: AMOC)';
  search.value = uiState.query;
  search.addEventListener('input', () => {
    uiState.query = search.value.trim().toUpperCase();
    renderBody();
  });

  const seg = el('div', 'seg-switch');
  const bCards = el('button', `seg-btn${uiState.view === 'cards' ? ' active' : ''}`, 'بطاقات');
  bCards.type = 'button';
  const bTable = el('button', `seg-btn${uiState.view === 'table' ? ' active' : ''}`, 'جدول تفاعلي');
  bTable.type = 'button';
  bCards.addEventListener('click', () => { uiState.view = 'cards'; bCards.classList.add('active'); bTable.classList.remove('active'); renderBody(); });
  bTable.addEventListener('click', () => { uiState.view = 'table'; bTable.classList.add('active'); bCards.classList.remove('active'); renderBody(); });
  seg.append(bCards, bTable);
  row1.append(search, seg);

  const chipBar = el('div', 'chip-bar');
  const filters = [
    ['all', 'الكل'],
    ['win', 'رابح'],
    ['loss', 'خاسر'],
    ['over', `تركّز >${fmt(limitPct, 0)}%`]
  ];
  filters.forEach(([key, label]) => {
    const btn = el('button', `chip-btn${uiState.filter === key ? ' active' : ''}`, label);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      uiState.filter = key;
      Array.from(chipBar.children).forEach((c) => c.classList.remove('active'));
      btn.classList.add('active');
      renderBody();
    });
    chipBar.appendChild(btn);
  });

  toolbar.append(row1, chipBar);
  const bodyHost = el('div', '');
  container.append(toolbar, bodyHost);

  const renderBody = () => {
    clearNode(bodyHost);
    let rows = enriched.slice();
    if (uiState.query) rows = rows.filter((r) => r.sym.toUpperCase().includes(uiState.query));
    if (uiState.filter === 'win') rows = rows.filter((r) => r.pnlPct >= 0);
    if (uiState.filter === 'loss') rows = rows.filter((r) => r.pnlPct < 0);
    if (uiState.filter === 'over') rows = rows.filter((r) => r.weightPct > limitPct);

    rows.sort((a, b) => {
      const k = uiState.sortKey;
      if (k === 'sym') return a.sym.localeCompare(b.sym) * uiState.sortDir;
      return (Number(a[k]) - Number(b[k])) * uiState.sortDir;
    });

    if (rows.length === 0) {
      bodyHost.appendChild(el('p', 'section-sub', 'لا توجد أسهم مطابقة للفلتر الحالي.'));
      return;
    }

    if (uiState.view === 'table') {
      const wrap = el('div', 'table-wrap');
      const table = document.createElement('table');
      table.className = 'data-table';
      const thead = document.createElement('thead');
      const hrow = document.createElement('tr');
      const cols = [
        ['sym', 'السهم'],
        ['mv', 'القيمة'],
        ['pnlPct', 'الربح %'],
        ['weightPct', 'الوزن %']
      ];
      cols.forEach(([key, label]) => {
        const arrow = uiState.sortKey === key ? (uiState.sortDir > 0 ? ' ▲' : ' ▼') : '';
        const th = el('th', uiState.sortKey === key ? 'sort-active' : '', `${label}${arrow}`);
        th.addEventListener('click', () => {
          if (uiState.sortKey === key) uiState.sortDir *= -1;
          else { uiState.sortKey = key; uiState.sortDir = key === 'sym' ? 1 : -1; }
          renderBody();
        });
        hrow.appendChild(th);
      });
      thead.appendChild(hrow);
      table.appendChild(thead);

      const tbody = document.createElement('tbody');
      rows.forEach((it) => {
        const over = it.weightPct > limitPct;
        const tr = el('tr', `tbl-row${over ? ' tbl-row-warn' : ''}`);
        tr.append(
          el('td', 'stock-sym', it.sym),
          el('td', 'num', fmt(it.mv)),
          el('td', `num ${it.pnlPct >= 0 ? 'ok' : 'bad'}`, `${it.pnlPct >= 0 ? '+' : ''}${fmt(it.pnlPct, 1)}%`),
          el('td', `num ${over ? 'warn' : ''}`, `${fmt(it.weightPct, 1)}%${over ? ' ⚠' : ''}`)
        );
        tr.addEventListener('click', () => {
          uiState.expandedSym = uiState.expandedSym === it.sym ? null : it.sym;
          renderBody();
        });
        tbody.appendChild(tr);

        if (uiState.expandedSym === it.sym) {
          const dtr = document.createElement('tr');
          const td = document.createElement('td');
          td.colSpan = 4;
          td.appendChild(buildStockDrawer(it, limitPct, sumMv));
          dtr.appendChild(td);
          tbody.appendChild(dtr);
        }
      });
      table.appendChild(tbody);
      wrap.appendChild(table);
      bodyHost.appendChild(wrap);
    } else {
      const list = el('div', 'stock-list');
      rows.forEach((it) => {
        const over = it.weightPct > limitPct;
        const card = el('div', `stock-card${over ? ' stock-card-warn' : ''}`);
        const head = el('div', 'stock-head');
        const symWrap = el('div', 'stock-sym-wrap');
        symWrap.append(
          el('span', 'stock-sym', it.sym),
          el('span', `pill ${it.pnlPct >= 0 ? 'pill-ok' : 'pill-bad'}`, `${it.pnlPct >= 0 ? '+' : ''}${fmt(it.pnlPct, 1)}%`)
        );
        if (over) symWrap.appendChild(el('span', 'pill pill-warn', 'تركّز ⚠'));
        head.append(symWrap, el('span', 'stock-mv', fmt(it.mv)));

        const meta = el('div', 'stock-meta');
        const mQty = el('div', '', 'الكمية'); mQty.appendChild(el('strong', '', fmt(it.qty, 0)));
        const mAvg = el('div', '', 'المتوسط'); mAvg.appendChild(el('strong', '', fmt(it.cost, 2)));
        const mPrice = el('div', '', 'السعر'); mPrice.appendChild(el('strong', '', fmt(it.price, 2)));
        meta.append(mQty, mAvg, mPrice);

        card.append(head, meta, renderBarMeter({ percent: it.weightPct, capPercent: limitPct }));
        if (uiState.expandedSym === it.sym) {
          card.appendChild(buildStockDrawer(it, limitPct, sumMv));
        }
        card.addEventListener('click', () => {
          uiState.expandedSym = uiState.expandedSym === it.sym ? null : it.sym;
          renderBody();
        });
        list.appendChild(card);
      });
      bodyHost.appendChild(list);
    }
  };
  renderBody();
}

function renderFlowsSection(container, flowList, hist, wlt) {
  clearNode(container);
  container.appendChild(el('h2', '', 'تدفقات السوق التفاعلية وجودة البيانات'));

  if (flowList.length > 0) {
    const winBar = el('div', 'chip-bar');
    const chartHost = el('div', '');

    const renderWin = () => {
      clearNode(chartHost);
      const count = uiState.flowWindow === 0 ? flowList.length : uiState.flowWindow;
      const flSum = summarizeFlows(flowList, count);
      const slice = flowList.slice().sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, count);
      const latest = slice[0];
      const rCls = el('div', 'row');
      rCls.append(
        el('span', '', `تصنيف آخر جلسة (${latest?.date || '—'})`),
        el('span', 'pill pill-neutral', classifyFlowSession(latest))
      );
      chartHost.appendChild(rCls);
      chartHost.appendChild(el('p', 'section-sub', `صافي آخر ${flSum.count} جلسات (بالمليون جنيه) — اضغط أي عمود يومي للتفاصيل`));
      chartHost.appendChild(renderSessionFlowChart(slice));
      chartHost.appendChild(renderFlowBars(flSum));
    };

    [[5, '5 جلسات'], [10, '10 جلسات'], [20, '20 جلسة'], [0, 'الكل']].forEach(([n, lbl]) => {
      const btn = el('button', `chip-btn${uiState.flowWindow === n ? ' active' : ''}`, lbl);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        uiState.flowWindow = n;
        Array.from(winBar.children).forEach((c) => c.classList.remove('active'));
        btn.classList.add('active');
        renderWin();
      });
      winBar.appendChild(btn);
    });
    container.append(winBar, chartHost);
    renderWin();
  }

  const flowReport = auditFlowsQuality(flowList);
  const histReport = auditHistoricalBarsQuality(hist, wlt.egx?.q || {});
  const r1 = el('div', 'row');
  r1.append(el('span', '', 'تدفقات الجلسات'), el('span', flowReport.healthy ? 'ok' : 'warn', `${flowReport.totalSessions} جلسة · ${flowReport.issuesCount} ملاحظة`));
  container.appendChild(r1);

  const r2 = el('div', 'row');
  r2.append(el('span', '', 'الشموع التاريخية'), el('span', histReport.healthy ? 'ok' : 'warn', `${histReport.totalSymbols} أسهم · ${histReport.issuesCount} ملاحظة`));
  container.appendChild(r2);

  histReport.findings.slice(0, 6).forEach((f) => {
    const r = el('div', 'row');
    r.append(el('span', '', `${f.sym} · ${f.date}`), el('span', f.severity === 'warn' ? 'bad' : 'warn', f.detail));
    container.appendChild(r);
  });
}

function renderDashboard(vaultPayload) {
  const data = vaultPayload?.data || {};
  const wlt = safeJson(data.wlt1) || {};
  const basira = safeJson(data.basira_egx_state_v1) || {};
  const hist = safeJson(data.mf_egx_hist_v1) || {};

  const heroSection = document.getElementById('heroSection');
  const kpiGrid = document.getElementById('kpiGrid');
  const chartsSection = document.getElementById('chartsSection');
  const holdingsPanel = document.getElementById('holdingsPanel');
  const flowsPanel = document.getElementById('flowsPanel');

  clearNode(heroSection);
  clearNode(kpiGrid);
  clearNode(chartsSection);

  const holdings = Array.isArray(basira.holdings) ? basira.holdings : [];
  const limitPct = Number(basira.limitPct || 30);
  const sumMv = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.price || 0), 0);
  const sumCb = holdings.reduce((s, h) => s + Number(h.qty || 0) * Number(h.cost || 0), 0);
  const unreal = sumMv - sumCb;
  const unrealPct = sumCb > 0 ? (unreal / sumCb) * 100 : 0;

  // Hero Card with animated count-up
  const hero = el('div', 'hero-card hero-card-gold');
  const top = el('div', 'hero-top');
  const liveWrap = el('span', 'hero-label');
  liveWrap.append(el('span', 'live-dot'), document.createTextNode(' القيمة السوقية للبورصة'));
  top.append(
    liveWrap,
    el('span', `hero-chip ${unreal >= 0 ? 'hero-chip-ok' : 'hero-chip-bad'}`, `${unreal >= 0 ? '+' : ''}${fmt(unrealPct, 1)}%`)
  );
  const valRow = el('div', 'hero-value');
  const numSpan = el('span', '', fmt(sumMv));
  valRow.append(numSpan, el('span', 'hero-currency', 'EGP'));
  animateCountUp(numSpan, sumMv, { decimals: 2 });

  const chips = el('div', 'hero-chips');
  chips.append(
    el('span', 'hero-chip', `غير محقق: ${unreal >= 0 ? '+' : ''}${fmt(unreal, 0)}`),
    el('span', 'hero-chip', `الكاش: ${fmt(basira.capital?.cash || 0, 2)}`),
    el('span', 'hero-chip hero-chip-gold', `سقف التركّز: ${fmt(limitPct, 0)}%`)
  );

  const actions = el('div', 'hero-actions');
  const refreshBtn = el('button', 'hero-btn hero-btn-solid');
  refreshBtn.type = 'button';
  refreshBtn.id = 'refreshStocksBtn';
  refreshBtn.append(svgIcon('refresh', 'svg-icon-sm'), el('span', '', 'تحديث أسعار الأسهم'));
  refreshBtn.addEventListener('click', () => handleRefreshStocks(refreshBtn));

  const undoBtn = el('button', 'hero-btn');
  undoBtn.type = 'button';
  undoBtn.id = 'undoBtn';
  undoBtn.disabled = !state.previous;
  undoBtn.append(svgIcon('undo', 'svg-icon-sm'), el('span', '', 'تراجع'));
  undoBtn.addEventListener('click', handleUndo);

  actions.append(refreshBtn, undoBtn);
  hero.append(top, valRow, chips, actions);
  heroSection.appendChild(hero);

  // KPIs
  [
    ['التكلفة (CB)', fmt(sumCb), ''],
    ['الأرباح المحققة', fmt(basira.capital?.realized || 0), 'kpi-ok'],
    ['التوزيعات النقدية', fmt(basira.capital?.divs || 0), 'kpi-ok']
  ].forEach(([label, value, cls]) => {
    const box = el('div', `kpi${cls ? ` ${cls}` : ''}`);
    box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
    kpiGrid.appendChild(box);
  });

  // Enriched Holdings
  const enriched = holdings.map((h) => {
    const qty = Number(h.qty || 0);
    const cost = Number(h.cost || 0);
    const price = Number(h.price || 0);
    const mv = qty * price;
    const cb = qty * cost;
    const pnl = mv - cb;
    const pnlPct = cost > 0 ? ((price - cost) / cost) * 100 : 0;
    const weightPct = sumMv > 0 ? (mv / sumMv) * 100 : 0;
    return { sym: h.sym || '—', qty, cost, price, mv, cb, pnl, pnlPct, weightPct };
  });

  // Charts: Interactive Donut + Diverging P&L Bars
  if (enriched.length > 0 && sumMv > 0) {
    chartsSection.className = 'charts-grid charts-grid-2';
    const sortedByMv = enriched.slice().sort((a, b) => b.mv - a.mv);
    const topSegs = sortedByMv.slice(0, 5).map((h) => ({ label: h.sym, value: h.mv }));
    const restVal = sortedByMv.slice(5).reduce((s, h) => s + h.mv, 0);
    if (restVal > 0) topSegs.push({ label: 'أخرى', value: restVal, color: '#64748b' });

    chartsSection.appendChild(renderDonutChart({
      title: 'توزيع المحفظة',
      centerLabel: `${enriched.length} أسهم`,
      centerValue: fmtCompact(sumMv),
      segments: topSegs
    }));
    chartsSection.appendChild(renderPnlDivergingBars(enriched));
  }

  renderHoldingsExplorer(holdingsPanel, enriched, limitPct, sumMv);
  renderFlowsSection(flowsPanel, Array.isArray(basira.flows) ? basira.flows : [], hist, wlt);

  document.getElementById('dashboard').classList.remove('hidden');
  document.getElementById('vaultCard').classList.add('hidden');
  lockBtn.classList.remove('hidden');

  state = { payload: vaultPayload, previous: state.previous };
  renderEntry(document.getElementById('entryPanel'), basira, localToday(), applyChange);
}

async function performUnlock(pass) {
  const payload = await vault.unlock(pass);
  autoLock.start();
  renderDashboard(payload);
  setStatus('تم فتح بصيرة بنجاح.', 'ok');
}

document.getElementById('unlockBtn').addEventListener('click', async () => {
  try { await performUnlock(document.getElementById('passInput').value); }
  catch (err) { setStatus(`تعذّر فتح الخزنة: ${err.message}`, 'bad'); }
});

document.getElementById('bioUnlockBtn').addEventListener('click', async () => {
  try { const pass = await unlockWithBiometric(store); await performUnlock(pass); }
  catch (err) { setStatus(`تعذّر الفتح بالبصمة: ${err.message}`, 'bad'); }
});

lockBtn.addEventListener('click', async () => {
  autoLock.stop();
  state = { payload: null, previous: null };
  clearNode(document.getElementById('entryPanel'));
  await vault.lock();
  tabSync.send('vault-locked');
  ['heroSection', 'kpiGrid', 'chartsSection', 'holdingsPanel', 'flowsPanel'].forEach((id) => clearNode(document.getElementById(id)));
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
      setStatus('تم استئناف جلسة بصيرة تلقائياً.', 'ok');
    }
  } catch {}
})();
