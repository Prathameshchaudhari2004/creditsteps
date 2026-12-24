'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { plan, defaults } = require('./dist/engine');
const engine = require('./docs/engine');
const server = require('./server');

const run = (edits = {}, payment) => plan({ ...defaults, ...edits }, payment);

/* ---------- EXISTING 15 TESTS (PRESERVED VERBATIM) ---------- */
test('default case, budget and utilisation', () => {
  const r = run();
  assert.deepEqual(
    [r.required, r.pay, r.now, r.projected, r.after, r.statementLeft, r.spare],
    [5000, 8000, 56, 40, 20000, 0, 0]
  );
});

test('partial payment still has an unpaid statement', () => {
  const r = run({}, 1000);
  assert.equal(r.statementLeft, 7000);
  assert.equal(r.projected, 54);
});

test('cash below minimum and EMI pauses simulation', () => {
  const r = run({ budget: 3500 });
  assert.equal(r.gap, 1500);
  assert.equal(r.projected, null);
  assert.equal(r.pay, 0);
});

test('exact funding boundary permits only the minimum', () => {
  assert.equal(run({ budget: 5000 }).pay, 1000);
});

test('overdue payment takes priority', () => {
  assert.equal(run({ overdue: true }).paused, true);
});

test('no card has undefined utilisation', () => {
  assert.equal(run({ limit: 0, balance: 0, bill: 0, minimum: 0 }).now, null);
});

test('limit required when balance is positive', () => {
  assert.throws(() => run({ limit: 0 }));
});

test('current balance caps payment', () => {
  const r = run({ budget: 60000 });
  assert.equal(r.pay, 28000);
  assert.equal(r.projected, 0);
  assert.equal(r.spare, 28000);
});

test('over-limit balances are never silently capped', () => {
  assert.equal(run({ limit: 20000 }).now, 140);
});

test('invalid statement hierarchy rejected', () => {
  assert.throws(() => run({ bill: 29000 }));
  assert.throws(() => run({ minimum: 8100 }));
});

test('negative and decimal money rejected', () => {
  for (const budget of [-1, 1.1, NaN, null, '2000']) {
    assert.throws(() => run({ budget }));
  }
});

test('due date beyond the planning window rejected', () => {
  assert.throws(() => run({ emiIn: 32 }));
});

test('requested payment must be feasible', () => {
  for (const v of [999, 8001, -1]) {
    assert.throws(() => run({}, v));
  }
});

test('all feasible budgets conserve cash and never overpay', () => {
  for (let budget = 0; budget <= 50000; budget += 100) {
    const out = run({ budget });
    if (out.paused) assert.ok(budget < 5000);
    else {
      assert.equal(out.spare + out.pay + defaults.emi, budget);
      assert.ok(out.after >= 0 && out.pay >= defaults.minimum);
    }
  }
});

test('local HTTP round trip and input errors', async t => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;
  assert.match(await (await fetch(base)).text(), /Verify calculation/);
  const profile = await (await fetch(base + '/api/sample')).json();
  const post = body => fetch(base + '/api/plan', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
  assert.deepEqual(await (await post(JSON.stringify({ profile }))).json(), run());
  assert.equal((await post('bad')).status, 400);
  assert.equal((await post(JSON.stringify({ profile, payment: 99999 }))).status, 400);
  assert.equal((await post('a'.repeat(8300))).status, 413);
  assert.equal((await fetch(base + '/server.js')).status, 404);
});

