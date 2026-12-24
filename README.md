# CreditSteps

**Understand Your Credit. Plan Your Payments. Build Better Habits.**

A personalised, privacy-first credit improvement planner and what-if payment simulator designed for Indian users. Built for the **SURE Financial Full Stack Developer Internship** recruitment assignment.

> **Educational disclaimer:** CreditSteps uses transparent, rule-based planning calculations and fictional sample profiles. It does **not** calculate, fetch, or predict an official TransUnion CIBIL score, and it never guarantees a credit score increase.

---

## 1. Project Overview

CreditSteps works out of the box with zero login, zero paid services, zero API keys, and zero external data tracking. Recruiters immediately see a populated dashboard using **Asha's** fictional monthly profile (aligned with the submitted presentation), while being able to switch across seven realistic scenarios or edit multiple credit cards and loans interactively.

## 2. Problem Statement

Many Indian credit card and loan holders struggle to answer practical monthly questions:
- Why might my credit health appear weak right now?
- How much of my available credit limit am I actually using?
- How much can I safely afford to repay after essentials, emergency savings, and EMIs?
- What happens to my balance, unpaid statement, and utilisation if I pay a specific amount?
- Which card should receive extra funds when juggling multiple cards and interest rates?
- How can I organise responsible repayment habits and track real progress without handing over sensitive IDs?

## 3. Proposed Solution

CreditSteps pairs a pure, zero-dependency financial calculation engine (`docs/engine.js`) with a responsive fintech web interface (`docs/index.html`) and an optional loopback Node.js REST API (`server.js`). Both the browser and backend execute the **exact same engine module**, ensuring consistent, testable, and auditable outputs offline (GitHub Pages) or locally (`node server.js`).

## 4. Key Features

