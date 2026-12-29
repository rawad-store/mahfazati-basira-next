// Pure DOM & SVG UI Kit for Mahfazati & Basira (v2.9.0)
// Strict CSP safe: zero innerHTML, zero inline style attributes, zero eval.

const SVG_NS = 'http://www.w3.org/2000/svg';
const THEME_KEY = 'mb_ui_theme_v1';

export function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

export function clearNode(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

export function fmt(n, d = 2) {
  const val = Number(n);
  if (!Number.isFinite(val)) return '—';
  return val.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function fmtCompact(n) {
  const val = Number(n);
  if (!Number.isFinite(val)) return '—';
  if (Math.abs(val) >= 1_000_000) return `${(val / 1_000_000).toFixed(2)}M`;
  if (Math.abs(val) >= 1_000) return `${(val / 1_000).toFixed(1)}K`;
  return val.toFixed(0);
}

export function animateCountUp(node, target, { decimals = 2, prefix = '', suffix = '', duration = 650 } = {}) {
  if (!node) return;
  const end = Number(target);
  if (!Number.isFinite(end)) {
    node.textContent = '—';
    return;
  }
  const reduce = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || typeof requestAnimationFrame !== 'function') {
    node.textContent = `${prefix}${fmt(end, decimals)}${suffix}`;
    return;
  }
  const start = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = `${prefix}${fmt(end * eased, decimals)}${suffix}`;
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  return node;
}

const ICON_PATHS = {
  home: ['M3 10.5L12 3l9 7.5', 'M5 9.5V20h14V9.5'],
  wallet: ['M3 7a2 2 0 0 1 2-2h14v14H5a2 2 0 0 1-2-2V7z', 'M16 12h2'],
  chart: ['M4 19V5', 'M4 19h16', 'M8 15l3-4 3 2 5-6'],
  spark: ['M12 3l1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2L12 3z'],
  fingerprint: [
    'M12 11a2 2 0 0 1 2 2c0 2-.5 4-1.5 5.5',
    'M8.5 14.5A4 4 0 0 1 12 9a4 4 0 0 1 4 4c0 1.5-.3 3-.9 4.2',
    'M6 12a6 6 0 0 1 12 0c0 2.5-.6 4.7-1.6 6.5',
    'M9 18.5c.7-1.2 1.1-2.6 1.2-4.1',
    'M4.5 9.5A8 8 0 0 1 19.5 9.5'
  ],
  lock: ['M6 11h12v10H6z', 'M8 11V8a4 4 0 0 1 8 0v3'],
  shield: ['M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z', 'M9 12l2 2 4-4'],
  refresh: ['M20 11a8 8 0 1 0-2.3 5.7', 'M20 4v7h-7'],
  download: ['M12 4v11', 'M7 10l5 5 5-5', 'M4 20h16'],
  undo: ['M9 14L4 9l5-5', 'M4 9h10a5 5 0 0 1 0 10h-2'],
  sun: ['M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M12 2v2', 'M12 20v2', 'M4.9 4.9l1.4 1.4', 'M17.7 17.7l1.4 1.4', 'M2 12h2', 'M20 12h2', 'M4.9 19.1l1.4-1.4', 'M17.7 6.3l1.4-1.4'],
  moon: ['M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z']
};

export function svgIcon(name, className = 'svg-icon') {
  const svg = svgEl('svg', {
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    class: className
  });
  const paths = ICON_PATHS[name] || ICON_PATHS.shield;
  for (const d of paths) svg.appendChild(svgEl('path', { d }));
  return svg;
}

export function initTheme() {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    const preferDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    const theme = saved === 'dark' || saved === 'light' ? saved : (preferDark ? 'dark' : 'light');
    document.documentElement.setAttribute('data-theme', theme);
    return theme;
  } catch {
    return 'light';
  }
}

export function attachThemeToggle(btn) {
  if (!btn) return;
  const syncIcon = () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    clearNode(btn);
    btn.appendChild(svgIcon(isDark ? 'sun' : 'moon', 'svg-icon'));
    btn.setAttribute('aria-label', isDark ? 'تفعيل الوضع الفاتح' : 'تفعيل الوضع الداكن');
  };
  syncIcon();
  btn.addEventListener('click', () => {
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const next = isDark ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
    syncIcon();
  });
}