/* ---------- NEW COMPREHENSIVE TESTS ---------- */
test('Asha default sample profile matches PPT specification exactly', () => {
  const asha = engine.cloneSample('base');
  const norm = engine.normalizeProfile(asha);
  assert.equal(norm.name, 'Asha');
  assert.equal(norm.income, 40000);
  assert.equal(norm.essentialExpenses, 25000);
  assert.equal(norm.emergencySavings, 3000);
  assert.equal(norm.budget, 12000);
  assert.equal(norm.totals.totalEmi, 4000);
  assert.equal(norm.totals.totalLimit, 50000);
  assert.equal(norm.totals.totalBalance, 28000);
  assert.equal(norm.totals.totalBill, 8000);
  assert.equal(norm.totals.totalMinimum, 1000);
  assert.equal(norm.enquiries, 2);
  assert.equal(norm.overdue, false);

  const sim = engine.simulatePayment(asha, undefined, 30);
  assert.equal(sim.now, 56);
  assert.equal(sim.cap, 8000);
  assert.equal(sim.after, 20000);
  assert.equal(sim.projected, 40);
  assert.equal(sim.reductionPoints, 16);
  assert.equal(sim.remainingStatement, 0);
  assert.equal(sim.budgetAfterPayment, 0);
});

test('all 7 demo profiles are valid and normalize cleanly', () => {
  const expectedKeys = ['base', 'short', 'high', 'late', 'multi', 'none', 'healthy'];
  assert.deepEqual(Object.keys(engine.SAMPLE_PROFILES), expectedKeys);
  for (const key of expectedKeys) {
    const sample = engine.cloneSample(key);
    const norm = engine.normalizeProfile(sample);
    const sim = engine.simulatePayment(sample);
    const mc = engine.planMultiCard(sample, 'avalanche');
    const analysis = engine.analyseProfile(sample);
    const roadmap = engine.buildRoadmap(sample);
    assert.ok(norm.budget >= 0);
    assert.ok(Array.isArray(analysis.findings) && analysis.findings.length >= 6);
    assert.ok(roadmap.items.length >= 8);
    assert.equal(typeof sim.paused, 'boolean');
    assert.equal(typeof mc.combinedCurrentUtilisation === 'number' || mc.combinedCurrentUtilisation === null, true);
  }
});

test('target utilisation calculator matches Asha 30% example', () => {
  const asha = engine.cloneSample('base');
  const ta = engine.calculateTargetUtilisation(asha, 30);
  assert.equal(ta.applicable, true);
  assert.equal(ta.paused, false);
  assert.equal(ta.targetBalance, 15000);
  assert.equal(ta.requiredPayment, 13000);
  assert.equal(ta.affordablePayment, 8000);
  assert.equal(ta.remainingTargetGap, 5000);
  assert.equal(ta.achievableUtilisation, 40);
  assert.equal(ta.canMeetTarget, false);
  assert.equal(ta.alreadyMet, false);
});

test('target utilisation handles already-met, no-card, paused, and invalid targets', () => {
  const healthy = engine.cloneSample('healthy'); // 12% utilisation
  const already = engine.calculateTargetUtilisation(healthy, 30);
  assert.equal(already.alreadyMet, true);
  assert.equal(already.requiredPayment, 0);
  assert.equal(already.remainingTargetGap, 0);

  const none = engine.cloneSample('none');
  assert.equal(engine.calculateTargetUtilisation(none, 30).applicable, false);

  const late = engine.cloneSample('late');
  const pausedTarget = engine.calculateTargetUtilisation(late, 30);
  assert.equal(pausedTarget.paused, true);
  assert.equal(pausedTarget.affordablePayment, 0);
  assert.equal(pausedTarget.remainingTargetGap, 13000);

  assert.throws(() => engine.calculateTargetUtilisation(engine.cloneSample('base'), -5));
  assert.throws(() => engine.calculateTargetUtilisation(engine.cloneSample('base'), 105));
});

