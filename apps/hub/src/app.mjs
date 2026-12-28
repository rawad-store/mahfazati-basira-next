// Zero innerHTML, zero inline handlers — pure DOM API rendering (strict CSP compatible)
import { reconcileMahfazatiBasira, computeRealReturn } from '../../../packages/core-ledger/src/index.mjs';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = String(text);
  return node;
}

const kpiGrid = document.getElementById('kpiGrid');
const reconSection = document.getElementById('reconSection');

const rr = computeRealReturn({ nominalPct: 24, inflationPct: 20, fxDepreciationPct: 10, applyZakat: true });
const recon = reconcileMahfazatiBasira({
  mahfazati: { capital: 300000, cash: 40000, realizedProfit: 12000, dividends: 5000, unrealizedProfit: 8000 },
  basira: { capital: 300000, cash: 40000, realizedProfit: 12000, dividends: 5000, unrealizedProfit: 8000 }
});

[
  ['العائد الحقيقي (EGP)', `${rr.realEgpPct}%`],
  ['العائد الحقيقي (USD)', `${rr.realUsdPct}%`],
  ['حالة المطابقة', recon.allMatched ? 'متطابق بالكامل' : `${recon.mismatchCount} فرق`],
  ['حالة CSP', 'صارمة (0 unsafe-inline)']
].forEach(([label, value]) => {
  const box = el('div', 'kpi');
  box.append(el('div', 'kpi-lbl', label), el('div', 'kpi-val', value));
  kpiGrid.appendChild(box);
});

reconSection.appendChild(el('h2', '', 'نتائج المطابقة بين محفظتي وبصيرة'));
recon.rows.forEach((r) => {
  const row = el('div', 'row');
  row.append(
    el('span', '', r.label),
    el('span', r.matched ? 'ok' : 'bad', r.matched ? '✓ متطابق' : `⚠ فرق ${r.diff}`)
  );
  reconSection.appendChild(row);
});