export function renderBottomNav(activeKey) {
  const existing = document.getElementById('mbBottomNav');
  if (existing) existing.remove();

  const nav = el('nav', 'bottom-nav');
  nav.id = 'mbBottomNav';
  nav.setAttribute('aria-label', 'التنقل الرئيسي');

  const inner = el('div', 'bottom-nav-inner');
  const items = [
    ['hub', 'البوابة', 'home', '../hub/index.html'],
    ['mahfazati', 'محفظتي', 'wallet', '../mahfazati/index.html'],
    ['basira', 'بصيرة', 'chart', '../basira/index.html'],
    ['daily', 'اليومي', 'spark', '../daily/index.html']
  ];
  for (const [key, label, icon, href] of items) {
    const a = el('a', `bnav-item${key === activeKey ? ' active' : ''}`);
    a.href = href;
    if (key === activeKey) a.setAttribute('aria-current', 'page');
    a.append(svgIcon(icon, 'svg-icon'), el('span', '', label));
    inner.appendChild(a);
  }
  nav.appendChild(inner);
  document.body.appendChild(nav);
}

const CHART_PALETTE = ['#0f766e', '#d97706', '#2563eb', '#7c3aed', '#059669', '#db2777', '#0891b2', '#64748b'];

/** Interactive Donut Chart — tap any slice or legend row to highlight & inspect. */
export function renderDonutChart({ title, segments, centerLabel, centerValue }) {
  const card = el('div', 'chart-card');
  if (title) {
    const hdr = el('h3', 'chart-title', title);
    hdr.appendChild(el('span', 'topbar-sub', ' اضغط على أي جزء للتفاصيل'));
    card.appendChild(hdr);
  }

  const valid = segments.filter((s) => Number(s.value) > 0);
  const total = valid.reduce((sum, s) => sum + Number(s.value), 0);
  if (total <= 0) {
    card.appendChild(el('p', 'section-sub', 'لا توجد بيانات كافية للرسم بعد.'));
    return card;
  }

  const wrap = el('div', 'donut-wrap');
  const r = 56;
  const c = 2 * Math.PI * r;
  const svg = svgEl('svg', { viewBox: '0 0 156 156', class: 'donut-svg', role: 'img', 'aria-label': title || 'توزيع' });
  svg.appendChild(svgEl('circle', {
    cx: 78, cy: 78, r,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-opacity': '0.1',
    'stroke-width': '18'
  }));

  const defaultVal = centerValue || fmtCompact(total);
  const defaultLbl = centerLabel || 'الإجمالي';
  const valText = svgEl('text', { x: 78, y: 74, 'text-anchor': 'middle', class: 'donut-center-val' });
  valText.textContent = defaultVal;
  const lblText = svgEl('text', { x: 78, y: 92, 'text-anchor': 'middle', class: 'donut-center-lbl' });
  lblText.textContent = defaultLbl;

  const slices = [];
  const legendItems = [];
  let activeIdx = -1;

  const applyActive = (idx) => {
    activeIdx = activeIdx === idx ? -1 : idx;
    slices.forEach((sl, i) => {
      sl.classList.toggle('is-active', i === activeIdx);
      sl.classList.toggle('is-dim', activeIdx !== -1 && i !== activeIdx);
    });
    legendItems.forEach((li, i) => {
      li.classList.toggle('is-active', i === activeIdx);
    });
    if (activeIdx === -1) {
      valText.textContent = defaultVal;
      lblText.textContent = defaultLbl;
    } else {
      const seg = valid[activeIdx];
      const pct = ((Number(seg.value) / total) * 100).toFixed(1);
      valText.textContent = fmtCompact(seg.value);
      lblText.textContent = `${seg.label} (${pct}%)`;
    }
  };

  let offset = 0;
  const legend = el('div', 'legend');
  valid.forEach((seg, idx) => {
    const color = seg.color || CHART_PALETTE[idx % CHART_PALETTE.length];
    const frac = Number(seg.value) / total;
    const len = Math.max(0, frac * c);
    const slice = svgEl('circle', {
      cx: 78, cy: 78, r,
      fill: 'none',
      stroke: color,
      'stroke-width': '18',
      'stroke-dasharray': `${len.toFixed(2)} ${(c - len).toFixed(2)}`,
      'stroke-dashoffset': (-offset).toFixed(2),
      transform: 'rotate(-90 78 78)',
      class: 'donut-slice'
    });
    slice.addEventListener('click', () => applyActive(idx));
    slices.push(slice);
    svg.appendChild(slice);
    offset += len;

    const item = el('div', 'legend-item');
    const left = el('div', 'legend-left');
    const dot = svgEl('svg', { viewBox: '0 0 10 10', class: 'legend-dot' });
    dot.appendChild(svgEl('rect', { x: 0, y: 0, width: 10, height: 10, rx: 3, fill: color }));
    left.append(dot, el('span', 'legend-name', seg.label));
    item.append(left, el('span', 'legend-pct', `${(frac * 100).toFixed(1)}%`));
    item.addEventListener('click', () => applyActive(idx));
    legendItems.push(item);
    legend.appendChild(item);
  });

  svg.append(valText, lblText);
  wrap.append(svg, legend);
  card.appendChild(wrap);
  return card;
}

