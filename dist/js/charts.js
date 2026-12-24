/* Lightweight, accessible inline SVG chart renderer for CreditSteps.
 * Zero external CDN dependencies (works offline, on file://, and on GitHub Pages).
 * Every chart supports interactive hover/focus tooltips and clean empty states.
 */
(function (root) {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const PALETTE = ['#087F5B', '#103F35', '#0E7490', '#D97706', '#64748B', '#2F9E44', '#C2410C', '#0F766E'];

  const el = (tag, attrs = {}, parent = null) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v !== null && v !== undefined) node.setAttribute(k, String(v));
    }
    if (parent) parent.appendChild(node);
    return node;
  };

  const h = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function bindTooltip(target, getText) {
    const tip = document.getElementById('chart-tooltip');
    if (!tip) return;
    const show = e => {
      const text = getText();
      if (!text) return;
      tip.textContent = text;
      tip.hidden = false;
      const rect = target.getBoundingClientRect();
      const cx = e && Number.isFinite(e.clientX) && e.clientX > 0 ? e.clientX : rect.left + rect.width / 2;
      const cy = e && Number.isFinite(e.clientY) && e.clientY > 0 ? e.clientY : rect.top;
      const tipRect = tip.getBoundingClientRect();
      const left = Math.max(8, Math.min(window.innerWidth - tipRect.width - 8, cx - tipRect.width / 2));
      const top = Math.max(8, cy - tipRect.height - 12);
      tip.style.left = left + 'px';
      tip.style.top = top + 'px';
    };
    const hide = () => { tip.hidden = true; };
    target.setAttribute('tabindex', '0');
    target.addEventListener('pointerenter', show);
    target.addEventListener('pointermove', show);
    target.addEventListener('pointerleave', hide);
    target.addEventListener('focus', show);
    target.addEventListener('blur', hide);
    target.addEventListener('keydown', e => { if (e.key === 'Escape') hide(); });
  }

  function clear(container) {
    container.replaceChildren();
  }

  function emptyState(container, title, subtitle) {
    clear(container);
    const box = h('div', 'empty-state');
    box.append(h('h3', '', title), h('p', '', subtitle));
    container.append(box);
  }

  // 1. Banded Horizontal Utilisation Meter (supports >100% over-limit honestly!)
  function renderUtilisationChart(container, captionEl, { now, projected, paused, balance, after, limit, pay }) {
    clear(container);
    const fmt = root.Credit.formatINR;
    const pct = root.Credit.formatPct;

    if (!limit) {
      emptyState(container, 'No Credit Card Active', 'Credit utilisation is N/A when total credit card limit is ₹0.');
      if (captionEl) captionEl.textContent = 'Add a credit card in Edit Profile to visualise utilisation.';
      return;
    }

    const scaleMax = Math.max(100, Math.ceil((now || 0) / 10) * 10);
    const W = 520;
    const H = 132;
    const padL = 18;
    const padR = 18;
    const trackW = W - padL - padR;
    const xOf = v => padL + (Math.max(0, Math.min(scaleMax, v)) / scaleMax) * trackW;

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Credit utilisation meter: current ${pct(now)}${projected !== null ? ', after payment ' + pct(projected) : ', simulation paused'}.` });
    const titleNode = el('title', {}, svg);
    titleNode.textContent = `Current utilisation ${pct(now)}${projected !== null ? ', projected ' + pct(projected) : ''}`;

    // Educational bands: 0-30 mint, 30-50 soft teal, 50-100 soft amber, >100 soft red
    const bands = [
      { from: 0, to: 30, fill: '#B7EDD1', label: '≤30%' },
      { from: 30, to: 50, fill: '#D8F3DC', label: '30–50%' },
      { from: 50, to: 100, fill: '#FDE68A', label: '50–100%' }
    ];
    if (scaleMax > 100) bands.push({ from: 100, to: scaleMax, fill: '#FECACA', label: '>100%' });

    for (const b of bands) {
      const x1 = xOf(b.from);
      const x2 = xOf(b.to);
      if (x2 > x1) {
        const rect = el('rect', { x: x1, y: 48, width: x2 - x1, height: 26, fill: b.fill, stroke: '#FFFFFF', 'stroke-width': 1.5 }, svg);
        bindTooltip(rect, () => `Educational band ${b.label} (planning guideline, not official CIBIL rule)`);
      }
    }

    // Current balance bar fill overlay (subtle border line)
    const nowX = xOf(now || 0);
    const barFill = now > 100 ? '#DC2626' : now > 50 ? '#D97706' : now > 30 ? '#0E7490' : '#087F5B';
    if (!paused && projected !== null && projected < now) {
      const projX = xOf(projected);
      const remSeg = el('rect', { x: padL, y: 53, width: Math.max(2, projX - padL), height: 16, rx: 4, fill: '#103F35' }, svg);
      bindTooltip(remSeg, () => `After payment: ${fmt(after)} (${pct(projected)})`);
      const redSeg = el('rect', { x: projX, y: 53, width: Math.max(2, nowX - projX), height: 16, rx: 4, fill: '#087F5B', opacity: 0.85 }, svg);
      bindTooltip(redSeg, () => `Planned payment reduces balance by ${fmt(pay)} (${pct(now - projected)} pp)`);
    } else {
      const curSeg = el('rect', { x: padL, y: 53, width: Math.max(2, nowX - padL), height: 16, rx: 4, fill: barFill }, svg);
      bindTooltip(curSeg, () => `Current balance: ${fmt(balance)} (${pct(now)})`);
    }

    // Markers & callout labels
    const drawMarker = (val, color, label, yLabel) => {
      const cx = xOf(val);
      el('line', { x1: cx, y1: 41, x2: cx, y2: 81, stroke: color, 'stroke-width': 2.5, 'stroke-linecap': 'round' }, svg);
      el('circle', { cx, cy: 40, r: 5, fill: color, stroke: '#FFFFFF', 'stroke-width': 1.5 }, svg);
      const anchor = val > scaleMax * 0.82 ? 'end' : val < scaleMax * 0.14 ? 'start' : 'middle';
      const txt = el('text', { x: cx, y: yLabel, 'text-anchor': anchor, fill: color, 'font-size': 12, 'font-weight': 700 }, svg);
      txt.textContent = label;
    };

    if (!paused && projected !== null) {
      drawMarker(projected, '#087F5B', `After: ${pct(projected)}`, 24);
    }
    if (now !== null) {
      drawMarker(now, now > 100 ? '#B91C1C' : '#152D35', `Now: ${pct(now)}`, paused || projected === null ? 24 : 99);
    }

    // Axis ticks
    const ticks = [0, 30, 50, 75, 100];
    if (scaleMax > 100) ticks.push(scaleMax);
    for (const t of ticks) {
      const tx = xOf(t);
      const tickLabel = el('text', { x: tx, y: 120, 'text-anchor': t === 0 ? 'start' : t === scaleMax ? 'end' : 'middle', fill: '#4C636A', 'font-size': 11, 'font-weight': 500 }, svg);
      tickLabel.textContent = t + '%';
    }

    container.append(svg);

    const legend = h('div', 'chart-legend');
    const items = paused
      ? [['#152D35', 'Current utilisation'], ['#FDE68A', '50–100% planning band']]
      : [['#103F35', 'Remaining after payment'], ['#087F5B', 'Planned reduction'], ['#B7EDD1', '≤30% reference band'], ['#FDE68A', '50–100% reference band']];
    if (scaleMax > 100) items.push(['#FECACA', '>100% over-limit']);
    for (const [color, text] of items) {
      const item = h('span', 'legend-item');
      const dot = h('span', 'legend-dot');
      dot.style.background = color;
      item.append(dot, document.createTextNode(text));
      legend.append(item);
    }
    container.append(legend);

    if (captionEl) {
      captionEl.textContent = paused
        ? `Actual ratio: ${fmt(balance)} ÷ ${fmt(limit)} = ${pct(now)}. Extra payment simulation is paused.`
        : `${fmt(balance)} ÷ ${fmt(limit)} = ${pct(now)} now; ${fmt(after)} ÷ ${fmt(limit)} = ${pct(projected)} after paying ${fmt(pay)}.`;
    }
  }

  // 2. Before vs After Payment Grouped Horizontal Bar Chart
  function renderBeforeAfterChart(container, captionEl, { balance, after, bill, statementLeft, pay, paused, limit }) {
    clear(container);
    const fmt = root.Credit.formatINR;

    if (!limit && !balance) {
      emptyState(container, 'No Card Balance to Compare', 'With no active credit card balance, there is nothing to compare before and after payment.');
      if (captionEl) captionEl.textContent = 'Focus stays on timely loan EMIs and periodic report checks.';
      return;
    }

    const rows = [
      { label: 'Total Card Balance', before: balance, after: paused ? balance : after, beforeColor: '#64748B', afterColor: paused ? '#DC2626' : '#087F5B' },
      { label: 'Unpaid Statement', before: bill, after: paused ? bill : statementLeft, beforeColor: '#94A3B8', afterColor: !paused && statementLeft === 0 ? '#087F5B' : '#D97706' }
    ];
    const maxVal = Math.max(1, balance, bill, limit);
    const W = 500;
    const H = 166;
    const barX = 148;
    const barW = 246;

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `Before and after comparison: total balance ${fmt(balance)} to ${fmt(paused ? balance : after)}, unpaid statement ${fmt(bill)} to ${fmt(paused ? bill : statementLeft)}.` });

    rows.forEach((row, idx) => {
      const yBase = 24 + idx * 74;
      const lbl = el('text', { x: 4, y: yBase + 22, fill: '#152D35', 'font-size': 12.5, 'font-weight': 700 }, svg);
      lbl.textContent = row.label;

      // Track & before bar
      el('rect', { x: barX, y: yBase, width: barW, height: 18, rx: 5, fill: '#EDF3F1' }, svg);
      const wBefore = Math.max(row.before > 0 ? 4 : 0, (row.before / maxVal) * barW);
      const bRect = el('rect', { x: barX, y: yBase, width: wBefore, height: 18, rx: 5, fill: row.beforeColor }, svg);
      bindTooltip(bRect, () => `${row.label} (Before): ${fmt(row.before)}`);
      const bTxt = el('text', { x: barX + barW + 10, y: yBase + 13.5, fill: '#4C636A', 'font-size': 11.5, 'font-weight': 600 }, svg);
      bTxt.textContent = 'Now: ' + fmt(row.before);

      // After bar
      el('rect', { x: barX, y: yBase + 26, width: barW, height: 18, rx: 5, fill: '#EDF3F1' }, svg);
      const wAfter = Math.max(row.after > 0 ? 4 : 0, (row.after / maxVal) * barW);
      const aRect = el('rect', { x: barX, y: yBase + 26, width: wAfter, height: 18, rx: 5, fill: row.afterColor }, svg);
      bindTooltip(aRect, () => `${row.label} (${paused ? 'Paused' : 'After'}): ${fmt(row.after)}`);
      const aTxt = el('text', { x: barX + barW + 10, y: yBase + 39.5, fill: '#103F35', 'font-size': 11.5, 'font-weight': 700 }, svg);
      aTxt.textContent = (paused ? 'Paused: ' : 'After: ') + fmt(row.after);
    });

    container.append(svg);

    const legend = h('div', 'chart-legend');
    for (const [color, text] of [['#64748B', 'Before payment'], ['#087F5B', 'After payment (reduced/cleared)'], ['#D97706', 'Remaining statement (interest risk)']]) {
      const item = h('span', 'legend-item');
      const dot = h('span', 'legend-dot');
      dot.style.background = color;
      item.append(dot, document.createTextNode(text));
      legend.append(item);
    }
    container.append(legend);

    if (captionEl) {
      captionEl.textContent = paused
        ? 'Comparison shows current figures unchanged because extra payment planning is paused.'
        : `Applying ${fmt(pay)} reduces balance by ${fmt(pay)} and leaves ${fmt(statementLeft)} on the statement bill.`;
    }
  }

  function renderDonut(container, segments, centerTop, centerBottom, emptyTitle, emptySub) {
    clear(container);
    const fmt = root.Credit.formatINR;
    const positive = segments.filter(s => s.value > 0);
    const total = positive.reduce((s, x) => s + x.value, 0);

    if (!total) {
      emptyState(container, emptyTitle, emptySub);
      return;
    }

    const layout = h('div', 'donut-layout');
    const svg = el('svg', { viewBox: '0 0 180 180', role: 'img', 'aria-label': `${centerBottom}: ${fmt(total)}. ${positive.map(s => `${s.label} ${fmt(s.value)}`).join(', ')}.` });
    const cx = 90;
    const cy = 90;
    const r = 64;
    const strokeW = 24;
    const C = 2 * Math.PI * r;

    el('circle', { cx, cy, r, fill: 'none', stroke: '#EDF3F1', 'stroke-width': strokeW }, svg);

    let offset = 0;
    for (const seg of positive) {
      const frac = seg.value / total;
      const dash = frac * C;
      const arc = el('circle', {
        cx,
        cy,
        r,
        fill: 'none',
        stroke: seg.color,
        'stroke-width': strokeW,
        'stroke-dasharray': `${dash} ${C - dash}`,
        'stroke-dashoffset': -offset,
        transform: `rotate(-90 ${cx} ${cy})`
      }, svg);
      bindTooltip(arc, () => `${seg.label}: ${fmt(seg.value)} (${(frac * 100).toFixed(1)}%)`);
      offset += dash;
    }

    const topTxt = el('text', { x: cx, y: cy - 3, 'text-anchor': 'middle', fill: '#152D35', 'font-size': 15.5, 'font-weight': 750 }, svg);
    topTxt.textContent = centerTop;
    const subTxt = el('text', { x: cx, y: cy + 16, 'text-anchor': 'middle', fill: '#4C636A', 'font-size': 10.5, 'font-weight': 600 }, svg);
    subTxt.textContent = centerBottom;

    const rows = h('div', 'breakdown-rows');
    for (const seg of positive) {
      const row = h('div', 'breakdown-row');
      const left = h('span', 'breakdown-row-label');
      const dot = h('span', 'legend-dot');
      dot.style.background = seg.color;
      left.append(dot, document.createTextNode(seg.label));
      const pctStr = ((seg.value / total) * 100).toFixed(0) + '%';
      row.append(left, h('b', '', `${fmt(seg.value)} · ${pctStr}`));
      rows.append(row);
    }

    layout.append(svg, rows);
    container.append(layout);
  }

  // 3. Monthly Budget Allocation Donut
  function renderBudgetChart(container, captionEl, subEl, norm, sim) {
    const fmt = root.Credit.formatINR;
    const hasIncome = norm.income !== null && norm.income > 0;
    const segments = [];

    if (hasIncome) {
      if (subEl) subEl.textContent = `Out of ${fmt(norm.income)} monthly income`;
      segments.push(
        { label: 'Essential Expenses', value: norm.essentialExpenses || 0, color: '#64748B' },
        { label: 'Emergency Savings', value: norm.emergencySavings || 0, color: '#0E7490' },
        { label: 'Loan EMIs', value: norm.totals.totalEmi, color: '#103F35' },
        { label: 'Planned Card Payment', value: sim.paused ? 0 : sim.pay, color: '#087F5B' },
        { label: 'Spare Cash', value: sim.paused ? Math.max(0, norm.budget - norm.totals.totalEmi) : Math.max(0, sim.spare || 0), color: '#8CE99A' }
      );
      if (norm.incomeShortfall > 0) {
        segments.push({ label: 'Shortfall vs Income', value: norm.incomeShortfall, color: '#DC2626' });
      }
      renderDonut(container, segments, fmt(norm.income), 'Monthly Income', 'No Budget Entered', 'Enter monthly income and expenses in Edit Profile.');
      if (captionEl) {
        captionEl.textContent = sim.paused
          ? `Repayment budget is ${fmt(norm.budget)}. Resolve overdue or ${fmt(sim.gap)} shortfall before extra payments.`
          : `Repayment budget = ${fmt(norm.budget)} (EMI ${fmt(norm.totals.totalEmi)} + Card ${fmt(sim.pay)} + Spare ${fmt(sim.spare)}).`;
      }
    } else {
      if (subEl) subEl.textContent = `Out of ${fmt(norm.budget)} available repayment budget`;
      segments.push(
        { label: 'Loan EMIs', value: norm.totals.totalEmi, color: '#103F35' },
        { label: 'Planned Card Payment', value: sim.paused ? 0 : sim.pay, color: '#087F5B' },
        { label: 'Spare Cash', value: sim.paused ? 0 : Math.max(0, sim.spare || 0), color: '#8CE99A' },
        { label: 'Funding Gap', value: sim.gap || 0, color: '#DC2626' }
      );
      renderDonut(container, segments, fmt(norm.budget), 'Repay Budget', 'No Budget Entered', 'Set your available repayment budget in Edit Profile.');
      if (captionEl) captionEl.textContent = 'Add income, essential expenses, and savings in Edit Profile for a full cash-flow breakdown.';
    }
  }

  // 4. Debt Distribution Across Accounts Donut
  function renderDebtChart(container, captionEl, norm) {
    const fmt = root.Credit.formatINR;
    const segments = [];
    let ci = 0;

    for (const c of norm.cards) {
      if (c.balance > 0) {
        segments.push({ label: `${c.name} (Card)`, value: c.balance, color: PALETTE[ci++ % PALETTE.length] });
      }
    }
    for (const l of norm.loans) {
      if (l.outstanding > 0) {
        segments.push({ label: `${l.name} (Loan)`, value: l.outstanding, color: PALETTE[ci++ % PALETTE.length] });
      }
    }
    // If loan has EMI entered without outstanding principal, note it clearly in caption.
    const total = segments.reduce((s, x) => s + x.value, 0);
    renderDonut(container, segments, fmt(total), 'Total Tracked', 'No Outstanding Debt Tracked', 'Add card balances or loan outstanding amounts in Edit Profile.');
    if (captionEl) {
      const loanCountMissingPrincipal = norm.loans.filter(l => l.emi > 0 && l.outstanding === 0).length;
      captionEl.textContent = loanCountMissingPrincipal > 0
        ? `Card balance: ${fmt(norm.totals.totalBalance)}. Add principal remaining for ${loanCountMissingPrincipal} loan(s) to include them here.`
        : `Card debt: ${fmt(norm.totals.totalBalance)} · Loan balances: ${fmt(norm.totals.totalLoanOutstanding)}.`;
    }
  }

  // 5. Real User-Entered Progress Trend Line Chart
  function renderTrendChart(container, points, { unit, color, label, formatValue }) {
    clear(container);
    if (!points || points.length === 0) {
      emptyState(container, 'No Check-Ins Yet', 'Save your first snapshot to start building a real progress chart.');
      return;
    }

    const W = 500;
    const H = 190;
    const padL = 56;
    const padR = 22;
    const padT = 20;
    const padB = 34;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const vals = points.map(p => p.value);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = maxV - minV || Math.max(10, Math.abs(maxV) * 0.25);
    const yMin = Math.max(0, minV - span * 0.2);
    const yMax = maxV + span * 0.2;

    const xOf = i => (points.length === 1 ? padL + innerW / 2 : padL + (i / (points.length - 1)) * innerW);
    const yOf = v => padT + innerH - ((v - yMin) / Math.max(1, yMax - yMin)) * innerH;

    const svg = el('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${label} trend with ${points.length} user-entered data point${points.length === 1 ? '' : 's'}.` });

    // Gridlines
    for (let i = 0; i <= 3; i++) {
      const val = yMin + ((yMax - yMin) * i) / 3;
      const y = yOf(val);
      el('line', { x1: padL, y1: y, x2: W - padR, y2: y, stroke: '#DCE6E2', 'stroke-width': 1, 'stroke-dasharray': i === 0 ? '' : '3 3' }, svg);
      const t = el('text', { x: padL - 8, y: y + 4, 'text-anchor': 'end', fill: '#4C636A', 'font-size': 10.5 }, svg);
      t.textContent = formatValue(val);
    }

    if (points.length > 1) {
      const lineD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xOf(i)} ${yOf(p.value)}`).join(' ');
      const areaD = `${lineD} L ${xOf(points.length - 1)} ${padT + innerH} L ${xOf(0)} ${padT + innerH} Z`;
      el('path', { d: areaD, fill: color, opacity: 0.12 }, svg);
      el('path', { d: lineD, fill: 'none', stroke: color, 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, svg);
    }

    points.forEach((p, i) => {
      const cx = xOf(i);
      const cy = yOf(p.value);
      const dot = el('circle', { cx, cy, r: 5.5, fill: '#FFFFFF', stroke: color, 'stroke-width': 2.5 }, svg);
      bindTooltip(dot, () => `${p.dateLabel}: ${formatValue(p.value)}${unit ? ' ' + unit : ''}`);
      if (points.length <= 8 || i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 5) === 0) {
        const dt = el('text', { x: cx, y: H - 10, 'text-anchor': 'middle', fill: '#4C636A', 'font-size': 10.5 }, svg);
        dt.textContent = p.dateLabel;
      }
    });

    container.append(svg);
  }

  root.CreditCharts = {
    renderUtilisationChart,
    renderBeforeAfterChart,
    renderBudgetChart,
    renderDebtChart,
    renderTrendChart
  };
})(globalThis);