test('multiple cards combined utilisation, Avalanche vs Snowball, and budget conservation', () => {
  const multi = engine.cloneSample('multi');
  const av = engine.planMultiCard(multi, 'avalanche');
  const sn = engine.planMultiCard(multi, 'snowball');

  // 3 cards: 36k+12k+24k = 72k balance; 60k+40k+80k = 180k limit => 40%
  assert.equal(av.totalBalance, 72000);
  assert.equal(av.totalLimit, 180000);
  assert.equal(av.combinedCurrentUtilisation, 40);
  assert.equal(av.totalMinimum, 3600);
  assert.equal(av.totalEmi, 9000); // 2 loans: 6500 + 2500
  assert.equal(av.availableForCards, 17000); // 26000 - 9000

  // Avalanche targets Travel Card (45% APR) first for extra funds
  const avTravel = av.allocations.find(a => a.name === 'Travel Card');
  assert.equal(avTravel.priorityRank, 1);
  assert.equal(avTravel.extraPayment, 13400); // 17000 - 3600 minimums

  // Snowball targets Cashback Card (₹12k balance) first, clears it, spills remainder to Travel Card
  const snCashback = sn.allocations.find(a => a.name === 'Cashback Card');
  const snTravel = sn.allocations.find(a => a.name === 'Travel Card');
  assert.equal(snCashback.priorityRank, 1);
  assert.equal(snCashback.remainingBalance, 0);
  assert.equal(snCashback.extraPayment, 11400); // 12000 - 600 min
  assert.equal(snTravel.extraPayment, 2000); // remaining 13400 - 11400 spill

  // Conservation & safety invariants for BOTH strategies across pool amounts
  for (const strat of ['avalanche', 'snowball']) {
    for (let pay = av.minPayment; pay <= av.availableForCards; pay += 1000) {
      const res = engine.planMultiCard(multi, strat, pay);
      const sumPay = res.allocations.reduce((s, a) => s + a.totalPayment, 0);
      assert.equal(sumPay, pay);
      assert.ok(sumPay <= res.availableForCards);
      for (const a of res.allocations) {
        assert.ok(a.totalPayment >= a.minimum);
        assert.ok(a.totalPayment <= a.outstanding);
        assert.ok(a.remainingBalance >= 0);
        assert.ok(a.extraPayment >= 0);
      }
    }
  }
});

test('multi-card validation rejects bad card/loan entries, negative values, and over-limit zero limit', () => {
  const base = engine.cloneSample('multi');
  assert.throws(() => engine.normalizeProfile({ ...base, cards: [{ ...base.cards[0], limit: 0, balance: 5000 }] }));
  assert.throws(() => engine.normalizeProfile({ ...base, cards: [{ ...base.cards[0], bill: 40000, balance: 36000 }] }));
  assert.throws(() => engine.normalizeProfile({ ...base, cards: [{ ...base.cards[0], minimum: 20000, bill: 14000 }] }));
  assert.throws(() => engine.normalizeProfile({ ...base, cards: [{ ...base.cards[0], balance: -1 }] }));
  assert.throws(() => engine.normalizeProfile({ ...base, cards: [{ ...base.cards[0], apr: 150 }] }));
  assert.throws(() => engine.normalizeProfile({ ...base, loans: [{ ...base.loans[0], emi: -500 }] }));
  assert.throws(() => engine.normalizeProfile({ ...base, creditScore: 250 }));
  assert.throws(() => engine.normalizeProfile({ ...base, creditScore: 950 }));
  assert.throws(() => engine.planMultiCard(base, 'invalid'));
});

test('multi-card planner pauses cleanly when budget is below EMIs + minimums or overdue', () => {
  const multi = engine.cloneSample('multi');
  const shortMulti = engine.planMultiCard({ ...multi, deriveBudget: false, budget: 10000 }, 'avalanche');
  assert.equal(shortMulti.paused, true);
  assert.equal(shortMulti.fundingGap, 2600); // required 12600 - 10000
  assert.equal(shortMulti.totalAllocated, 0);
  assert.equal(shortMulti.combinedProjectedUtilisation, null);

  const overdueMulti = engine.planMultiCard({ ...multi, overdue: true }, 'snowball');
  assert.equal(overdueMulti.paused, true);
  assert.equal(overdueMulti.totalAllocated, 0);
});

test('income shortfall detected when expenses + savings exceed monthly income', () => {
  const p = {
    ...engine.cloneSample('base'),
    income: 20000,
    essentialExpenses: 22000,
    emergencySavings: 3000,
    deriveBudget: true
  };
  const norm = engine.normalizeProfile(p);
  assert.equal(norm.budget, 0);
  assert.equal(norm.incomeShortfall, 5000);
  const sim = engine.simulatePayment(p);
  assert.equal(sim.paused, true);
  assert.ok(sim.warnings.some(w => w.includes('₹5,000')));
});

