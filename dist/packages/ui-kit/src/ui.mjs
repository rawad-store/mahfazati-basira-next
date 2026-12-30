import { APP_VERSION } from './version.mjs';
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
  moon: ['M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z'],
  in: ['M12 4v11', 'M7 10l5 5 5-5', 'M4 20h16'],
  out: ['M12 20V9', 'M7 14l5-5 5 5', 'M4 4h16'],
  check: ['M20 6L9 17l-5-5'],
  printer: ['M7 8V4h10v4', 'M6 8h12a2 2 0 0 1 2 2v6h-4v4H8v-4H4v-6a2 2 0 0 1 2-2z']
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
  try { if (typeof document !== 'undefined') setTimeout(() => installScrollTopButton(), 0); } catch (_) {}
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

  // Subtle consistent version pill in every app topbar (skip hub which renders it in the hero card)
  if (activeKey !== 'hub') {
    const actions = document.querySelector('.topbar-actions');
    if (actions && !document.getElementById('mbTopVerPill')) {
      const vp = el('span', 'mb-top-ver', APP_VERSION);
      vp.id = 'mbTopVerPill';
      vp.title = 'إصدار التطبيق الحالي';
      actions.prepend(vp);
    }
  }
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

  const lbl = el('span', 'meter-lbl', `${pct.toFixed(1)}%`);
  if (over) { lbl.setAttribute('aria-label', 'تجاوز الحد'); lbl.classList.add('over'); }
  row.append(svg, lbl);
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

// === v3.1.0 Modern Executive UX Kit (pure DOM, zero innerHTML) ===

