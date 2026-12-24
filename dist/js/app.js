/* CreditSteps Main Application Controller
 * Pure vanilla JavaScript — no frameworks, no external dependencies, no inline scripts.
 * Uses Credit (docs/engine.js), CreditStorage, CreditCharts, and CreditAssistant.
 */
(function () {
  'use strict';

  const C = globalThis.Credit;
  const S = globalThis.CreditStorage;
  const Charts = globalThis.CreditCharts;
  const Asst = globalThis.CreditAssistant;

  const VIEW_TITLES = {
    overview: 'Overview Dashboard | CreditSteps',
    analysis: 'Credit Health Analysis | CreditSteps',
    simulator: 'Payment Simulator | CreditSteps',
    planner: 'Repayment Planner | CreditSteps',
    roadmap: 'Improvement Roadmap | CreditSteps',
    progress: 'Progress Tracker | CreditSteps',
    education: 'Credit Education | CreditSteps',
    settings: 'Settings | CreditSteps'
  };

  const PRIORITY_META = {
    urgent: { label: 'Urgent', badge: 'badge-urgent' },
    attention: { label: 'Needs attention', badge: 'badge-attention' },
    on_track: { label: 'On track', badge: 'badge-success' },
    informational: { label: 'Informational', badge: 'badge-info' }
  };

  // Application state (default strictly in-memory)
  const state = {
    view: 'overview',
    sampleKey: 'base',
    profile: C.cloneSample('base'),
    paymentOverride: undefined,
    targetPct: 30,
    strategy: 'avalanche',
    analysisFilter: 'all',
    roadmapFilter: 'all',
    ticks: {},
    snapshots: [],
    lang: 'en',
    chatHistory: [],
    drawerOpen: false
  };

  // Working draft while Edit Financial Profile dialog is open
  let modalDraft = null;
  let toastTimer = null;

  const $ = id => document.getElementById(id);
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const setText = (id, text) => { const n = $(id); if (n) n.textContent = text; };

  function formatDueDate(offsetDays) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    if (offsetDays === 0) return 'Today';
    if (offsetDays === 1) return 'Tomorrow';
    return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  }

  function todayIso() {
    const d = new Date();
    return [
      d.getFullYear(),
      String(d.getMonth() + 1).padStart(2, '0'),
      String(d.getDate()).padStart(2, '0')
    ].join('-');
  }

  function announce(msg) {
    const box = $('live-status');
    if (!box) return;
    box.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.textContent = ''; }, 3600);
  }

  function syncRangeCss(input) {
    if (!input) return;
    const min = Number(input.min || 0);
    const max = Number(input.max || 100);
    const val = Number(input.value || 0);
    const pct = max > min ? Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100)) : 0;
    input.style.setProperty('--attr-min', String(min));
    input.style.setProperty('--attr-max', String(max));
    input.style.setProperty('--control-value', String(val));
    input.style.setProperty('--slider-progress', pct.toFixed(2) + '%');
  }

  function persistIfAllowed() {
    if (S.hasConsent()) S.saveAll(state);
    updateStorageIndicators();
  }

  function computeAll() {
    const norm = C.normalizeProfile(state.profile);
    const basePlan = C.plan(norm.flat);
    if (basePlan.paused) {
      state.paymentOverride = undefined;
    } else if (state.paymentOverride !== undefined) {
      if (!Number.isSafeInteger(state.paymentOverride) || state.paymentOverride < basePlan.floor || state.paymentOverride > basePlan.cap) {
        state.paymentOverride = basePlan.cap;
      }
    }
    const payment = state.paymentOverride === undefined ? basePlan.cap : state.paymentOverride;
    const sim = C.simulatePayment(norm, payment, state.targetPct);
    const mc = C.planMultiCard(norm, state.strategy, payment);
    const analysis = C.analyseProfile(norm, payment);
    const roadmap = C.buildRoadmap(norm, payment, state.strategy);
    return { norm, payment, sim, mc, analysis, roadmap };
  }

  function getRoadmapStats(roadmap) {
    const total = roadmap.items.length;
    const done = roadmap.items.filter(item => Boolean(state.ticks[item.id])).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return { total, done, pct };
  }

  function setPriorityBadge(node, priority) {
    const meta = PRIORITY_META[priority] || PRIORITY_META.informational;
    node.textContent = meta.label;
    node.className = 'badge ' + meta.badge;
  }

  function makeBadge(priority, overrideText) {
    const meta = PRIORITY_META[priority] || PRIORITY_META.informational;
    return el('span', 'badge ' + meta.badge, overrideText || meta.label);
  }

  /* ---------- NAVIGATION ---------- */
  function switchView(viewId, moveFocus = true) {
    if (!Object.hasOwn(VIEW_TITLES, viewId)) return;
    state.view = viewId;
    document.title = VIEW_TITLES[viewId];

    document.querySelectorAll('.view').forEach(sec => {
      sec.hidden = sec.id !== 'view-' + viewId;
    });
    document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
      if (btn.dataset.view === viewId) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });

    if (moveFocus) {
      const heading = $('view-' + viewId)?.querySelector('h1');
      if (heading) heading.focus({ preventScroll: false });
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  /* ---------- MASTER RENDER ---------- */
  function renderAll() {
    const ctx = computeAll();
    const { norm, sim, mc, analysis, roadmap } = ctx;
    const rStats = getRoadmapStats(roadmap);

    // Topbar & Sidebar status
    const isSample = state.sampleKey !== 'custom' && Object.hasOwn(C.SAMPLE_PROFILES, state.sampleKey);
    const sampleMeta = isSample ? C.SAMPLE_PROFILES[state.sampleKey] : null;
    $('profile-select').value = state.sampleKey;
    setText('mode-pill', isSample ? 'Fictional Demo Profile' : 'Custom User Profile');
    setText('topbar-profile-name', sampleMeta ? sampleMeta.label : `${norm.name} · Custom`);

    const healthBadge = $('nav-health-badge');
    const urgentOrAttn = analysis.counts.urgent;
    if (urgentOrAttn > 0) {
      healthBadge.hidden = false;
      healthBadge.textContent = String(urgentOrAttn);
      healthBadge.title = urgentOrAttn + ' urgent issue(s)';
    } else {
      healthBadge.hidden = true;
    }
    setText('nav-roadmap-badge', rStats.pct + '%');

    renderOverview(ctx, rStats);
    renderAnalysis(ctx);
    renderSimulator(ctx);
    renderPlanner(ctx);
    renderRoadmap(ctx, rStats);
    renderProgress(ctx);
    renderEducation(ctx);
    updateStorageIndicators();
  }

  /* ---------- 1. OVERVIEW ---------- */
  function renderOverview(ctx, rStats) {
    const { norm, sim, mc, analysis } = ctx;
    const fmt = C.formatINR;
    const pct = C.formatPct;
    const isSample = state.sampleKey !== 'custom';

    setText('overview-heading', `Credit snapshot for ${norm.name}`);
    setText('hero-headline', analysis.headline);
    setText('hero-subline', isSample
      ? 'Fictional demo data aligned with transparent educational planning rules — not an official CIBIL score.'
      : 'Based on the figures you entered — verify all balances and due dates against your lender statements.');

    const heroPill = $('hero-status-pill');
    const statusLabel = analysis.overallStatus === 'urgent' ? 'Urgent action needed' : analysis.overallStatus === 'attention' ? 'Needs attention' : 'On track';
    heroPill.textContent = statusLabel;
    heroPill.className = 'pill ' + (analysis.overallStatus === 'urgent' ? 'pill-urgent' : analysis.overallStatus === 'attention' ? 'pill-attention' : 'pill-mint');

    setText('hero-util-now', pct(sim.now));
    setText('hero-util-after', sim.paused ? 'Paused' : pct(sim.projected));

    const alertEl = $('overview-alert');
    if (sim.warnings.length > 0 && (sim.paused || norm.incomeShortfall > 0 || sim.overLimit)) {
      alertEl.hidden = false;
      $('overview-alert-text').textContent = sim.warnings[0];
    } else {
      alertEl.hidden = true;
    }

    // Score KPI
    if (norm.creditScore !== null) {
      setText('kpi-score', String(norm.creditScore));
      setText('kpi-score-badge', isSample ? 'Sample' : 'User-Reported');
      $('kpi-score-badge').className = 'badge badge-info';
      setText('kpi-score-foot', isSample ? 'Fictional self-reported value (not fetched from CIBIL).' : 'Self-reported value · CreditSteps never predicts scores.');
    } else {
      setText('kpi-score', 'Not entered');
      setText('kpi-score-badge', 'Optional');
      $('kpi-score-badge').className = 'badge badge-neutral';
      setText('kpi-score-foot', 'Add your latest score optionally in Edit Profile (never fabricated).');
    }

    // Utilisation KPI
    setText('kpi-util-now', pct(sim.now));
    const uBadge = $('kpi-util-badge');
    if (sim.now === null) {
      uBadge.textContent = 'No card';
      uBadge.className = 'badge badge-neutral';
      setText('kpi-util-foot', 'No credit card limit active');
    } else {
      const uPriority = sim.now > 100 ? 'urgent' : sim.now > 30 ? 'attention' : 'on_track';
      setPriorityBadge(uBadge, uPriority);
      setText('kpi-util-foot', `${fmt(norm.totals.totalBalance)} of ${fmt(norm.totals.totalLimit)} combined limit`);
    }

    // Projected KPI
    setText('kpi-util-proj', sim.paused ? 'Paused' : pct(sim.projected));
    const pBadge = $('kpi-proj-badge');
    if (sim.paused) {
      pBadge.textContent = 'Paused';
      pBadge.className = 'badge badge-urgent';
      setText('kpi-proj-foot', 'Resolve overdue or shortfall first');
    } else if (sim.projected === null) {
      pBadge.textContent = 'N/A';
      pBadge.className = 'badge badge-neutral';
      setText('kpi-proj-foot', 'No card balance to simulate');
    } else {
      const drop = Number((sim.reductionPoints || 0).toFixed(1));
      pBadge.textContent = drop > 0 ? `−${drop.toLocaleString('en-IN')} pp` : 'No change';
      pBadge.className = drop > 0 ? 'badge badge-success' : 'badge badge-neutral';
      setText('kpi-proj-foot', `After ${fmt(sim.pay)} planned card payment`);
    }

    // Budget KPI
    setText('kpi-budget', fmt(norm.budget));
    const bBadge = $('kpi-budget-badge');
    if (sim.gap > 0) {
      bBadge.textContent = `Gap ${fmt(sim.gap)}`;
      bBadge.className = 'badge badge-urgent';
      setText('kpi-budget-foot', `Required dues: ${fmt(sim.required)} (EMI + min due)`);
    } else {
      bBadge.textContent = norm.deriveBudget ? 'Auto-derived' : 'Manual';
      bBadge.className = 'badge badge-info';
      setText('kpi-budget-foot', `${fmt(norm.totals.totalEmi)} EMI reserved · ${fmt(sim.cap)} max for cards`);
    }

    // Secondary mini KPIs
    setText('mini-card-balance', fmt(norm.totals.totalBalance));
    setText('mini-emi', fmt(norm.totals.totalEmi));
    setText('mini-bill', fmt(norm.totals.totalBill));
    setText('mini-roadmap', `${rStats.pct}% (${rStats.done}/${rStats.total})`);

    // Charts
    Charts.renderUtilisationChart($('chart-utilisation'), $('chart-utilisation-cap'), {
      now: sim.now,
      projected: sim.projected,
      paused: sim.paused,
      balance: norm.totals.totalBalance,
      after: sim.after,
      limit: norm.totals.totalLimit,
      pay: sim.pay
    });
    Charts.renderBeforeAfterChart($('chart-before-after'), $('chart-before-after-cap'), {
      balance: norm.totals.totalBalance,
      after: sim.after,
      bill: norm.totals.totalBill,
      statementLeft: sim.statementLeft,
      pay: sim.pay,
      paused: sim.paused,
      limit: norm.totals.totalLimit
    });
    Charts.renderBudgetChart($('chart-budget'), $('chart-budget-cap'), $('budget-chart-sub'), norm, sim);
    Charts.renderDebtChart($('chart-debt'), $('chart-debt-cap'), norm);

    // Priority Actions list (top 3)
    const pList = $('overview-priority-list');
    pList.replaceChildren();
    for (const f of analysis.findings.slice(0, 3)) {
      const li = el('li', 'priority-item');
      const head = el('div', 'priority-item-head');
      head.append(el('strong', '', f.title), makeBadge(f.priority));
      li.append(head, el('p', '', f.suggestedAction));
      pList.append(li);
    }

    // Upcoming dues
    renderDuesList($('overview-dues-list'), mc.upcomingOrder);

    // Historical user-entered snapshots preview
    const histBody = $('overview-history-body');
    histBody.replaceChildren();
    if (state.snapshots.length === 0) {
      const empty = el('div', 'empty-state');
      empty.append(
        el('h3', '', 'No historical records yet'),
        el('p', '', 'CreditSteps never fabricates past months. Save a baseline check-in in Progress Tracker to build your real utilisation trend over time.')
      );
      histBody.append(empty);
    } else {
      const sorted = [...state.snapshots].sort((a, b) => a.date.localeCompare(b.date));
      const utilPts = sorted
        .filter(s => s.utilisation !== null && Number.isFinite(s.utilisation))
        .map(s => ({ dateLabel: s.date.slice(5), value: Number(s.utilisation.toFixed(1)) }));
      if (utilPts.length > 0) {
        const box = el('div', 'chart-body');
        Charts.renderTrendChart(box, utilPts, {
          unit: '',
          color: '#087F5B',
          label: 'Saved Utilisation',
          formatValue: v => Number(v.toFixed(1)) + '%'
        });
        histBody.append(box);
      } else {
        histBody.append(el('p', 'card-sub', `${state.snapshots.length} check-in(s) logged. Entries with card limits will chart utilisation trend here.`));
      }
    }
  }

  function renderDuesList(container, upcomingOrder) {
    container.replaceChildren();
    if (!upcomingOrder.length) {
      const empty = el('li', 'empty-state');
      empty.append(el('p', '', 'No upcoming loan EMIs or card statement bills entered.'));
      container.append(empty);
      return;
    }
    for (const due of upcomingOrder) {
      const li = el('li', 'due-item');
      const ico = el('span', 'due-ico' + (due.kind === 'loan' ? ' due-ico-loan' : ''));
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'icon');
      svg.setAttribute('aria-hidden', 'true');
      const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
      use.setAttribute('href', due.kind === 'loan' ? '#i-bank' : '#i-cards');
      svg.append(use);
      ico.append(svg);

      const info = el('div', 'due-info');
      info.append(el('strong', '', due.name), el('span', '', due.subtitle));

      const right = el('div', 'due-right');
      const dueTxt = el('span', due.dueIn <= 3 ? 'due-soon' : '', formatDueDate(due.dueIn));
      right.append(el('strong', '', C.formatINR(due.amount)), dueTxt);

      li.append(ico, info, right);
      container.append(li);
    }
  }

  /* ---------- 2. CREDIT HEALTH ANALYSIS ---------- */
  function renderAnalysis(ctx) {
    const { analysis } = ctx;
    const countsWrap = $('analysis-counts');
    countsWrap.replaceChildren();
    const defs = [
      ['urgent', 'Urgent', analysis.counts.urgent],
      ['attention', 'Needs attention', analysis.counts.attention],
      ['on_track', 'On track', analysis.counts.on_track],
      ['informational', 'Informational', analysis.counts.informational]
    ];
    for (const [key, label, count] of defs) {
      const chip = el('div', 'count-chip');
      chip.append(makeBadge(key, label), el('strong', '', String(count)));
      countsWrap.append(chip);
    }

    const filtered = state.analysisFilter === 'all'
      ? analysis.findings
      : analysis.findings.filter(f => f.priority === state.analysisFilter);

    const grid = $('analysis-findings');
    grid.replaceChildren();
    if (!filtered.length) {
      const empty = el('div', 'card empty-state');
      empty.append(el('h3', '', 'No checks match this filter'), el('p', '', 'Select "All" to view every analysed credit health dimension.'));
      grid.append(empty);
      return;
    }

    for (const f of filtered) {
      const card = el('article', 'finding-card finding-' + f.priority);
      const head = el('div', 'finding-head');
      const titleBox = el('div');
      titleBox.append(el('span', 'finding-cat', f.category), el('h2', '', f.title));
      head.append(titleBox, makeBadge(f.priority));

      const dl = el('dl', 'finding-dl');
      const addRow = (term, val, cls) => {
        const dt = el('dt', '', term);
        const dd = el('dd', cls || '', val);
        dl.append(dt, dd);
      };
      addRow('Why it matters', f.whyItMatters);
      addRow('Suggested action', f.suggestedAction);
      addRow('Supporting calculation', f.calculation, 'finding-calc');
      addRow('Relevant assumption', f.assumption);

      card.append(head, dl);
      grid.append(card);
    }
  }

  /* ---------- 3. INTERACTIVE PAYMENT SIMULATOR ---------- */
  function renderSimulator(ctx) {
    const { norm, sim } = ctx;
    const fmt = C.formatINR;
    const pct = C.formatPct;
    const noCard = norm.totals.totalLimit === 0;
    const noBalance = norm.totals.totalBalance === 0;

    const pausedBanner = $('sim-paused-banner');
    const emptyBanner = $('sim-empty-banner');
    const activeGrid = $('sim-active-grid');

    if (sim.paused) {
      pausedBanner.hidden = false;
      pausedBanner.replaceChildren();
      const wrap = el('div');
      wrap.append(
        el('strong', '', 'Extra payment simulation paused for safety. '),
        document.createTextNode(
          (norm.overdue ? 'An overdue payment is flagged — confirm the updated amount with your lender today. ' : '') +
          (sim.gap > 0 ? `Your budget (${fmt(norm.budget)}) is ${fmt(sim.gap)} short of required EMI + minimum dues (${fmt(sim.required)}). Contact lenders before due dates.` : '')
        )
      );
      const btn = el('button', 'btn btn-outline-sm', 'View Urgent Steps');
      btn.type = 'button';
      btn.addEventListener('click', () => switchView('analysis'));
      pausedBanner.append(wrap, btn);
      emptyBanner.hidden = true;
      activeGrid.hidden = true;
    } else if (noCard || noBalance) {
      pausedBanner.hidden = true;
      activeGrid.hidden = true;
      emptyBanner.hidden = false;
      emptyBanner.replaceChildren();
      emptyBanner.append(
        el('h2', '', noCard ? 'No credit card entered' : 'Zero outstanding card balance'),
        el('p', '', noCard
          ? `Credit utilisation is N/A without an active card. After reserving ${fmt(norm.totals.totalEmi)} for loan EMIs, ${fmt(sim.spare)} remains in your budget.`
          : `You have no balance left to repay on your credit card(s). After reserving ${fmt(norm.totals.totalEmi)} for loan EMIs, ${fmt(sim.spare)} remains in your budget.`)
      );
      const btn = el('button', 'btn btn-outline', 'Add or Edit Card Details');
      btn.type = 'button';
      btn.addEventListener('click', () => openProfileDialog('cards'));
      emptyBanner.append(btn);
    } else {
      pausedBanner.hidden = true;
      emptyBanner.hidden = true;
      activeGrid.hidden = false;

      const numInput = $('sim-payment-num');
      const rangeInput = $('sim-payment-range');
      numInput.min = String(sim.floor);
      numInput.max = String(sim.cap);
      if (document.activeElement !== numInput) numInput.value = String(sim.pay);
      rangeInput.min = String(sim.floor);
      rangeInput.max = String(sim.cap);
      rangeInput.value = String(sim.pay);
      rangeInput.disabled = sim.cap === sim.floor;
      rangeInput.setAttribute('aria-valuetext', fmt(sim.pay));
      syncRangeCss(rangeInput);

      setText('sim-range-min', `${fmt(sim.floor)} min`);
      setText('sim-range-max', `${fmt(sim.cap)} available`);

      // Feedback callout
      const fb = $('sim-feedback');
      if (sim.statementLeft > 0) {
        fb.className = 'inline-callout warn';
        fb.textContent = `${fmt(sim.statementLeft)} of the unpaid statement remains after paying ${fmt(sim.pay)}. Revolving balances typically attract interest charges.`;
      } else if (norm.totals.totalBill > 0) {
        fb.className = 'inline-callout';
        fb.textContent = `Full statement bill (${fmt(norm.totals.totalBill)}) covered with ${fmt(sim.spare)} remaining in your budget.`;
      } else {
        fb.className = 'inline-callout';
        fb.textContent = `No unpaid statement due. This payment lowers unbilled balance and leaves ${fmt(sim.spare)} spare.`;
      }

      // Budget summary dl
      const dl = $('sim-budget-dl');
      dl.replaceChildren();
      const rows = [
        ['Available repayment budget', fmt(norm.budget)],
        ['Reserved loan EMIs', fmt(norm.totals.totalEmi)],
        ['Card minimum due (included in statement)', fmt(norm.totals.totalMinimum)],
        ['Max affordable card payment', fmt(sim.cap)]
      ];
      for (const [k, v] of rows) {
        const div = el('div');
        div.append(el('dt', '', k), el('dd', '', v));
        dl.append(div);
      }

      // Dark output panel
      setText('sim-equation-sub', `${fmt(sim.after)} ÷ ${fmt(norm.totals.totalLimit)} = ${pct(sim.projected)} utilisation`);
      const drop = Number((sim.reductionPoints || 0).toFixed(1));
      setText('sim-reduction-pill', drop > 0 ? `−${drop.toLocaleString('en-IN')} pp` : '0 pp');
      setText('sim-util-now', pct(sim.now));
      setText('sim-util-proj', pct(sim.projected));

      const barWrap = $('sim-bar-visual');
      barWrap.replaceChildren();
      const scale = Math.max(norm.totals.totalLimit, norm.totals.totalBalance, 1);
      const track = el('div', 'sim-stacked-bar');
      track.setAttribute('role', 'img');
      track.setAttribute('aria-label', `${fmt(sim.after)} remaining balance and ${fmt(sim.pay)} planned payment`);
      const remDiv = el('div', 'sim-seg-rem');
      remDiv.style.width = ((sim.after * 100) / scale) + '%';
      const payDiv = el('div', 'sim-seg-pay');
      payDiv.style.width = ((sim.pay * 100) / scale) + '%';
      track.append(remDiv, payDiv);
      const leg = el('div', 'sim-bar-legend');
      leg.append(
        document.createTextNode(`Mint: Remaining ${fmt(sim.after)}   ·   Amber: Proposed Payment ${fmt(sim.pay)}`),
      );
      if (sim.overLimit) leg.append(document.createTextNode('   ·   Over-limit balance scaled to balance'));
      barWrap.append(track, leg);

      // 8 metric cells
      const metrics = $('sim-metrics');
      metrics.replaceChildren();
      const metricList = [
        ['Current Outstanding', fmt(sim.currentBalance)],
        ['Proposed Payment', fmt(sim.proposedPayment)],
        ['Remaining Balance', fmt(sim.remainingBalance)],
        ['Current Utilisation', pct(sim.now)],
        ['Projected Utilisation', pct(sim.projected)],
        ['Utilisation Reduction', `${drop.toLocaleString('en-IN')} pp`],
        ['Remaining Statement Bill', fmt(sim.remainingStatement)],
        ['Budget Left After Payment', fmt(sim.budgetAfterPayment)]
      ];
      for (const [lbl, val] of metricList) {
        const box = el('div', 'sim-metric');
        box.append(el('span', '', lbl), el('strong', '', val));
        metrics.append(box);
      }
    }

    // Target Utilisation Calculator
    const tNum = $('target-pct-num');
    const tRange = $('target-pct-range');
    if (document.activeElement !== tNum) tNum.value = String(state.targetPct);
    tRange.value = String(state.targetPct);
    syncRangeCss(tRange);

    document.querySelectorAll('[data-target]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(Number(btn.dataset.target) === state.targetPct));
    });

    const tOut = $('target-output');
    tOut.replaceChildren();
    const ta = sim.targetAnalysis;
    const applyBtn = $('apply-target-btn');

    if (!ta.applicable) {
      tOut.append(el('p', 'card-sub', ta.reason));
      applyBtn.disabled = true;
    } else if (ta.paused) {
      tOut.append(
        el('p', 'inline-callout warn', `Target ${ta.targetPct}% requires ${fmt(ta.requiredPayment)}, but payment planning is paused until overdue or shortfall obligations are cleared.`),
        el('p', 'card-sub', ta.note)
      );
      applyBtn.disabled = true;
    } else {
      const kpis = el('div', 'target-kpis');
      const items = [
        ['Target payment required', fmt(ta.requiredPayment)],
        ['Affordable payment', fmt(ta.affordablePayment)],
        ['Remaining target gap', fmt(ta.remainingTargetGap)],
        ['Achievable utilisation', pct(ta.achievableUtilisation)]
      ];
      for (const [l, v] of items) {
        const box = el('div', 'target-kpi');
        box.append(el('span', '', l), el('strong', '', v));
        kpis.append(box);
      }
      const noteMsg = ta.alreadyMet
        ? `Your current utilisation (${pct(ta.currentUtilisation)}) is already at or below your ${ta.targetPct}% target.`
        : ta.canMeetTarget
          ? `Affordable! Paying ${fmt(Math.max(sim.floor, ta.requiredPayment))} reaches your ${ta.targetPct}% target (balance ${fmt(ta.targetBalance)}).`
          : `Your affordable payment (${fmt(ta.affordablePayment)}) reduces utilisation to ${pct(ta.achievableUtilisation)}, leaving a ${fmt(ta.remainingTargetGap)} gap to reach ${ta.targetPct}%.`;
      tOut.append(kpis, el('p', ta.canMeetTarget || ta.alreadyMet ? 'inline-callout' : 'inline-callout warn', noteMsg), el('p', 'card-sub', ta.note));
      applyBtn.disabled = noBalance;
      applyBtn.dataset.applyAmount = String(
        ta.alreadyMet ? sim.floor : Math.min(sim.cap, Math.max(sim.floor, ta.requiredPayment))
      );
      applyBtn.textContent = ta.canMeetTarget && !ta.alreadyMet
        ? `Set Simulator to Target (${fmt(Number(applyBtn.dataset.applyAmount))})`
        : `Set Simulator to Max Affordable (${fmt(sim.cap)})`;
    }
  }

  /* ---------- 4. MULTIPLE CREDIT CARD REPAYMENT PLANNER ---------- */
  function renderPlanner(ctx) {
    const { norm, mc } = ctx;
    const fmt = C.formatINR;
    const pct = C.formatPct;

    const alertEl = $('planner-alert');
    if (mc.paused) {
      alertEl.hidden = false;
      alertEl.replaceChildren();
      const text = el('div');
      text.append(
        el('strong', '', 'Unable to cover all required payments. '),
        document.createTextNode(
          (mc.overdue ? 'An overdue account must be confirmed with the lender today. ' : '') +
          (mc.fundingGap > 0 ? `Budget shortfall: ${fmt(mc.fundingGap)} (required ${fmt(mc.requiredObligations)} vs budget ${fmt(mc.budget)}). Contact your lenders proactively to discuss options.` : '')
        )
      );
      alertEl.append(text);
    } else {
      alertEl.hidden = true;
    }

    // KPI strip
    const kpiWrap = $('planner-kpis');
    kpiWrap.replaceChildren();
    const kpis = [
      ['Combined Utilisation', pct(mc.combinedCurrentUtilisation), `${fmt(mc.totalBalance)} of ${fmt(mc.totalLimit)}`],
      ['Total Card Debt', fmt(mc.totalBalance), `${norm.cards.length} credit card(s)`],
      ['Total Minimum Dues', fmt(mc.totalMinimum), `Included in ${fmt(mc.totalBill)} statement`],
      ['Available for Cards', fmt(mc.availableForCards), `After ${fmt(mc.totalEmi)} loan EMIs`]
    ];
    for (const [label, val, foot] of kpis) {
      const card = el('article', 'kpi-card');
      card.append(el('span', 'kpi-label', label), el('div', 'kpi-value', val), el('p', 'kpi-foot', foot));
      kpiWrap.append(card);
    }

    // Strategy radios
    document.querySelectorAll('input[name="repay-strategy"]').forEach(r => {
      r.checked = r.value === state.strategy;
    });
    const comp = mc.strategyComparison;
    setText('avalanche-meta', comp.avalanche.firstCard
      ? `First extra target: ${comp.avalanche.firstCard} (${comp.avalanche.firstApr}% APR) · Est. monthly interest: ${fmt(comp.avalanche.estimatedMonthlyInterest)}`
      : 'Add a card with a positive balance to compare APR priority.');
    setText('snowball-meta', comp.snowball.firstCard
      ? `First extra target: ${comp.snowball.firstCard} (${fmt(comp.snowball.firstBalance)} bal) · Est. monthly interest: ${fmt(comp.snowball.estimatedMonthlyInterest)}`
      : 'Add a card with a positive balance to compare balance priority.');

    // Pool slider
    const poolWrap = $('planner-pool-wrap');
    if (mc.paused || mc.allocations.length === 0 || mc.totalBalance === 0) {
      poolWrap.hidden = true;
    } else {
      poolWrap.hidden = false;
      const range = $('planner-pool-range');
      range.min = String(mc.minPayment);
      range.max = String(mc.availableForCards);
      range.value = String(mc.proposedTotalPayment);
      range.disabled = mc.minPayment === mc.availableForCards;
      syncRangeCss(range);
      setText('planner-pool-label', fmt(mc.proposedTotalPayment));
      setText('planner-pool-min', `${fmt(mc.minPayment)} minimums`);
      setText('planner-pool-max', `${fmt(mc.availableForCards)} available`);
    }

    // Conservation badge
    const conserved = !mc.paused && mc.totalAllocated <= mc.availableForCards && mc.totalAllocated === mc.proposedTotalPayment;
    const cBadge = $('budget-conserved-badge');
    cBadge.textContent = mc.paused ? 'Paused — Shortfall/Overdue' : conserved ? 'Budget Conserved' : 'Check Totals';
    cBadge.className = 'badge ' + (mc.paused ? 'badge-urgent' : 'badge-success');

    // Responsive Allocation Table
    const wrap = $('planner-table-wrap');
    wrap.replaceChildren();
    if (mc.allocations.length === 0) {
      const empty = el('div', 'empty-state');
      empty.append(
        el('h3', '', 'No credit cards to allocate'),
        el('p', '', 'Add one or more credit cards in Edit Profile, or load the "Multiple Credit Cards" demo to compare Debt Avalanche and Debt Snowball.')
      );
      wrap.append(empty);
    } else {
      const region = el('div', 'table-wrapper');
      region.setAttribute('tabindex', '0');
      region.setAttribute('role', 'region');
      region.setAttribute('aria-labelledby', 'alloc-table-cap');

      const table = el('table', 'data-table responsive-cards');
      const cap = el('caption', '', `Card repayment allocation (${state.strategy === 'avalanche' ? 'Debt Avalanche — highest APR first' : 'Debt Snowball — smallest balance first'})`);
      cap.id = 'alloc-table-cap';

      const thead = el('thead');
      const hr = el('tr');
      for (const [label, isNum] of [
        ['Card Name', false], ['Outstanding', true], ['Minimum Due', true],
        ['Extra Payment', true], ['Total Proposed', true], ['Remaining', true], ['Est. Utilisation', true]
      ]) {
        const th = el('th', isNum ? 'num' : '', label);
        th.scope = 'col';
        hr.append(th);
      }
      thead.append(hr);

      const tbody = el('tbody');
      for (const row of mc.allocations) {
        const tr = el('tr');
        const nameTh = el('th');
        nameTh.scope = 'row';
        nameTh.append(document.createTextNode(row.name));
        const rankTxt = row.priorityRank && !mc.paused ? ` · #${row.priorityRank} priority` : '';
        nameTh.append(el('span', 'cell-sub', `${row.apr}% APR · Due ${formatDueDate(row.dueIn)}${rankTxt}`));

        const mkTd = (label, txt) => {
          const td = el('td', 'num', txt);
          td.dataset.label = label;
          return td;
        };

        tr.append(
          nameTh,
          mkTd('Outstanding', fmt(row.outstanding)),
          mkTd('Minimum Due', fmt(row.minimum)),
          mkTd('Extra Payment', fmt(row.extraPayment)),
          mkTd('Total Proposed', fmt(row.totalPayment)),
          mkTd('Remaining', fmt(row.remainingBalance)),
          mkTd('Est. Utilisation', `${pct(row.currentUtilisation)} → ${pct(row.estimatedUtilisation)}`)
        );
        tbody.append(tr);
      }

      const tfoot = el('tfoot');
      const fr = el('tr');
      const fth = el('th', '', 'Combined Total');
      fth.scope = 'row';
      const mkFt = (label, txt) => {
        const td = el('td', 'num', txt);
        td.dataset.label = label;
        return td;
      };
      fr.append(
        fth,
        mkFt('Outstanding', fmt(mc.totalBalance)),
        mkFt('Minimum Due', fmt(mc.totalMinimum)),
        mkFt('Extra Payment', fmt(mc.totalExtraPaid)),
        mkFt('Total Proposed', fmt(mc.totalAllocated)),
        mkFt('Remaining', fmt(mc.totalRemaining)),
        mkFt('Est. Utilisation', mc.paused ? 'Paused' : `${pct(mc.combinedCurrentUtilisation)} → ${pct(mc.combinedProjectedUtilisation)}`)
      );
      tfoot.append(fr);

      table.append(cap, thead, tbody, tfoot);
      region.append(table);
      wrap.append(region);
    }

    // Tradeoffs
    const to = $('strategy-tradeoffs');
    to.replaceChildren();
    const tGrid = el('div', 'tradeoff-grid');
    for (const sObj of [comp.avalanche, comp.snowball]) {
      const box = el('div', 'tradeoff-box');
      box.append(
        el('strong', '', sObj.name),
        el('p', '', 'Advantages: ' + sObj.advantages),
        el('p', '', 'Limitations: ' + sObj.limitations)
      );
      tGrid.append(box);
    }
    const note = el('p', 'card-sub', comp.note);
    if (norm.cards.length >= 2 && comp.monthlyInterestDifference !== 0) {
      const better = comp.monthlyInterestDifference > 0 ? 'Avalanche' : 'Snowball';
      note.textContent = `Illustrative difference on current pool: ${better} shows ~${fmt(Math.abs(comp.monthlyInterestDifference))}/month lower estimated interest. ` + comp.note;
    }
    to.append(tGrid, note);

    renderDuesList($('planner-dues-list'), mc.upcomingOrder);
  }

  /* ---------- 5. 90-DAY IMPROVEMENT ROADMAP ---------- */
  function renderRoadmap(ctx, rStats) {
    const { roadmap } = ctx;
    setText('roadmap-prog-title', `${rStats.done} of ${rStats.total} actions completed`);
    setText('roadmap-prog-pct', rStats.pct + '%');
    setText('roadmap-save-hint', S.hasConsent()
      ? 'Ticks are saved locally in this browser (opt-in enabled).'
      : 'Session only — opt in under Settings to persist roadmap ticks locally.');
    $('roadmap-progress-fill').style.width = rStats.pct + '%';
    $('roadmap-progressbar').setAttribute('aria-valuenow', String(rStats.pct));

    const container = $('roadmap-phases');
    container.replaceChildren();

    for (const phase of roadmap.phases) {
      let items = roadmap.items.filter(it => it.phase === phase.key);
      if (state.roadmapFilter === 'pending') items = items.filter(it => !state.ticks[it.id]);
      else if (state.roadmapFilter === 'done') items = items.filter(it => Boolean(state.ticks[it.id]));
      else if (state.roadmapFilter === 'urgent') items = items.filter(it => it.priority === 'urgent');
      if (!items.length) continue;

      const card = el('section', 'phase-card');
      const head = el('div', 'phase-head');
      const hTitle = el('h2', '', phase.label);
      head.append(hTitle, el('span', '', phase.subtitle));

      const list = el('div', 'phase-list');
      for (const item of items) {
        const done = Boolean(state.ticks[item.id]);
        const row = el('div', 'roadmap-item' + (done ? ' is-done' : ''));
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.id = 'rm-' + item.id;
        cb.checked = done;
        cb.addEventListener('change', () => toggleRoadmapTick(item.id, cb.checked));

        const body = el('div', 'roadmap-item-body');
        const top = el('div', 'roadmap-item-top');
        const lbl = el('label', '', '');
        lbl.htmlFor = cb.id;
        lbl.append(el('strong', '', item.title));
        const right = el('div', 'header-actions');
        right.append(makeBadge(item.priority));
        if (done) {
          const undo = el('button', 'undo-btn', 'Undo');
          undo.type = 'button';
          undo.setAttribute('aria-label', 'Undo completion for ' + item.title);
          undo.addEventListener('click', () => toggleRoadmapTick(item.id, false));
          right.append(undo);
        }
        top.append(lbl, right);
        body.append(top, el('p', '', item.description));

        row.append(cb, body);
        list.append(row);
      }

      card.append(head, list);
      container.append(card);
    }

    if (!container.children.length) {
      const empty = el('div', 'card empty-state');
      empty.append(el('h3', '', 'No actions match this filter'), el('p', '', 'Switch to "All Actions" to view the complete 90-day roadmap.'));
      container.append(empty);
    }
  }

  function toggleRoadmapTick(id, checked) {
    if (checked) state.ticks[id] = true;
    else delete state.ticks[id];
    persistIfAllowed();
    renderAll();
    announce(checked ? 'Action marked complete.' : 'Action completion undone.');
  }

  /* ---------- 6. PROGRESS TRACKER ---------- */
  function renderProgress(ctx) {
    const { norm } = ctx;
    const fmt = C.formatINR;
    const pct = C.formatPct;
    const consented = S.hasConsent();

    $('snap-opt-in').checked = consented;
    const badge = $('tracker-storage-badge');
    badge.textContent = consented ? 'Local Save Active' : 'In-Memory Only';
    badge.className = 'badge ' + (consented ? 'badge-success' : 'badge-info');

    if (!$('snap-date').value) $('snap-date').value = todayIso();
    $('snap-score').placeholder = norm.creditScore !== null
      ? `Current profile: ${norm.creditScore}`
      : 'Leave blank if unchecked';

    const sorted = [...state.snapshots].sort((a, b) => a.date.localeCompare(b.date));
    const deltaBox = $('tracker-deltas');
    const chartGrid = $('tracker-charts');

    if (sorted.length >= 2) {
      deltaBox.hidden = false;
      deltaBox.replaceChildren();
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      const balDelta = last.totalBalance - first.totalBalance;
      const utilDelta = first.utilisation !== null && last.utilisation !== null ? last.utilisation - first.utilisation : null;
      const scoreDelta = first.creditScore !== null && last.creditScore !== null ? last.creditScore - first.creditScore : null;

      const items = [
        ['Logged Check-Ins', String(sorted.length), `${first.date} to ${last.date}`],
        ['Balance Change', `${balDelta <= 0 ? '−' : '+'}${fmt(Math.abs(balDelta))}`, 'Latest vs earliest check-in'],
        ['Utilisation Change', utilDelta === null ? 'N/A' : `${utilDelta <= 0 ? '−' : '+'}${Math.abs(utilDelta).toFixed(1)} pp`, 'Based on logged card ratios'],
        ['Reported Score Change', scoreDelta === null ? 'N/A' : `${scoreDelta >= 0 ? '+' : '−'}${Math.abs(scoreDelta)} pts`, 'User-entered scores only']
      ];
      for (const [l, v, f] of items) {
        const c = el('article', 'kpi-card');
        c.append(el('span', 'kpi-label', l), el('div', 'kpi-value', v), el('p', 'kpi-foot', f));
        deltaBox.append(c);
      }
    } else {
      deltaBox.hidden = true;
    }

    if (sorted.length > 0) {
      chartGrid.hidden = false;
      const utilPts = sorted.filter(s => s.utilisation !== null).map(s => ({ dateLabel: s.date.slice(5), value: Number(s.utilisation.toFixed(1)) }));
      const balPts = sorted.map(s => ({ dateLabel: s.date.slice(5), value: s.totalBalance }));
      Charts.renderTrendChart($('chart-history-util'), utilPts, {
        unit: '', color: '#087F5B', label: 'Utilisation', formatValue: v => Number(v.toFixed(1)) + '%'
      });
      Charts.renderTrendChart($('chart-history-bal'), balPts, {
        unit: '', color: '#103F35', label: 'Outstanding Balance', formatValue: v => fmt(v)
      });
    } else {
      chartGrid.hidden = true;
    }

    const wrap = $('tracker-table-wrap');
    wrap.replaceChildren();
    if (!sorted.length) {
      const empty = el('div', 'empty-state');
      empty.append(
        el('h3', '', 'No snapshots recorded yet'),
        el('p', '', 'Use the form above to record today\'s real figures as a starting baseline. We never generate fake historical records.')
      );
      wrap.append(empty);
      return;
    }

    const region = el('div', 'table-wrapper');
    region.setAttribute('tabindex', '0');
    region.setAttribute('role', 'region');
    region.setAttribute('aria-labelledby', 'hist-table-cap');

    const table = el('table', 'data-table responsive-cards');
    const cap = el('caption', '', 'Saved user-entered monthly check-in records');
    cap.id = 'hist-table-cap';

    const thead = el('thead');
    const hr = el('tr');
    for (const [lbl, isNum] of [['Date', false], ['Balance', true], ['Utilisation', true], ['Planned Pay', true], ['Reported Score', true], ['Note', false], ['Action', true]]) {
      const th = el('th', isNum ? 'num' : '', lbl);
      th.scope = 'col';
      hr.append(th);
    }
    thead.append(hr);

    const tbody = el('tbody');
    for (const s of [...sorted].reverse()) {
      const tr = el('tr');
      const dTh = el('th', '', s.date);
      dTh.scope = 'row';
      dTh.append(el('span', 'cell-sub', s.profileName));

      const mkTd = (label, txt, isNum = true) => {
        const td = el('td', isNum ? 'num' : '', txt);
        td.dataset.label = label;
        return td;
      };

      const actTd = el('td', 'num');
      actTd.dataset.label = 'Action';
      const del = el('button', 'btn btn-outline-sm', 'Remove');
      del.type = 'button';
      del.setAttribute('aria-label', `Remove snapshot from ${s.date}`);
      del.addEventListener('click', () => {
        state.snapshots = state.snapshots.filter(x => x.id !== s.id);
        persistIfAllowed();
        renderAll();
        announce('Snapshot removed.');
      });
      actTd.append(del);

      tr.append(
        dTh,
        mkTd('Balance', fmt(s.totalBalance)),
        mkTd('Utilisation', pct(s.utilisation)),
        mkTd('Planned Pay', fmt(s.plannedPayment)),
        mkTd('Reported Score', s.creditScore === null ? '—' : String(s.creditScore)),
        mkTd('Note', s.note || '—', false),
        actTd
      );
      tbody.append(tr);
    }
    table.append(cap, thead, tbody);
    region.append(table);
    wrap.append(region);
  }

  /* ---------- 7. EDUCATION & ASSISTANT ---------- */
  function renderEducation(ctx) {
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.setAttribute('aria-pressed', String(btn.dataset.lang === state.lang));
    });

    const prompts = $('assistant-prompts');
    prompts.replaceChildren();
    for (const q of Asst.QUESTIONS) {
      const text = state.lang === 'hi' ? q.hi : q.en;
      const chip = el('button', 'prompt-chip', text);
      chip.type = 'button';
      chip.addEventListener('click', () => askAssistant(q.id, text, ctx));
      prompts.append(chip);
    }

    const log = $('assistant-log');
    log.replaceChildren();
    if (!state.chatHistory.length) {
      const welcome = el('div', 'chat-msg chat-bot');
      welcome.append(
        el('span', 'chat-meta', 'Rule-Based Assistant · No External AI'),
        el('div', '', state.lang === 'hi'
          ? 'Namaste! Upar diye gaye quick questions click karein ya apna sawaal type karein. Main aapke live CreditSteps calculations ke basis par seedha jawab dunga.'
          : 'Welcome! Click any question above or type below to get an instant, deterministic answer backed by your current CreditSteps numbers.')
      );
      log.append(welcome);
    } else {
      for (const entry of state.chatHistory) {
        const box = el('div', 'chat-msg ' + (entry.role === 'user' ? 'chat-user' : 'chat-bot'));
        box.append(el('span', 'chat-meta', entry.role === 'user' ? 'You' : `Rule-Based Assistant (${entry.lang === 'hi' ? 'Hinglish' : 'English'})`));
        box.append(el('div', '', entry.text));
        log.append(box);
      }
      log.scrollTop = log.scrollHeight;
    }

    const acc = $('edu-accordion');
    if (!acc.children.length) {
      for (const [idx, g] of Asst.GUIDE_CARDS.entries()) {
        const det = document.createElement('details');
        if (idx === 0) det.open = true;
        const sum = el('summary', '', g.title);
        det.append(sum, el('p', '', g.body));
        acc.append(det);
      }
    }
  }

  function askAssistant(idOrText, displayLabel, existingCtx) {
    const ctx = existingCtx || computeAll();
    const userText = displayLabel || String(idOrText).trim();
    if (!userText) return;
    const reply = Asst.answer(idOrText, ctx, state.lang);
    state.chatHistory.push(
      { role: 'user', text: userText, lang: state.lang },
      { role: 'bot', text: reply, lang: state.lang }
    );
    if (state.chatHistory.length > 24) state.chatHistory = state.chatHistory.slice(-24);
    renderEducation(ctx);
  }

  /* ---------- 8. SETTINGS & STORAGE ---------- */
  function updateStorageIndicators() {
    const consented = S.hasConsent();
    const bytes = S.getBytesUsed();
    $('storage-opt-in').checked = consented;
    setText('sidebar-storage-label', consented ? 'Local Save Active' : 'In-Memory Session');
    const badge = $('settings-storage-badge');
    badge.textContent = consented ? 'Local Save Active' : 'In-Memory Only';
    badge.className = 'badge ' + (consented ? 'badge-success' : 'badge-info');
    setText('storage-summary-text', consented
      ? `Stored locally in browser: ~${bytes.toLocaleString('en-IN')} bytes (${state.snapshots.length} snapshot(s)). Nothing is sent to external servers.`
      : 'Stored locally: 0 bytes (strictly in-memory session; reload clears changes).');
  }

  /* ---------- PROFILE ACTIONS ---------- */
  function selectProfile(key) {
    if (!Object.hasOwn(C.SAMPLE_PROFILES, key)) return;
    state.sampleKey = key;
    state.profile = C.cloneSample(key);
    state.paymentOverride = undefined;
    state.ticks = {};
    persistIfAllowed();
    renderAll();
    announce(`Loaded demo profile: ${C.SAMPLE_PROFILES[key].label}.`);
  }

  function resetDemo() {
    state.sampleKey = 'base';
    state.profile = C.cloneSample('base');
    state.paymentOverride = undefined;
    state.targetPct = 30;
    state.strategy = 'avalanche';
    state.ticks = {};
    state.chatHistory = [];
    persistIfAllowed();
    renderAll();
    announce('Reset to Asha default demo profile.');
  }

  /* ---------- EDIT PROFILE MODAL ---------- */
  function switchModalTab(tabName) {
    document.querySelectorAll('[data-modal-tab]').forEach(btn => {
      const active = btn.dataset.modalTab === tabName;
      btn.setAttribute('aria-selected', String(active));
      $('modal-panel-' + btn.dataset.modalTab).hidden = !active;
    });
  }

  function syncDraftBudgetInput() {
    const derive = $('f-derive-budget').checked;
    const inc = Number($('f-income').value) || 0;
    const ess = Number($('f-essentials').value) || 0;
    const sav = Number($('f-savings').value) || 0;
    $('f-budget').disabled = derive;
    if (derive) $('f-budget').value = String(Math.max(0, inc - ess - sav));
  }

  function renderModalCards() {
    setText('modal-card-count', String(modalDraft.cards.length));
    const list = $('modal-cards-list');
    list.replaceChildren();
    if (!modalDraft.cards.length) {
      list.append(el('p', 'card-sub', 'No credit cards added. Utilisation will display as N/A. Click "Add Card" to include one.'));
      return;
    }

    modalDraft.cards.forEach((card, idx) => {
      const box = el('div', 'account-editor-card');
      const head = el('div', 'account-editor-head');
      head.append(el('strong', '', `Credit Card ${idx + 1}`));
      const rm = el('button', 'btn btn-danger-sm', 'Remove');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        modalDraft.cards.splice(idx, 1);
        renderModalCards();
      });
      head.append(rm);

      const grid = el('div', 'account-editor-grid');
      const addField = (lblText, prop, type, attrs) => {
        const fg = el('div', 'field-group');
        const id = `mc-${idx}-${prop}`;
        const lbl = el('label', 'field-label', lblText);
        lbl.htmlFor = id;
        const inp = document.createElement('input');
        inp.id = id;
        inp.type = type;
        inp.className = 'input-control';
        inp.value = card[prop] === undefined ? '' : String(card[prop]);
        for (const [ak, av] of Object.entries(attrs || {})) inp.setAttribute(ak, String(av));
        inp.addEventListener('input', () => {
          card[prop] = type === 'number' ? (inp.value === '' ? NaN : Number(inp.value)) : inp.value;
        });
        fg.append(lbl, inp);
        grid.append(fg);
      };

      addField('Card Nickname', 'name', 'text', { maxlength: 40 });
      addField('Credit Limit (₹)', 'limit', 'number', { min: 0, max: 100000000, step: 1, inputmode: 'numeric' });
      addField('Outstanding Balance (₹)', 'balance', 'number', { min: 0, max: 100000000, step: 1, inputmode: 'numeric' });
      addField('Unpaid Statement (₹)', 'bill', 'number', { min: 0, max: 100000000, step: 1, inputmode: 'numeric' });
      addField('Minimum Due (₹)', 'minimum', 'number', { min: 0, max: 100000000, step: 1, inputmode: 'numeric' });
      addField('Days Until Due (0–31)', 'dueIn', 'number', { min: 0, max: 31, step: 1, inputmode: 'numeric' });
      addField('Annual Interest Rate (%)', 'apr', 'number', { min: 0, max: 100, step: '0.1', inputmode: 'decimal' });

      box.append(head, grid);
      list.append(box);
    });
  }

  function renderModalLoans() {
    setText('modal-loan-count', String(modalDraft.loans.length));
    const list = $('modal-loans-list');
    list.replaceChildren();
    if (!modalDraft.loans.length) {
      list.append(el('p', 'card-sub', 'No loans added. Click "Add Loan" if you pay a monthly EMI.'));
      return;
    }

    modalDraft.loans.forEach((loan, idx) => {
      const box = el('div', 'account-editor-card');
      const head = el('div', 'account-editor-head');
      head.append(el('strong', '', `Loan ${idx + 1}`));
      const rm = el('button', 'btn btn-danger-sm', 'Remove');
      rm.type = 'button';
      rm.addEventListener('click', () => {
        modalDraft.loans.splice(idx, 1);
        renderModalLoans();
      });
      head.append(rm);

      const grid = el('div', 'account-editor-grid');
      const addField = (lblText, prop, type, attrs) => {
        const fg = el('div', 'field-group');
        const id = `ml-${idx}-${prop}`;
        const lbl = el('label', 'field-label', lblText);
        lbl.htmlFor = id;
        const inp = document.createElement('input');
        inp.id = id;
        inp.type = type;
        inp.className = 'input-control';
        inp.value = loan[prop] === undefined ? '' : String(loan[prop]);
        for (const [ak, av] of Object.entries(attrs || {})) inp.setAttribute(ak, String(av));
        inp.addEventListener('input', () => {
          loan[prop] = type === 'number' ? (inp.value === '' ? NaN : Number(inp.value)) : inp.value;
        });
        fg.append(lbl, inp);
        grid.append(fg);
      };

      addField('Loan Nickname', 'name', 'text', { maxlength: 40 });

      // Loan type select
      const typeFg = el('div', 'field-group');
      const typeId = `ml-${idx}-type`;
      const typeLbl = el('label', 'field-label', 'Loan Type');
      typeLbl.htmlFor = typeId;
      const sel = document.createElement('select');
      sel.id = typeId;
      sel.className = 'input-control';
      for (const t of C.LOAN_TYPES) {
        const opt = document.createElement('option');
        opt.value = t;
        opt.textContent = t;
        if (t === loan.type) opt.selected = true;
        sel.append(opt);
      }
      sel.addEventListener('change', () => { loan.type = sel.value; });
      typeFg.append(typeLbl, sel);
      grid.append(typeFg);

      addField('Monthly EMI (₹)', 'emi', 'number', { min: 0, max: 100000000, step: 1, inputmode: 'numeric' });
      addField('Outstanding Amount (₹)', 'outstanding', 'number', { min: 0, max: 100000000, step: 1, inputmode: 'numeric' });
      addField('Interest Rate (% p.a.)', 'interestRate', 'number', { min: 0, max: 100, step: '0.1', inputmode: 'decimal' });
      addField('Days Until Due (0–31)', 'dueIn', 'number', { min: 0, max: 31, step: 1, inputmode: 'numeric' });

      box.append(head, grid);
      list.append(box);
    });
  }

  function openProfileDialog(initialTab = 'budget') {
    const norm = C.normalizeProfile(state.profile);
    modalDraft = {
      cards: norm.cards.map(c => ({ ...c })),
      loans: norm.loans.map(l => ({ ...l }))
    };

    $('f-name').value = norm.name;
    $('f-score').value = norm.creditScore === null ? '' : String(norm.creditScore);
    $('f-income').value = norm.income === null ? '40000' : String(norm.income);
    $('f-essentials').value = norm.essentialExpenses === null ? '25000' : String(norm.essentialExpenses);
    $('f-savings').value = norm.emergencySavings === null ? '3000' : String(norm.emergencySavings);
    $('f-budget').value = String(norm.budget);
    $('f-derive-budget').checked = norm.deriveBudget;
    $('f-missed').value = String(norm.missedPayments);
    $('f-enquiries').value = String(norm.enquiries);
    $('f-overdue').checked = norm.overdue;
    $('f-error').checked = norm.error;

    syncDraftBudgetInput();
    renderModalCards();
    renderModalLoans();
    $('profile-form-error').hidden = true;
    switchModalTab(initialTab);
    $('profile-dialog').showModal();
  }

  function submitProfileForm(e) {
    e.preventDefault();
    const errBox = $('profile-form-error');
    const parseNum = id => {
      const v = $(id).value.trim();
      return v === '' ? 0 : Number(v);
    };
    const scoreRaw = $('f-score').value.trim();
    const deriveBudget = $('f-derive-budget').checked;

    const candidate = {
      id: 'custom',
      label: 'Custom Profile',
      name: $('f-name').value.trim() || 'User',
      income: parseNum('f-income'),
      essentialExpenses: parseNum('f-essentials'),
      emergencySavings: parseNum('f-savings'),
      deriveBudget,
      budget: deriveBudget
        ? Math.max(0, parseNum('f-income') - parseNum('f-essentials') - parseNum('f-savings'))
        : parseNum('f-budget'),
      creditScore: scoreRaw === '' ? null : Number(scoreRaw),
      missedPayments: parseNum('f-missed'),
      enquiries: parseNum('f-enquiries'),
      overdue: $('f-overdue').checked,
      error: $('f-error').checked,
      cards: modalDraft.cards,
      loans: modalDraft.loans
    };

    try {
      const validated = C.normalizeProfile(candidate);
      state.sampleKey = 'custom';
      state.profile = {
        id: 'custom',
        label: 'Custom Profile',
        name: validated.name,
        income: validated.income,
        essentialExpenses: validated.essentialExpenses,
        emergencySavings: validated.emergencySavings,
        deriveBudget: validated.deriveBudget,
        budget: validated.budget,
        creditScore: validated.creditScore,
        missedPayments: validated.missedPayments,
        enquiries: validated.enquiries,
        overdue: validated.overdue,
        error: validated.error,
        cards: validated.cards,
        loans: validated.loans
      };
      state.paymentOverride = undefined;
      errBox.hidden = true;
      $('profile-dialog').close();
      persistIfAllowed();
      renderAll();
      announce('Financial profile updated.');
    } catch (err) {
      errBox.hidden = false;
      errBox.textContent = err.message;
      if (/card/i.test(err.message)) switchModalTab('cards');
      else if (/loan|emi/i.test(err.message)) switchModalTab('loans');
      else switchModalTab('budget');
    }
  }

  /* ---------- DEMO PICKER MODAL ---------- */
  function openDemoPicker() {
    const grid = $('demo-cards-grid');
    grid.replaceChildren();
    for (const [key, prof] of Object.entries(C.SAMPLE_PROFILES)) {
      const btn = el('button', 'demo-card' + (state.sampleKey === key ? ' active' : ''));
      btn.type = 'button';
      btn.append(el('strong', '', prof.label), el('span', '', prof.description));
      btn.addEventListener('click', () => {
        selectProfile(key);
        $('demo-dialog').close();
      });
      grid.append(btn);
    }
    $('demo-dialog').showModal();
  }

  /* ---------- EXPORTS ---------- */
  function exportActionPlanTxt() {
    const { norm, sim, roadmap } = computeAll();
    const lines = [
      `CreditSteps — Action Plan (${new Date().toLocaleDateString('en-IN')})`,
      `Profile: ${norm.name} (${state.sampleKey === 'custom' ? 'Custom' : 'Fictional Demo'})`,
      `Budget: ${C.formatINR(norm.budget)} | EMIs: ${C.formatINR(norm.totals.totalEmi)} | Card Min: ${C.formatINR(norm.totals.totalMinimum)}`,
      `Utilisation: ${C.formatPct(sim.now)} -> ${sim.paused ? 'Paused' : C.formatPct(sim.projected)}`,
      '',
      ...roadmap.items.map(it => `[${state.ticks[it.id] ? 'x' : ' '}] [${it.phaseLabel}] (${PRIORITY_META[it.priority].label}) ${it.title}\n    ${it.description}`),
      '',
      roadmap.disclaimer,
      'Note: Keep downloaded financial files private.'
    ];
    S.downloadFile('CreditSteps-action-plan.txt', 'text/plain;charset=utf-8', lines.join('\n'));
    announce('Action plan exported (.txt).');
  }

  function exportIcs() {
    const { mc } = computeAll();
    if (!mc.upcomingOrder.length) {
      announce('No upcoming payment dates to export.');
      return;
    }
    S.downloadFile('CreditSteps-dues.ics', 'text/calendar;charset=utf-8', S.buildIcsCalendar(mc.upcomingOrder));
    announce('Calendar reminders downloaded (.ics). Amounts omitted for privacy.');
  }

  function exportJsonBackup() {
    const payload = {
      exportedAt: new Date().toISOString(),
      app: 'CreditSteps v2.0.0',
      sampleKey: state.sampleKey,
      profile: state.profile,
      strategy: state.strategy,
      targetPct: state.targetPct,
      roadmapTicks: state.ticks,
      snapshots: state.snapshots
    };
    S.downloadFile('CreditSteps-backup.json', 'application/json;charset=utf-8', JSON.stringify(payload, null, 2));
    announce('Full JSON backup downloaded. Keep this file private.');
  }

  /* ---------- MOBILE DRAWER (MWG scroll-snap native dialog pattern) ---------- */
  function initMobileDrawer() {
    const drawer = $('mobile-drawer');
    const openBtn = $('drawer-open');
    const closeBtn = $('drawer-close');
    const scroller = drawer.querySelector('.drawer-scroller');
    const sheet = drawer.querySelector('.drawer-sheet');

    async function openDrawer() {
      drawer.showModal();
      if (!CSS.supports || !CSS.supports('scroll-initial-target', 'nearest')) {
        scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'instant' });
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
      }
      scroller.scrollTo({ left: 0, behavior: 'auto' });
    }

    function closeDrawer() {
      if (!drawer.open) return;
      scroller.scrollTo({ left: scroller.offsetWidth, behavior: 'auto' });
      // Fallback immediate close if reduced motion or no IntersectionObserver firing
      setTimeout(() => {
        if (drawer.open && scroller.scrollLeft >= sheet.offsetWidth * 0.9) {
          drawer.close();
          openBtn.setAttribute('aria-expanded', 'false');
        }
      }, 450);
    }

    if (!CSS.supports || !CSS.supports('animation-timeline', 'scroll()')) {
      scroller.addEventListener('scroll', () => {
        const ratio = Math.max(0, Math.min(1, 1 - scroller.scrollLeft / Math.max(1, sheet.offsetWidth)));
        drawer.style.setProperty('--drawer-backdrop', String(ratio));
      });
    }

    const visibleThreshold = 1 / Math.max(320, window.innerWidth);
    const observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      if (!drawer.open) return;
      if (entry.intersectionRatio < visibleThreshold) {
        drawer.close();
        openBtn.setAttribute('aria-expanded', 'false');
      } else if (entry.intersectionRatio === 1) {
        openBtn.setAttribute('aria-expanded', 'true');
      }
    }, { root: drawer, threshold: [visibleThreshold, 1] });
    observer.observe(sheet);

    openBtn.addEventListener('click', openDrawer);
    closeBtn.addEventListener('click', closeDrawer);
    drawer.addEventListener('click', e => {
      if (!sheet.contains(e.target)) closeDrawer();
    });
    drawer.addEventListener('cancel', e => {
      if (e.cancelable) {
        e.preventDefault();
        closeDrawer();
      }
    });

    return closeDrawer;
  }

  /* ---------- DIALOG LIGHT-DISMISS FALLBACK ---------- */
  function initDialogFallbacks() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      const outside = e => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      dialog.addEventListener('pointerdown', e => { pressedOutside = outside(e); });
      dialog.addEventListener('pointerup', e => { if (pressedOutside && outside(e)) dialog.close(); });
    }
  }

  /* ---------- BIND EVENTS ---------- */
  function bindEvents() {
    const closeDrawer = initMobileDrawer();
    initDialogFallbacks();

    // Navigation items (sidebar & mobile drawer)
    document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
      btn.addEventListener('click', () => {
        switchView(btn.dataset.view);
        closeDrawer();
      });
    });

    document.querySelectorAll('[data-view-jump]').forEach(btn => {
      btn.addEventListener('click', () => switchView(btn.dataset.viewJump));
    });

    // Global action buttons
    document.querySelectorAll('[data-action]').forEach(btn => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        closeDrawer();
        if (action === 'edit-profile') openProfileDialog('budget');
        else if (action === 'edit-cards') openProfileDialog('cards');
        else if (action === 'reset-demo') resetDemo();
        else if (action === 'try-demo') openDemoPicker();
        else if (action === 'load-multi') selectProfile('multi');
        else if (action === 'export-plan') exportActionPlanTxt();
        else if (action === 'export-ics') exportIcs();
        else if (action === 'clear-saved') $('confirm-dialog').showModal();
      });
    });

    // Profile select dropdown
    $('profile-select').addEventListener('change', e => selectProfile(e.target.value));

    // Confirm clear data dialog
    $('confirm-dialog').addEventListener('close', () => {
      const dlg = $('confirm-dialog');
      const val = dlg.returnValue;
      dlg.returnValue = '';
      if (val === 'confirm') {
        S.clearAll();
        state.snapshots = [];
        state.ticks = {};
        state.sampleKey = 'base';
        state.profile = C.cloneSample('base');
        state.paymentOverride = undefined;
        state.targetPct = 30;
        state.strategy = 'avalanche';
        state.chatHistory = [];
        renderAll();
        announce('All saved CreditSteps data cleared from this browser.');
      }
    });

    // Analysis filters
    document.querySelectorAll('[data-analysis-filter]').forEach(chip => {
      chip.addEventListener('click', () => {
        state.analysisFilter = chip.dataset.analysisFilter;
        document.querySelectorAll('[data-analysis-filter]').forEach(c => {
          c.setAttribute('aria-pressed', String(c === chip));
        });
        renderAnalysis(computeAll());
      });
    });

    // Simulator controls
    $('sim-payment-range').addEventListener('input', e => {
      state.paymentOverride = Number(e.target.value);
      syncRangeCss(e.target);
      persistIfAllowed();
      renderAll();
    });

    $('sim-payment-num').addEventListener('input', e => {
      const raw = e.target.value.trim();
      if (raw === '') return;
      const val = Number(raw);
      const { sim } = computeAll();
      if (Number.isSafeInteger(val) && val >= sim.floor && val <= sim.cap) {
        state.paymentOverride = val;
        persistIfAllowed();
        renderAll();
      }
    });
    $('sim-payment-num').addEventListener('blur', e => {
      const { sim } = computeAll();
      const parsed = Math.round(Number(e.target.value));
      if (!Number.isFinite(parsed)) {
        e.target.value = String(sim.pay);
        return;
      }
      const clamped = Math.max(sim.floor, Math.min(sim.cap, parsed));
      state.paymentOverride = clamped;
      e.target.value = String(clamped);
      persistIfAllowed();
      renderAll();
    });

    document.querySelectorAll('[data-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const { norm, sim } = computeAll();
        if (sim.paused) return;
        const p = btn.dataset.preset;
        if (p === 'min') state.paymentOverride = sim.floor;
        else if (p === 'half') state.paymentOverride = Math.round((sim.floor + sim.cap) / 2);
        else if (p === 'statement') state.paymentOverride = Math.min(sim.cap, Math.max(sim.floor, norm.totals.totalBill));
        else if (p === 'max') state.paymentOverride = sim.cap;
        persistIfAllowed();
        renderAll();
      });
    });

    // Target utilisation calculator
    const updateTarget = val => {
      if (!Number.isFinite(val)) return;
      state.targetPct = Math.max(0, Math.min(100, Math.round(val)));
      persistIfAllowed();
      renderSimulator(computeAll());
    };
    $('target-pct-range').addEventListener('input', e => { syncRangeCss(e.target); updateTarget(Number(e.target.value)); });
    $('target-pct-num').addEventListener('input', e => {
      const v = Number(e.target.value);
      if (e.target.value !== '' && v >= 0 && v <= 100) updateTarget(v);
    });
    $('target-pct-num').addEventListener('blur', e => updateTarget(Number(e.target.value)));
    document.querySelectorAll('[data-target]').forEach(btn => {
      btn.addEventListener('click', () => updateTarget(Number(btn.dataset.target)));
    });
    $('apply-target-btn').addEventListener('click', e => {
      const amt = Number(e.currentTarget.dataset.applyAmount);
      if (Number.isSafeInteger(amt)) {
        state.paymentOverride = amt;
        persistIfAllowed();
        renderAll();
        announce(`Simulator updated to ${C.formatINR(amt)}.`);
      }
    });

    // Multi-card planner
    document.querySelectorAll('input[name="repay-strategy"]').forEach(r => {
      r.addEventListener('change', e => {
        state.strategy = e.target.value === 'snowball' ? 'snowball' : 'avalanche';
        persistIfAllowed();
        renderAll();
      });
    });
    $('planner-pool-range').addEventListener('input', e => {
      state.paymentOverride = Number(e.target.value);
      syncRangeCss(e.target);
      persistIfAllowed();
      renderAll();
    });

    // Roadmap filters & reset ticks
    document.querySelectorAll('[data-roadmap-filter]').forEach(chip => {
      chip.addEventListener('click', () => {
        state.roadmapFilter = chip.dataset.roadmapFilter;
        document.querySelectorAll('[data-roadmap-filter]').forEach(c => {
          c.setAttribute('aria-pressed', String(c === chip));
        });
        const ctx = computeAll();
        renderRoadmap(ctx, getRoadmapStats(ctx.roadmap));
      });
    });
    $('roadmap-reset-ticks').addEventListener('click', () => {
      state.ticks = {};
      persistIfAllowed();
      renderAll();
      announce('Roadmap checkmarks cleared.');
    });

    // Progress Tracker form & actions
    $('snap-opt-in').addEventListener('change', e => {
      S.setConsent(e.target.checked);
      if (e.target.checked) S.saveAll(state);
      renderAll();
      announce(e.target.checked ? 'Local browser saving enabled.' : 'Local saving disabled and stored data cleared.');
    });
    $('snapshot-form').addEventListener('submit', e => {
      e.preventDefault();
      const errEl = $('snapshot-error');
      const date = $('snap-date').value;
      const rawScore = $('snap-score').value.trim();
      const note = $('snap-note').value.trim().slice(0, 80);
      if (!date) { errEl.textContent = 'Select a valid date.'; return; }
      let score = null;
      if (rawScore !== '') {
        score = Number(rawScore);
        if (!Number.isSafeInteger(score) || score < 300 || score > 900) {
          errEl.textContent = 'Credit score must be a whole number from 300 to 900 (or left blank).';
          return;
        }
      }
      errEl.textContent = '';
      if ($('snap-opt-in').checked && !S.hasConsent()) S.setConsent(true);

      const { norm, sim } = computeAll();
      state.snapshots.push({
        id: 'snap-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7),
        date,
        profileName: norm.name,
        totalBalance: norm.totals.totalBalance,
        totalLimit: norm.totals.totalLimit,
        utilisation: norm.totals.combinedUtilisation,
        budget: norm.budget,
        plannedPayment: sim.pay,
        creditScore: score,
        note
      });
      $('snap-note').value = '';
      $('snap-score').value = '';
      persistIfAllowed();
      renderAll();
      announce('Snapshot recorded.');
    });
    $('export-progress-csv').addEventListener('click', () => {
      if (!state.snapshots.length) return announce('No snapshots to export yet.');
      S.downloadFile('CreditSteps-progress.csv', 'text/csv;charset=utf-8', S.buildSnapshotsCsv(state.snapshots));
      announce('Progress CSV downloaded.');
    });
    $('clear-history-btn').addEventListener('click', () => {
      state.snapshots = [];
      persistIfAllowed();
      renderAll();
      announce('Progress check-in history cleared.');
    });

    // Education assistant
    document.querySelectorAll('.lang-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        state.lang = btn.dataset.lang === 'hi' ? 'hi' : 'en';
        persistIfAllowed();
        renderEducation(computeAll());
      });
    });
    $('assistant-form').addEventListener('submit', e => {
      e.preventDefault();
      const inp = $('assistant-input');
      const q = inp.value.trim();
      if (!q) return;
      inp.value = '';
      askAssistant(q, q);
    });

    // Settings
    $('storage-opt-in').addEventListener('change', e => {
      S.setConsent(e.target.checked);
      if (e.target.checked) S.saveAll(state);
      renderAll();
      announce(e.target.checked ? 'Local browser saving enabled.' : 'Local browser storage disabled and cleared.');
    });
    $('export-json-btn').addEventListener('click', exportJsonBackup);

    // Edit profile dialog
    $('profile-dialog-close').addEventListener('click', () => $('profile-dialog').close());
    $('profile-dialog-cancel').addEventListener('click', () => $('profile-dialog').close());
    $('demo-dialog-close').addEventListener('click', () => $('demo-dialog').close());
    $('profile-form').addEventListener('submit', submitProfileForm);

    document.querySelectorAll('[data-modal-tab]').forEach(tab => {
      tab.addEventListener('click', () => switchModalTab(tab.dataset.modalTab));
    });
    ['f-derive-budget', 'f-income', 'f-essentials', 'f-savings'].forEach(id => {
      $(id).addEventListener('input', syncDraftBudgetInput);
      $(id).addEventListener('change', syncDraftBudgetInput);
    });
    $('add-card-btn').addEventListener('click', () => {
      if (modalDraft.cards.length >= 10) return;
      modalDraft.cards.push({
        id: 'card-' + Date.now(),
        name: 'Card ' + (modalDraft.cards.length + 1),
        limit: 50000, balance: 0, bill: 0, minimum: 0, dueIn: 15, apr: 42
      });
      renderModalCards();
    });
    $('add-loan-btn').addEventListener('click', () => {
      if (modalDraft.loans.length >= 10) return;
      modalDraft.loans.push({
        id: 'loan-' + Date.now(),
        name: 'Loan ' + (modalDraft.loans.length + 1),
        type: 'Personal', emi: 0, outstanding: 0, interestRate: 11, dueIn: 5
      });
      renderModalLoans();
    });
  }

  /* ---------- INIT ---------- */
  function hydrateFromOptInStorage() {
    const saved = S.loadAll();
    if (!saved) return;
    if (saved.profileState && saved.profileState.profile) {
      try {
        C.normalizeProfile(saved.profileState.profile);
        state.sampleKey = saved.profileState.sampleKey || 'custom';
        state.profile = saved.profileState.profile;
        state.paymentOverride = saved.profileState.paymentOverride;
        state.targetPct = Number.isFinite(saved.profileState.targetPct) ? saved.profileState.targetPct : 30;
        state.strategy = saved.profileState.strategy === 'snowball' ? 'snowball' : 'avalanche';
      } catch {
        // Ignore corrupted saved state safely and fall back to Asha demo
      }
    }
    if (saved.ticks && typeof saved.ticks === 'object') state.ticks = saved.ticks;
    if (Array.isArray(saved.snapshots)) state.snapshots = saved.snapshots;
    if (saved.prefs && (saved.prefs.lang === 'en' || saved.prefs.lang === 'hi')) state.lang = saved.prefs.lang;
  }

  // Exposed strictly for optional local Node.js API parity check (verify.js)
  globalThis.CreditStepsApp = {
    getSnapshot() {
      const ctx = computeAll();
      return {
        profile: state.profile,
        normalized: ctx.norm,
        payment: ctx.payment,
        targetPct: state.targetPct,
        strategy: state.strategy
      };
    }
  };

  hydrateFromOptInStorage();
  bindEvents();
  renderAll();
})();