test('credit health analysis returns all explainable fields with zero fake score prediction', () => {
  const late = engine.cloneSample('late');
  const res = engine.analyseProfile(late);
  assert.equal(res.overallStatus, 'urgent');
  assert.ok(res.counts.urgent >= 2); // overdue + report error
  for (const f of res.findings) {
    assert.ok(['urgent', 'attention', 'on_track', 'informational'].includes(f.priority));
    assert.ok(f.title && f.whyItMatters && f.suggestedAction && f.calculation && f.assumption);
  }
  assert.match(res.disclaimer, /not official TransUnion CIBIL/i);
});

test('roadmap covers all 5 phases and never guarantees score gains', () => {
  const rm = engine.buildRoadmap(engine.cloneSample('base'));
  assert.deepEqual(rm.phases.map(p => p.key), ['today', 'week', 'month30', 'month60', 'month90']);
  for (const key of ['today', 'week', 'month30', 'month60', 'month90']) {
    assert.ok(rm.items.some(i => i.phase === key), `Missing phase ${key}`);
  }
  assert.match(rm.disclaimer, /does not promise/i);
});

test('extended REST API endpoints validate inputs, methods, content-types, and return parity', async t => {
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = 'http://127.0.0.1:' + server.address().port;

  // Health check
  const healthRes = await fetch(base + '/api/health');
  assert.equal(healthRes.status, 200);
  const health = await healthRes.json();
  assert.equal(health.status, 'ok');
  assert.ok(health.endpoints.includes('POST /api/simulate'));

  // Profiles list & full sample
  const profiles = await (await fetch(base + '/api/profiles')).json();
  assert.equal(profiles.length, 7);
  const fullSample = await (await fetch(base + '/api/sample?full=1')).json();
  assert.equal(fullSample.name, 'Asha');

  // Static assets served with strict headers
  const cssRes = await fetch(base + '/style.css');
  assert.equal(cssRes.status, 200);
  assert.equal(cssRes.headers.get('x-content-type-options'), 'nosniff');
  assert.equal((await fetch(base + '/js/app.js')).status, 200);
  assert.equal((await fetch(base + '/assets/logo.svg')).status, 200);

  // Security & method checks
  assert.equal((await fetch(base + '/api/plan')).status, 405);
  assert.equal((await fetch(base + '/api/health', { method: 'POST' })).status, 405);
  assert.equal((await fetch(base + '/api/simulate', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' })).status, 415);
  assert.equal((await fetch(base + '/api/analyse', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' })).status, 400);
  assert.equal((await fetch(base + '/api/roadmap', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '' })).status, 400);

  // /api/simulate parity
  const simRes = await fetch(base + '/api/simulate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: fullSample, targetUtilisation: 30 })
  });
  assert.equal(simRes.status, 200);
  const simBody = await simRes.json();
  assert.equal(simBody.projected, 40);
  assert.equal(simBody.targetAnalysis.requiredPayment, 13000);
  assert.equal(simBody.targetAnalysis.remainingTargetGap, 5000);

  // /api/analyse parity
  const anRes = await fetch(base + '/api/analyse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: engine.cloneSample('late') })
  });
  assert.equal(anRes.status, 200);
  assert.equal((await anRes.json()).overallStatus, 'urgent');

  // /api/roadmap parity
  const rmRes = await fetch(base + '/api/roadmap', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ profile: engine.cloneSample('multi'), strategy: 'snowball' })
  });
  assert.equal(rmRes.status, 200);
  const rmBody = await rmRes.json();
  assert.equal(rmBody.multiCard.strategy, 'snowball');
  assert.equal(rmBody.multiCard.combinedCurrentUtilisation, 40);
  assert.ok(rmBody.roadmap.items.length >= 8);

  // Path traversal rejected
  assert.equal((await fetch(base + '/../../server.js')).status, 404);
});