export function showToast(message, tone = 'info', duration = 3200) {
  let host = document.getElementById('mbToastHost');
  if (!host) {
    host = el('div', 'mb-toast-host');
    host.id = 'mbToastHost';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  const item = el('div', `mb-toast mb-toast-${tone}`, String(message || ''));
  host.appendChild(item);
  requestAnimationFrame(() => item.classList.add('is-visible'));
  setTimeout(() => {
    item.classList.remove('is-visible');
    setTimeout(() => item.remove(), 260);
  }, duration);
}

export function installScrollTopButton() {
  if (typeof document === 'undefined' || document.getElementById('mbScrollTopBtn')) return;

  // Thin top reading progress bar
  const bar = el('div', 'mb-read-progress');
  bar.id = 'mbReadProgress';
  const barFill = el('div', 'mb-read-progress-fill');
  bar.appendChild(barFill);
  document.body.appendChild(bar);

  // Floating scroll-to-top button with SVG circular progress ring
  const btn = el('button', 'mb-scroll-top');
  btn.id = 'mbScrollTopBtn';
  btn.type = 'button';
  btn.setAttribute('aria-label', 'العودة إلى أعلى الصفحة');
  btn.title = 'العودة إلى أعلى الصفحة';

  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 44 44');
  svg.setAttribute('class', 'mb-scroll-ring');
  svg.setAttribute('aria-hidden', 'true');

  const r = 19;
  const circ = 2 * Math.PI * r;
  const track = document.createElementNS(ns, 'circle');
  track.setAttribute('cx', '22'); track.setAttribute('cy', '22'); track.setAttribute('r', String(r));
  track.setAttribute('class', 'mb-ring-track');

  const prog = document.createElementNS(ns, 'circle');
  prog.setAttribute('cx', '22'); prog.setAttribute('cy', '22'); prog.setAttribute('r', String(r));
  prog.setAttribute('class', 'mb-ring-prog');
  prog.setAttribute('stroke-dasharray', String(circ));
  prog.setAttribute('stroke-dashoffset', String(circ));

  const arrow = document.createElementNS(ns, 'path');
  arrow.setAttribute('d', 'M22 29V15M15.5 21.5L22 15l6.5 6.5');
  arrow.setAttribute('class', 'mb-ring-arrow');

  svg.append(track, prog, arrow);
  btn.appendChild(svg);
  document.body.appendChild(btn);

  let ticking = false;
  const update = () => {
    ticking = false;
    const scrollTop = window.scrollY || document.documentElement.scrollTop || 0;
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    const ratio = Math.min(1, Math.max(0, scrollTop / maxScroll));
    prog.setAttribute('stroke-dashoffset', String(circ * (1 - ratio)));
    barFill.style.transform = `scaleX(${ratio.toFixed(4)})`;
    btn.classList.toggle('is-shown', scrollTop > 220);
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  btn.addEventListener('click', () => {
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });
  update();
}

export function renderInteractiveTable({ title = '', columns = [], rows = [], searchPlaceholder = 'بحث سريع...', emptyText = 'لا توجد بيانات مطابقة', exportName = '' } = {}) {
  const wrap = el('section', 'mb-itbl-card');
  const hdr = el('div', 'mb-itbl-hdr');
  if (title) hdr.appendChild(el('h3', 'mb-itbl-ttl', title));

  const controls = el('div', 'mb-itbl-controls');
  const search = el('input', 'mb-itbl-search');
  search.type = 'search';
  search.placeholder = searchPlaceholder;
  search.setAttribute('aria-label', searchPlaceholder);
  controls.appendChild(search);

  let sortCol = null;
  let sortDir = -1; // -1 desc, 1 asc

  const getFiltered = () => {
    const q = (search.value || '').trim().toLowerCase();
    let list = rows.filter((row) => !q || columns.some((c) => String(row[c.key] ?? '').toLowerCase().includes(q)));
    if (sortCol) {
      list = [...list].sort((a, b) => {
        const va = a[sortCol];
        const vb = b[sortCol];
        if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * sortDir;
        return String(va ?? '').localeCompare(String(vb ?? ''), 'ar') * sortDir;
      });
    }
    return list;
  };

  if (exportName) {
    const csvBtn = el('button', 'btn btn-sec mb-itbl-exp', 'CSV');
    csvBtn.prepend(svgIcon('download', 'svg-icon btn-ico'));
    csvBtn.type = 'button';
    csvBtn.addEventListener('click', () => {
      const esc = (v) => {
        const s = String(v ?? '');
        return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
      };
      const lines = [columns.map((c) => esc(c.label)).join(',')];
      getFiltered().forEach((r) => lines.push(columns.map((c) => esc(r[c.key])).join(',')));
      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = exportName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      showToast('تم تصدير الجدول محلياً (CSV)', 'ok');
    });
    controls.appendChild(csvBtn);
  }
  hdr.appendChild(controls);
  wrap.appendChild(hdr);

  const scroller = el('div', 'mb-itbl-scroll');
  const table = el('table', 'mb-itbl');
  const thead = el('thead');
  const hr = el('tr');
  const thRefs = [];
  columns.forEach((col) => {
    const th = el('th', col.numeric ? 'num' : '');
    const btn = el('button', 'mb-itbl-sort', col.label);
    btn.type = 'button';
    const arrow = el('span', 'mb-sort-ind', ' ↕');
    btn.appendChild(arrow);
    btn.addEventListener('click', () => {
      if (sortCol === col.key) sortDir *= -1;
      else { sortCol = col.key; sortDir = col.numeric ? -1 : 1; }
      thRefs.forEach(({ key, arrowEl }) => {
        arrowEl.textContent = key === sortCol ? (sortDir === 1 ? ' ▲' : ' ▼') : ' ↕';
      });
      drawBody();
    });
    thRefs.push({ key: col.key, arrowEl: arrow });
    th.appendChild(btn);
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = el('tbody');
  table.appendChild(tbody);
  scroller.appendChild(table);
  wrap.appendChild(scroller);

  const drawBody = () => {
    clearNode(tbody);
    const list = getFiltered();
    if (!list.length) {
      const tr = el('tr');
      const td = el('td', 'mb-itbl-empty', emptyText);
      td.colSpan = Math.max(1, columns.length);
      tr.appendChild(td);
      tbody.appendChild(tr);
      return;
    }
    list.forEach((row) => {
      const tr = el('tr');
      columns.forEach((col) => {
        const val = row[col.key];
        const td = el('td', col.numeric ? 'num' : '');
        if (typeof col.render === 'function') {
          const out = col.render(val, row);
          if (out instanceof Node) td.appendChild(out);
          else td.textContent = String(out ?? '');
        } else {
          td.textContent = String(val ?? '—');
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  };
  search.addEventListener('input', drawBody);
  drawBody();
  return wrap;
}

export function renderSparkTrendChart({ title = '', points = [], color = '#0d9488' } = {}) {
  const card = el('div', 'mb-spark-card');
  if (title) card.appendChild(el('div', 'mb-spark-ttl', title));
  if (!points.length) {
    card.appendChild(el('p', 'sub', 'لا توجد نقاط كافية للرسم'));
    return card;
  }
  const readOut = el('div', 'mb-spark-readout', `آخر نقطة: ${points[points.length - 1].label} — ${fmt(points[points.length - 1].value)}`);
  const ns = 'http://www.w3.org/2000/svg';
  const w = 320, h = 92, pad = 8;
  const vals = points.map((p) => Number(p.value) || 0);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = Math.max(1e-6, max - min);
  const xAt = (i) => pad + (points.length === 1 ? (w - pad * 2) / 2 : (i / (points.length - 1)) * (w - pad * 2));
  const yAt = (v) => h - pad - ((v - min) / span) * (h - pad * 2);

  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  svg.setAttribute('class', 'mb-spark-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', title || 'مخطط الاتجاه');

  const dLine = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(p.value).toFixed(1)}`).join(' ');
  const dArea = `${dLine} L${xAt(points.length - 1).toFixed(1)},${h - pad} L${xAt(0).toFixed(1)},${h - pad} Z`;

  const area = document.createElementNS(ns, 'path');
  area.setAttribute('d', dArea);
  area.setAttribute('fill', color);
  area.setAttribute('fill-opacity', '0.14');

  const line = document.createElementNS(ns, 'path');
  line.setAttribute('d', dLine);
  line.setAttribute('fill', 'none');
  line.setAttribute('stroke', color);
  line.setAttribute('stroke-width', '2.5');
  line.setAttribute('stroke-linecap', 'round');
  line.setAttribute('stroke-linejoin', 'round');

  svg.append(area, line);
  points.forEach((p, i) => {
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', xAt(i).toFixed(1));
    dot.setAttribute('cy', yAt(p.value).toFixed(1));
    dot.setAttribute('r', i === points.length - 1 ? '4' : '3');
    dot.setAttribute('fill', color);
    dot.setAttribute('class', 'mb-spark-dot');
    dot.setAttribute('tabindex', '0');
    const show = () => { readOut.textContent = `${p.label}: ${fmt(p.value)}`; };
    dot.addEventListener('mouseenter', show);
    dot.addEventListener('focus', show);
    dot.addEventListener('click', show);
    svg.appendChild(dot);
  });

  card.append(readOut, svg);
  return card;
}

export function renderSectionJumpBar(items = []) {
  const nav = el('nav', 'mb-jump-bar');
  nav.setAttribute('aria-label', 'التنقل السريع بين الأقسام');
  items.forEach(({ id, label }) => {
    const b = el('button', 'mb-jump-pill', label);
    b.type = 'button';
    b.addEventListener('click', () => {
      const target = document.getElementById(id);
      if (!target) return;
      const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    });
    nav.appendChild(b);
  });
  return nav;
}
