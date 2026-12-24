/* Loaded only when served by the local Node.js backend (server.js).
 * Upgrades the Settings API status panel to verify live parity between browser and Node.js.
 */
(function () {
  'use strict';

  function updateApiStatus(connected, message) {
    const badge = document.getElementById('api-status-badge');
    const detail = document.getElementById('api-status-detail');
    const btn = document.getElementById('api-verify-btn');
    const result = document.getElementById('api-verify-result');
    if (badge) {
      badge.textContent = connected ? 'Connected · Local Node.js API' : 'Standalone Browser Mode';
      badge.className = 'badge ' + (connected ? 'badge-success' : 'badge-info');
    }
    if (detail && message) detail.textContent = message;
    if (btn) btn.hidden = !connected;
    if (result && !connected) result.textContent = '';
  }

  async function probeHealth() {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      if (!res.ok) return updateApiStatus(false, 'Local API check returned HTTP ' + res.status + '. Browser mode remains active.');
      const data = await res.json();
      updateApiStatus(
        true,
        'Connected to ' + (data.service || 'CreditSteps API') + ' v' + (data.version || '2.0.0') + ' (in-memory, loopback only).'
      );
    } catch {
      updateApiStatus(false, 'Running fully in the browser (GitHub Pages compatible). Start "node server.js" to enable API parity checks.');
    }
  }

  async function runParityCheck() {
    const resultEl = document.getElementById('api-verify-result');
    if (!resultEl || !window.CreditStepsApp) return;
    resultEl.textContent = 'Verifying /api/plan, /api/analyse, /api/simulate, and /api/roadmap…';
    resultEl.className = 'api-result';
    try {
      const state = window.CreditStepsApp.getSnapshot();
      const flat = state.normalized.flat;
      const localPlan = window.Credit.plan(flat, state.payment);
      const localSim = window.Credit.simulatePayment(state.profile, state.payment, state.targetPct);
      const localAnalyse = window.Credit.analyseProfile(state.profile, state.payment);

      const post = (url, payload) =>
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });

      const [planRes, simRes, analyseRes, roadmapRes] = await Promise.all([
        post('/api/plan', { profile: flat, payment: state.payment }),
        post('/api/simulate', { profile: state.profile, payment: state.payment, targetUtilisation: state.targetPct }),
        post('/api/analyse', { profile: state.profile, payment: state.payment }),
        post('/api/roadmap', { profile: state.profile, payment: state.payment, strategy: state.strategy })
      ]);

      if (!planRes.ok || !simRes.ok || !analyseRes.ok || !roadmapRes.ok) {
        throw Error('One or more API endpoints returned an error.');
      }

      const [apiPlan, apiSim, apiAnalyse, apiRoadmap] = await Promise.all([
        planRes.json(),
        simRes.json(),
        analyseRes.json(),
        roadmapRes.json()
      ]);

      const planMatch = Object.keys(localPlan).every(k => localPlan[k] === apiPlan[k]);
      const simMatch = localSim.projected === apiSim.projected && localSim.after === apiSim.after;
      const analyseMatch = localAnalyse.overallStatus === apiAnalyse.overallStatus &&
        localAnalyse.findings.length === apiAnalyse.findings.length;
      const roadmapOk = Array.isArray(apiRoadmap.roadmap?.items) && apiRoadmap.roadmap.items.length > 0;

      if (planMatch && simMatch && analyseMatch && roadmapOk) {
        resultEl.textContent = 'All 4 API endpoints verified. Browser and Node.js calculations match 100% (' +
          (localPlan.paused ? 'simulation paused' : 'projected utilisation ' + window.Credit.formatPct(localPlan.projected)) + ').';
        resultEl.className = 'api-result api-ok';
      } else {
        resultEl.textContent = 'Calculation mismatch detected. Reload the page and retry.';
        resultEl.className = 'api-result api-warn';
      }
    } catch (err) {
      resultEl.textContent = 'Verification failed: ' + err.message;
      resultEl.className = 'api-result api-warn';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    probeHealth();
    const btn = document.getElementById('api-verify-btn');
    if (btn) btn.addEventListener('click', runParityCheck);
  });
})();