export function renderProgressRing({ title, percent, mainText, subText, color = '#10b981' }) {
  const card = el('div', 'chart-card');
  if (title) card.appendChild(el('h3', 'chart-title', title));
  const clamped = Math.max(0, Math.min(100, Number(percent) || 0));

  const r = 48;
  const c = 2 * Math.PI * r;
  const len = (clamped / 100) * c;

  const wrap = el('div', 'ring-wrap');
  const svg = svgEl('svg', { viewBox: '0 0 132 132', class: 'ring-svg', role: 'img', 'aria-label': title || 'نسبة الإنجاز' });
  svg.appendChild(svgEl('circle', {
    cx: 66, cy: 66, r,
    fill: 'none',
    stroke: 'currentColor',
    'stroke-opacity': '0.1',
    'stroke-width': '13'
  }));
  svg.appendChild(svgEl('circle', {
    cx: 66, cy: 66, r,
    fill: 'none',
    stroke: color,
    'stroke-width': '13',
    'stroke-linecap': 'round',
    'stroke-dasharray': `${len.toFixed(2)} ${(c - len).toFixed(2)}`,
    transform: 'rotate(-90 66 66)',
    class: 'ring-progress-arc'
  }));

  const txt = svgEl('text', { x: 66, y: 71, 'text-anchor': 'middle', class: 'donut-center-val' });
  txt.textContent = `${clamped.toFixed(0)}%`;
  svg.appendChild(txt);

  const meta = el('div', 'ring-meta');
  if (mainText) meta.appendChild(el('div', 'ring-main', mainText));
  if (subText) meta.appendChild(el('div', 'ring-sub', subText));

  wrap.append(svg, meta);
  card.appendChild(wrap);
  return card;
}

export function renderBarMeter({ percent, capPercent = 30 }) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const cap = Math.max(1, Math.min(100, Number(capPercent) || 30));
  const over = pct > cap;
  const widthPct = Math.min(100, (pct / Math.max(cap * 1.5, 45)) * 100);
  const capX = Math.min(98, (cap / Math.max(cap * 1.5, 45)) * 100);

  const row = el('div', 'meter-row');
  const svg = svgEl('svg', { viewBox: '0 0 100 8', preserveAspectRatio: 'none', class: 'meter-svg' });
  svg.appendChild(svgEl('rect', { x: 0, y: 1, width: 100, height: 6, rx: 3, fill: 'currentColor', 'fill-opacity': '0.12' }));
  svg.appendChild(svgEl('rect', {
    x: 0, y: 1,
    width: widthPct.toFixed(2),
    height: 6, rx: 3,
    fill: over ? '#d97706' : '#0f766e'
  }));
  svg.appendChild(svgEl('line', {
    x1: capX.toFixed(2), y1: 0,
    x2: capX.toFixed(2), y2: 8,
    stroke: '#dc2626',
    'stroke-width': '1.2'
  }));

  row.append(svg, el('span', 'meter-lbl', `${pct.toFixed(1)}%${over ? ' ⚠' : ''}`));
  return row;
}

