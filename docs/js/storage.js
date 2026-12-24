/* Optional explicit opt-in browser storage + privacy-conscious file exports.
 * Default mode is strictly in-memory; nothing touches localStorage until user consents.
 */
(function (root) {
  'use strict';

  const KEYS = Object.freeze({
    consent: 'creditsteps_v2_consent',
    profile: 'creditsteps_v2_profile',
    ticks: 'creditsteps_v2_roadmap_ticks',
    snapshots: 'creditsteps_v2_snapshots',
    prefs: 'creditsteps_v2_prefs'
  });

  function storageAvailable() {
    try {
      const probe = '__creditsteps_probe__';
      window.localStorage.setItem(probe, '1');
      window.localStorage.removeItem(probe);
      return true;
    } catch {
      return false;
    }
  }

  function readJson(key, fallback) {
    if (!storageAvailable()) return fallback;
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    if (!storageAvailable()) return false;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  }

  function hasConsent() {
    if (!storageAvailable()) return false;
    try {
      return window.localStorage.getItem(KEYS.consent) === 'true';
    } catch {
      return false;
    }
  }

  function setConsent(allowed) {
    if (!storageAvailable()) return false;
    if (!allowed) {
      clearAll();
      return true;
    }
    try {
      window.localStorage.setItem(KEYS.consent, 'true');
      return true;
    } catch {
      return false;
    }
  }

  function loadAll() {
    if (!hasConsent()) return null;
    return {
      profileState: readJson(KEYS.profile, null),
      ticks: readJson(KEYS.ticks, {}),
      snapshots: readJson(KEYS.snapshots, []),
      prefs: readJson(KEYS.prefs, {})
    };
  }

  function saveAll(state) {
    if (!hasConsent()) return false;
    const ok1 = writeJson(KEYS.profile, {
      sampleKey: state.sampleKey,
      profile: state.profile,
      paymentOverride: state.paymentOverride,
      targetPct: state.targetPct,
      strategy: state.strategy
    });
    const ok2 = writeJson(KEYS.ticks, state.ticks || {});
    const ok3 = writeJson(KEYS.snapshots, state.snapshots || []);
    const ok4 = writeJson(KEYS.prefs, { lang: state.lang || 'en' });
    return ok1 && ok2 && ok3 && ok4;
  }

  function clearAll() {
    if (!storageAvailable()) return false;
    try {
      for (const k of Object.values(KEYS)) {
        window.localStorage.removeItem(k);
      }
      return true;
    } catch {
      return false;
    }
  }

  function getBytesUsed() {
    if (!storageAvailable()) return 0;
    let total = 0;
    try {
      for (const k of Object.values(KEYS)) {
        const v = window.localStorage.getItem(k);
        if (v) total += k.length + v.length;
      }
    } catch {
      return 0;
    }
    return total * 2; // approx UTF-16 bytes
  }

  function downloadFile(filename, mime, content) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }

  function dateOffset(offsetDays) {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() + offsetDays);
    return d;
  }

  function escapeIcsText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  // Builds RFC 5545 calendar reminders omitting financial amounts for privacy.
  function buildIcsCalendar(upcomingOrder) {
    const fmtDate = offset => {
      const d = dateOffset(offset);
      return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, '0'),
        String(d.getDate()).padStart(2, '0')
      ].join('');
    };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//CreditSteps//Repayment Reminders//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    for (const due of upcomingOrder) {
      const start = fmtDate(due.dueIn);
      const end = fmtDate(due.dueIn + 1);
      const uid = start + '-' + String(due.id || due.kind).replace(/[^a-zA-Z0-9-]/g, '') + '@creditsteps.local';
      lines.push(
        'BEGIN:VEVENT',
        'UID:' + uid,
        'DTSTAMP:' + stamp,
        'DTSTART;VALUE=DATE:' + start,
        'DTEND;VALUE=DATE:' + end,
        'SUMMARY:' + escapeIcsText('Check ' + due.name + ' payment due'),
        'DESCRIPTION:' + escapeIcsText('Verify the payment status directly with your lender. Financial amounts are omitted for privacy.'),
        ...(due.dueIn > 0
          ? [
              'BEGIN:VALARM',
              'TRIGGER:-P1D',
              'ACTION:DISPLAY',
              'DESCRIPTION:' + escapeIcsText(due.name + ' payment due tomorrow'),
              'END:VALARM'
            ]
          : []),
        'END:VEVENT'
      );
    }
    lines.push('END:VCALENDAR', '');
    return lines.join('\r\n');
  }

  function csvCell(val) {
    const str = String(val === null || val === undefined ? '' : val);
    // Guard against CSV formula injection in spreadsheet apps
    const safe = /^[=+\-@\t\r]/.test(str) ? "'" + str : str;
    return '"' + safe.replace(/"/g, '""') + '"';
  }

  function buildSnapshotsCsv(snapshots) {
    const header = ['Date', 'Profile', 'Outstanding Balance (INR)', 'Credit Limit (INR)', 'Utilisation (%)', 'Available Budget (INR)', 'Planned Payment (INR)', 'User-Reported Score', 'Note'];
    const rows = [header.map(csvCell).join(',')];
    for (const s of snapshots) {
      rows.push([
        s.date,
        s.profileName,
        s.totalBalance,
        s.totalLimit,
        s.utilisation === null ? 'N/A' : Number(s.utilisation.toFixed(1)),
        s.budget,
        s.plannedPayment,
        s.creditScore === null ? '' : s.creditScore,
        s.note || ''
      ].map(csvCell).join(','));
    }
    return rows.join('\r\n');
  }

  root.CreditStorage = {
    KEYS,
    storageAvailable,
    hasConsent,
    setConsent,
    loadAll,
    saveAll,
    clearAll,
    getBytesUsed,
    downloadFile,
    buildIcsCalendar,
    buildSnapshotsCsv
  };
})(globalThis);