- **Overview Dashboard**: Executive action summary, optional user-reported score card, live KPIs, interactive inline SVG charts (utilisation meter, before-vs-after comparison, monthly budget donut, debt distribution donut), priority actions, upcoming payment dates, and honest empty state for user-entered history.
- **Credit Health Analysis Engine**: Explainable rule-based audit across payment history, overdue status, credit utilisation (including over-limit >100% ratios), repayment affordability, recent applications (90-day lookback), and possible report discrepancies. Every finding shows *Problem*, *Why it matters*, *Priority*, *Suggested action*, *Supporting calculation*, and *Relevant assumption*.
- **Interactive What-If Payment Simulator**: Synchronised range slider, numeric input, quick presets, live 8-metric output panel, and a **Custom Target Utilisation Calculator** (e.g., Asha's 30% target shows ₹13,000 required, ₹8,000 affordable, ₹5,000 gap, 40% achievable).
- **Multi-Card & Multi-Loan Repayment Planner**: Supports up to 10 credit cards and 10 loans. Computes combined utilisation, compares **Debt Avalanche** (highest APR first) vs **Debt Snowball** (smallest remaining balance first) side-by-side with advantages and limitations, and guarantees budget conservation.
- **Personalised 90-Day Improvement Roadmap**: Actionable checklist across *Today*, *Next 7 Days*, *Next 30 Days*, *Next 60 Days*, and *Next 90 Days* with mark complete, undo, priority filters, TXT action plan export, and RFC 5545 `.ics` calendar export (amounts omitted for privacy).
- **Progress Tracker**: Strictly logs real user-entered check-ins with SVG trend charts, deltas, individual entry deletion, and formula-injection-safe CSV export. Never fabricates historical data.
- **Credit Education & Rule-Based Assistant**: Offline deterministic assistant clearly labelled *Rule-Based · No External AI*. Supports **English** and **Hinglish**, live profile-aware answers, and official TransUnion CIBIL & issuer references.
- **Settings & Privacy Controls**: Explicit opt-in toggle for browser `localStorage` (in-memory only by default), byte counter, JSON backup export, confirmation modal for *Clear Saved Data*, and live API parity diagnostics when run with `node server.js`.
- **7 Fictional Demo Profiles**: *Monthly Budget (Asha)*, *Tight Budget*, *High Credit Utilisation*, *Overdue Payment*, *Multiple Credit Cards*, *No Credit Card*, and *Healthy Repayment Profile*.

## 5. Technology Stack

| Layer | Technology |
| :--- | :--- |
| Frontend | HTML5, Modern CSS (CSS Grid, Flexbox, `@container` queries, native `<dialog>`), modular Vanilla JavaScript |
| Charts & Icons | Lightweight accessible inline SVG charts with hover/focus tooltips and inline monochrome SVG sprite (zero CDN dependency) |
| Backend | Node.js built-in `node:http`, `node:fs`, `node:path` (zero external npm packages) |
| Shared Engine | Pure UMD-style module (`docs/engine.js`) synced to `dist/engine.js` via `scripts/sync-dist.js` |
| Storage | In-memory session by default; explicit opt-in `localStorage` for saved state, roadmap ticks, and snapshots |
| Testing | Built-in Node.js test runner (`node:test` and `node:assert/strict`) |
| Deployment | GitHub Pages compatible static site inside `docs/` (`docs/index.html` entry point, relative paths only) |

## 6. Architecture Diagram

```mermaid
flowchart LR
    U["User Browser (Desktop / Mobile)"] --> UI["docs/index.html + docs/style.css"]
    UI --> APP["docs/js/app.js (SPA Controller)"]
    APP --> ENG["docs/engine.js (Pure Shared Engine)"]
    APP --> CH["docs/js/charts.js (Accessible Inline SVG)"]
    APP --> AS["docs/js/assistant.js (English / Hinglish Rules)"]
    APP --> ST["docs/js/storage.js (Opt-In localStorage + TXT/CSV/JSON/ICS)"]

    subgraph LocalNode["Optional Local Backend (Loopback Only)"]
        SRV["server.js (Node.js HTTP + CSP)"] --> ENG
        VER["verify.js (API Parity Check)"] --> SRV
    end

    APP -. "Optional parity check when served locally" .-> VER
    ENG --> SYNC["scripts/sync-dist.js"]
    SYNC --> DIST["dist/ (Backward-Compatible Mirror)"]
```

## 7. Financial Calculation Formulas

All monetary figures are whole Indian rupees (`₹`, formatted with `en-IN`).

- **Current Utilisation (%)** = `(Outstanding Balance ÷ Credit Limit) × 100`
  *(Returns `N/A` when limit is `₹0`; shows the true ratio without capping when balance exceeds limit.)*
- **Combined Utilisation (%)** = `(Sum of Card Balances ÷ Sum of Card Limits) × 100`
- **Available Repayment Budget** = `max(0, Monthly Income − Essential Monthly Expenses − Emergency Savings)`
- **Required Obligations** = `Total Loan EMIs + Total Card Minimum Dues`
- **Funding Gap** = `max(0, Required Obligations − Available Budget)`
- **Affordable Card Payment** = `0` when overdue or `Funding Gap > 0`, otherwise `min(Total Card Balance, Available Budget − Total Loan EMIs)`
- **Remaining Balance** = `max(0, Outstanding Balance − Proposed Payment)`
- **Projected Utilisation (%)** = `(Remaining Balance ÷ Credit Limit) × 100`
- **Remaining Statement Bill** = `max(0, Unpaid Statement − Proposed Payment)`
  *(Minimum due is already part of the unpaid statement and is never double-counted.)*
- **Target Utilisation Balance** = `floor(Credit Limit × Target% ÷ 100)`
- **Target Payment Required** = `max(0, Outstanding Balance − Target Balance)`
- **Remaining Target Gap** = `max(0, Target Payment Required − Affordable Payment)`

### Default Demo Verification (Asha)

| Metric | Value |
| :--- | :--- |
| Monthly Income / Essentials / Emergency Savings | ₹40,000 / ₹25,000 / ₹3,000 |
| Available Repayment Budget | ₹12,000 |
| Loan EMI / Credit Card Limit / Current Balance | ₹4,000 / ₹50,000 / ₹28,000 |
| Unpaid Statement / Minimum Due / Recent Apps | ₹8,000 / ₹1,000 / 2 |
| Current Utilisation | **56%** |
| Affordable Card Payment After EMI | **₹8,000** |
| Remaining Balance / Projected Utilisation | **₹20,000** / **40%** (**−16 pp**) |
| 30% Target Example (Required / Gap / Achievable) | **₹13,000** / **₹5,000** / **40%** |

## 8. Installation Instructions

No package installation is required — CreditSteps has **zero external dependencies**.

- **Prerequisite (optional, for API & tests):** Node.js 20 or later (verified on Node.js `v24.15.0`).
- **Clone / extract** the repository folder (`creditsteps`).

## 9. How to Run the Application

### Option A — Static Browser Mode (GitHub Pages compatible)
Open `docs/index.html` directly in any modern browser. Every feature — dashboard, analysis, simulator, multi-card planner, roadmap, progress tracker, assistant, and exports — runs 100% locally without a server.

### Option B — Local Node.js API Mode
```bash
npm start
# or:
node server.js
```
Open `http://127.0.0.1:3100` in your browser. Go to **Settings → Backend Mode & API Parity** and click **Verify Calculation Against Local API** to confirm identical results between browser and Node.js across `/api/plan`, `/api/analyse`, `/api/simulate`, and `/api/roadmap`.

### Browser vs Local Backend Execution Matrix

| Feature | Browser (`docs/index.html`) | Local Node.js API (`server.js`) |
| :--- | :---: | :---: |
| Calculations, Simulator & Target Calculator | Yes | Yes (`POST /api/plan`, `/api/simulate`) |
| Credit Health Analysis | Yes | Yes (`POST /api/analyse`) |
| Multi-Card Planner & 90-Day Roadmap | Yes | Yes (`POST /api/roadmap`) |
| 7 Sample Demo Profiles | Yes | Yes (`GET /api/sample`, `/api/profiles`) |
| Health Diagnostics & Parity Check | Offline / Not needed | Yes (`GET /api/health`) |
| Opt-In `localStorage` & File Exports | Yes | In-memory only (no DB) |

## 10. API Endpoints

The local server binds to `127.0.0.1:3100` with strict security headers (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`), an 8 KiB body limit (`HTTP 413`), JSON content-type checks (`HTTP 415`), method enforcement (`HTTP 405`), and zero request-body logging.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Service status, version, storage mode, and endpoint list |
| `GET` | `/api/sample` | Default Asha flat profile (`?full=1` returns full multi-account schema) |
| `GET` | `/api/profiles` | All 7 fictional demo profiles |
| `POST` | `/api/plan` | Legacy-compatible core repayment plan (`{ profile, payment? }`) |
| `POST` | `/api/analyse` | Explainable credit health findings (`{ profile, payment? }`) |
| `POST` | `/api/simulate` | What-if simulation + target utilisation (`{ profile, payment?, targetUtilisation? }`) |
| `POST` | `/api/roadmap` | Multi-card allocation + 90-day roadmap (`{ profile, payment?, strategy? }`) |

### Example Requests

```bash
# Health check
curl http://127.0.0.1:3100/api/health

# Simulate ₹5,000 payment on default sample profile (Node.js)
node -e "fetch('http://127.0.0.1:3100/api/sample').then(r=>r.json()).then(profile=>fetch('http://127.0.0.1:3100/api/plan',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile,payment:5000})})).then(r=>r.json()).then(console.log)"
```

Expected response for `payment: 5000`:
```json
{
  "required": 5000,
  "gap": 0,
  "paused": false,
  "cap": 8000,
  "floor": 1000,
  "pay": 5000,
  "after": 23000,
  "now": 56,
  "projected": 46,
  "statementLeft": 3000,
  "spare": 3000
}
```

```bash
# Full simulation with 30% target utilisation
node -e "fetch('http://127.0.0.1:3100/api/sample?full=1').then(r=>r.json()).then(profile=>fetch('http://127.0.0.1:3100/api/simulate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({profile,targetUtilisation:30})})).then(r=>r.json()).then(r=>console.log(r.targetAnalysis))"
```

Error responses: `400` invalid JSON or validation error · `404` unknown route · `405` wrong HTTP method · `413` body > 8 KiB · `415` non-JSON `Content-Type`.

## 11. Testing Instructions & Actual Results

Run the automated test suite and `docs/` ↔ `dist/` sync verification:

```bash
npm run check
# or tests only:
node --test tests.js
```

### Actual Verification Output (Node.js `v24.15.0`)

```text
docs/ and dist/ are in sync (9 files).
ℹ tests 26
ℹ suites 0
ℹ pass 26
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 777.5625
```

Full per-test output is recorded in [TEST-RESULTS.txt](TEST-RESULTS.txt).

Additional static & unit checks verified:
- `node --check` passed on all 9 JavaScript source files.
- Cross-reference audit: 191 HTML IDs, 103 JS-referenced IDs, **0 missing IDs**, **0 missing relative paths**, **0 missing SVG sprite symbols**, **0 inline `on*=` handlers**, **0 `innerHTML` assignments**.
- CSS brace balance verified (`413` open / `413` close).
- Rule-based assistant verified across all 7 profiles × 9 questions × 2 languages (`126` replies + `9` intent-matching tests).
- ICS escaping/privacy (omits rupee amounts, skips past `VALARM` when `dueIn === 0`) and CSV formula-injection guard verified.

## 12. Privacy Considerations

- Strictly **in-memory by default**; reloading the page clears session edits.
- Browser `localStorage` is enabled **only after explicit user opt-in** in *Settings* or *Progress Tracker*, and can be wiped at any time via **Clear Saved Data**.
- Never collects PAN, Aadhaar, passwords, OTPs, bank account numbers, or full credit card numbers.
- No analytics scripts, cookies, third-party fonts, or backend database. External CIBIL/MITC links open only when clicked.
- Exported `.ics` calendar files omit financial amounts. Exported `.txt`, `.csv`, and `.json` files contain entered balances — keep them private.

## 13. Limitations

- Educational prototype only — does not connect to TransUnion CIBIL, Experian, Equifax, CRIF, or bank accounts.
- Does not compute official credit scores, exact issuer finance charges, GST on interest, late-payment penalties, or daily average balance interest.
- Multi-card illustrative interest difference uses simple monthly approximation (`remainingBalance × APR / 12`).
- Assumes no new purchases, refunds, limit revisions, or fee postings during the cycle.
- Live headless browser screenshot capture could not be executed in this environment because Chrome remote debugging (`DevToolsActivePort`) was disabled; please verify visually in Chrome/Edge on desktop and mobile after publishing.

## 14. Future Improvements

- Multi-month payoff amortisation curve with exact issuer daily-balance finance charge modelling (optional educational module).
- Additional regional Indian language packs beyond English and Hinglish.
- Optional Account Aggregator / encrypted backend sync *only* with formal security audit, regulatory compliance, and explicit user consent.
- End-to-end Playwright CI workflow for automated visual regression checks across desktop and mobile viewports.

## 15. Deployment & Repository Links

- **Live Demo (GitHub Pages):** https://prathameshchaudhari2004.github.io/creditsteps/
- **Source Repository:** https://github.com/Prathameshchaudhari2004/creditsteps
- **Project Presentation (PPTX):** [CreditSteps-SURE-Financial-Prathamesh-Chaudhari.pptx](presentation/CreditSteps-SURE-Financial-Prathamesh-Chaudhari.pptx) *(9-slide deck introducing Asha's baseline scenario and the initial 15-test prototype; upgraded to v2.0 in this repository with 26 passing tests, multi-card planning, and the 8-view dashboard.)*

### Official References

- [TransUnion CIBIL — Credit Score Factors FAQ](https://www.cibil.com/faq-brochure)
- [Free Annual TransUnion CIBIL Report](https://www.cibil.com/freecibilscore)
- [CIBIL Dispute Instructions](https://www.cibil.com/contact-us-faq)
- [SBI Card — Sample Issuer Terms & Finance Charges (MITC)](https://www.sbicard.com/en/most-important-terms-and-conditions.page)

---

### Author

**Prathamesh Tukaram Chaudhari**  
B.Tech Information Technology, Batch 2027  
NMIMS MPSTME, Shirpur