export function renderFlowBars(summary) {
  const rows = [
    ['أجانب', Number(summary.fo || 0)],
    ['مؤسسات', Number(summary.inst || 0)],
    ['مصريون', Number(summary.eg || 0)],
    ['عرب', Number(summary.ar || 0)],
    ['أفراد', Number(summary.ind || 0)]
  ];
  const maxAbs = Math.max(1, ...rows.map(([, v]) => Math.abs(v)));
  const box = el('div', 'flow-chart');

  for (const [label, val] of rows) {
    const r = el('div', 'flow-row');
    r.appendChild(el('span', 'flow-lbl', label));

    const svg = svgEl('svg', { viewBox: '0 0 100 12', preserveAspectRatio: 'none', class: 'flow-bar-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 2, width: 100, height: 8, rx: 4, fill: 'currentColor', 'fill-opacity': '0.08' }));
    svg.appendChild(svgEl('line', { x1: 50, y1: 0, x2: 50, y2: 12, stroke: 'currentColor', 'stroke-opacity': '0.28', 'stroke-width': '0.8' }));
    const halfW = (Math.abs(val) / maxAbs) * 48;
    const x = val >= 0 ? 50 : 50 - halfW;
    svg.appendChild(svgEl('rect', {
      x: x.toFixed(2), y: 2,
      width: Math.max(1.5, halfW).toFixed(2),
      height: 8, rx: 3,
      fill: val >= 0 ? '#10b981' : '#ef4444'
    }));

    r.appendChild(svg);
    r.appendChild(el('span', `flow-val ${val >= 0 ? 'ok' : 'bad'}`, `${val >= 0 ? '+' : ''}${fmt(val, 1)}`));
    box.appendChild(r);
  }
  return box;
}

/** Diverging horizontal bar chart comparing every holding's Unrealized P&L %. */
export function renderPnlDivergingBars(holdings) {
  const card = el('div', 'chart-card');
  card.appendChild(el('h3', 'chart-title', 'أداء الأسهم (الربح / الخسارة %)'));
  const items = holdings
    .map((h) => {
      const cost = Number(h.cost || 0);
      const price = Number(h.price || 0);
      const pct = cost > 0 ? ((price - cost) / cost) * 100 : 0;
      return { sym: h.sym || '—', pct };
    })
    .sort((a, b) => b.pct - a.pct);

  const maxAbs = Math.max(10, ...items.map((x) => Math.abs(x.pct)));
  const box = el('div', 'flow-chart');
  for (const it of items) {
    const r = el('div', 'flow-row');
    r.appendChild(el('span', 'flow-lbl', it.sym));

    const svg = svgEl('svg', { viewBox: '0 0 100 12', preserveAspectRatio: 'none', class: 'flow-bar-svg' });
    svg.appendChild(svgEl('rect', { x: 0, y: 2, width: 100, height: 8, rx: 4, fill: 'currentColor', 'fill-opacity': '0.08' }));
    svg.appendChild(svgEl('line', { x1: 50, y1: 0, x2: 50, y2: 12, stroke: 'currentColor', 'stroke-opacity': '0.28', 'stroke-width': '0.8' }));
    const halfW = (Math.abs(it.pct) / maxAbs) * 48;
    const x = it.pct >= 0 ? 50 : 50 - halfW;
    svg.appendChild(svgEl('rect', {
      x: x.toFixed(2), y: 2,
      width: Math.max(1.5, halfW).toFixed(2),
      height: 8, rx: 3,
      fill: it.pct >= 0 ? '#10b981' : '#ef4444'
    }));

    r.appendChild(svg);
    r.appendChild(el('span', `flow-val ${it.pct >= 0 ? 'ok' : 'bad'}`, `${it.pct >= 0 ? '+' : ''}${fmt(it.pct, 1)}%`));
    box.appendChild(r);
  }
  card.appendChild(box);
  return card;
}

/** Interactive session-by-session bar chart for institutional net flows. */
export function renderSessionFlowChart(sessions) {
  const wrap = el('div', '');
  const list = sessions.slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  if (!list.length) return wrap;

  const readout = el('div', 'session-readout');
  const showSession = (s) => {
    clearNode(readout);
    if (!s) return;
    const inst = Number(s.inst ?? 0);
    const fo = Number(s.fo ?? 0);
    readout.append(
      el('span', '', `جلسة ${s.date || '—'}`),
      el('span', inst >= 0 ? 'ok' : 'bad', `مؤسسات: ${inst >= 0 ? '+' : ''}${fmt(inst, 1)} م`),
      el('span', fo >= 0 ? 'ok' : 'bad', `أجانب: ${fo >= 0 ? '+' : ''}${fmt(fo, 1)} م`)
    );
  };
  showSession(list[list.length - 1]);

  const maxAbs = Math.max(1, ...list.map((s) => Math.abs(Number(s.inst ?? 0))));
  const w = Math.max(240, list.length * 14);
  const svg = svgEl('svg', { viewBox: `0 0 ${w} 100`, class: 'session-svg', role: 'img', 'aria-label': 'تدفقات المؤسسات يومياً' });
  svg.appendChild(svgEl('line', { x1: 0, y1: 50, x2: w, y2: 50, stroke: 'currentColor', 'stroke-opacity': '0.25', 'stroke-width': '1' }));

  const barW = Math.max(4, (w / list.length) * 0.68);
  const gap = w / list.length;
  list.forEach((s, i) => {
    const val = Number(s.inst ?? 0);
    const h = Math.max(3, (Math.abs(val) / maxAbs) * 44);
    const y = val >= 0 ? 50 - h : 50;
    const rect = svgEl('rect', {
      x: (i * gap + (gap - barW) / 2).toFixed(1),
      y: y.toFixed(1),
      width: barW.toFixed(1),
      height: h.toFixed(1),
      rx: 2,
      fill: val >= 0 ? '#10b981' : '#ef4444',
      class: 'session-bar'
    });
    rect.addEventListener('click', () => showSession(s));
    svg.appendChild(rect);
  });

  wrap.append(svg, readout);
  return wrap;
}
