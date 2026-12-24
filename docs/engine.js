/* Shared pure, side-effect-free calculation engine for browser and Node.js.
 * No external dependencies, network calls, storage, or logging.
 * Preserves legacy { defaults, validate, plan } API compatibility.
 */
(function (root) {
  'use strict';

  const MONEY_MAX = 100000000;
  const LOAN_TYPES = Object.freeze(['Education', 'Personal', 'Vehicle', 'Home', 'Consumer Durable', 'Other']);
  const MONETARY_KEYS = Object.freeze(['budget', 'emi', 'balance', 'limit', 'bill', 'minimum']);

  // Exact legacy default profile (Asha) — preserved for existing tests and /api/sample.
  const defaults = Object.freeze({
    budget: 12000,
    emi: 4000,
    balance: 28000,
    limit: 50000,
    bill: 8000,
    minimum: 1000,
    emiIn: 3,
    cardIn: 7,
    overdue: false,
    error: false,
    enquiries: 2
  });

  function freezeProfile(profile) {
    return Object.freeze({
      ...profile,
      cards: Object.freeze((profile.cards || []).map(c => Object.freeze({ ...c }))),
      loans: Object.freeze((profile.loans || []).map(l => Object.freeze({ ...l })))
    });
  }

  // Fictional demo profiles — never represent real individuals or bureau records.
  const SAMPLE_PROFILES = Object.freeze({
    base: freezeProfile({
      id: 'base',
      label: 'Monthly Budget (Asha)',
      shortLabel: 'Monthly Budget',
      description: 'Default demo profile with one credit card, one loan, and ₹12,000 repayment budget.',
      name: 'Asha',
      income: 40000,
      essentialExpenses: 25000,
      emergencySavings: 3000,
      deriveBudget: true,
      budget: 12000,
      creditScore: null,
      missedPayments: 0,
      enquiries: 2,
      overdue: false,
      error: false,
      cards: [
        { id: 'card-1', name: 'Everyday Rewards Card', limit: 50000, balance: 28000, bill: 8000, minimum: 1000, dueIn: 7, apr: 42 }
      ],
      loans: [
        { id: 'loan-1', name: 'Education Loan', type: 'Education', emi: 4000, outstanding: 180000, interestRate: 9.5, dueIn: 3 }
      ]
    }),
    short: freezeProfile({
      id: 'short',
      label: 'Tight Budget',
      shortLabel: 'Tight Budget',
      description: 'Repayment budget of ₹3,500 falls ₹1,500 short of required EMI and card minimum.',
      name: 'Rohan (Sample)',
      income: 28000,
      essentialExpenses: 22500,
      emergencySavings: 2000,
      deriveBudget: true,
      budget: 3500,
      creditScore: null,
      missedPayments: 0,
      enquiries: 2,
      overdue: false,
      error: false,
      cards: [
        { id: 'card-1', name: 'Everyday Rewards Card', limit: 50000, balance: 28000, bill: 8000, minimum: 1000, dueIn: 7, apr: 42 }
      ],
      loans: [
        { id: 'loan-1', name: 'Education Loan', type: 'Education', emi: 4000, outstanding: 180000, interestRate: 9.5, dueIn: 3 }
      ]
    }),
    high: freezeProfile({
      id: 'high',
      label: 'High Credit Utilisation',
      shortLabel: 'High Utilisation',
      description: 'Card balance uses 88% of the credit limit, demonstrating target utilisation planning.',
      name: 'Meera (Sample)',
      income: 55000,
      essentialExpenses: 32000,
      emergencySavings: 5000,
      deriveBudget: true,
      budget: 18000,
      creditScore: 668,
      missedPayments: 0,
      enquiries: 3,
      overdue: false,
      error: false,
      cards: [
        { id: 'card-1', name: 'Shopping Cashback Card', limit: 50000, balance: 44000, bill: 18000, minimum: 2200, dueIn: 5, apr: 42 }
      ],
      loans: [
        { id: 'loan-1', name: 'Personal Loan', type: 'Personal', emi: 6000, outstanding: 120000, interestRate: 11.5, dueIn: 10 }
      ]
    }),
    late: freezeProfile({
      id: 'late',
      label: 'Overdue Payment',
      shortLabel: 'Overdue Payment',
      description: 'An overdue obligation and a possible report mismatch pause extra payment simulations.',
      name: 'Vikram (Sample)',
      income: 40000,
      essentialExpenses: 25000,
      emergencySavings: 3000,
      deriveBudget: true,
      budget: 12000,
      creditScore: null,
      missedPayments: 1,
      enquiries: 2,
      overdue: true,
      error: true,
      cards: [
        { id: 'card-1', name: 'Everyday Rewards Card', limit: 50000, balance: 28000, bill: 8000, minimum: 1000, dueIn: 7, apr: 42 }
      ],
      loans: [
        { id: 'loan-1', name: 'Education Loan', type: 'Education', emi: 4000, outstanding: 180000, interestRate: 9.5, dueIn: 3 }
      ]
    }),
    multi: freezeProfile({
      id: 'multi',
      label: 'Multiple Credit Cards',
      shortLabel: 'Multiple Cards',
      description: 'Three credit cards with different APRs and two loans to compare Avalanche vs Snowball.',
      name: 'Priya (Sample)',
      income: 78000,
      essentialExpenses: 44000,
      emergencySavings: 8000,
      deriveBudget: true,
      budget: 26000,
      creditScore: 718,
      missedPayments: 0,
      enquiries: 1,
      overdue: false,
      error: false,
      cards: [
        { id: 'card-1', name: 'Everyday Rewards Card', limit: 60000, balance: 36000, bill: 14000, minimum: 1800, dueIn: 6, apr: 42 },
        { id: 'card-2', name: 'Cashback Card', limit: 40000, balance: 12000, bill: 6000, minimum: 600, dueIn: 12, apr: 36 },
        { id: 'card-3', name: 'Travel Card', limit: 80000, balance: 24000, bill: 8000, minimum: 1200, dueIn: 18, apr: 45 }
      ],
      loans: [
        { id: 'loan-1', name: 'Vehicle Loan', type: 'Vehicle', emi: 6500, outstanding: 210000, interestRate: 9.2, dueIn: 4 },
        { id: 'loan-2', name: 'Consumer Durable Loan', type: 'Consumer Durable', emi: 2500, outstanding: 22000, interestRate: 13.5, dueIn: 9 }
      ]
    }),
    none: freezeProfile({
      id: 'none',
      label: 'No Credit Card',
      shortLabel: 'No Credit Card',
      description: 'Loan-only profile where credit card utilisation is marked N/A.',
      name: 'Karthik (Sample)',
      income: 36000,
      essentialExpenses: 21000,
      emergencySavings: 3000,
      deriveBudget: true,
      budget: 12000,
      creditScore: null,
      missedPayments: 0,
      enquiries: 0,
      overdue: false,
      error: false,
      cards: [],
      loans: [
        { id: 'loan-1', name: 'Education Loan', type: 'Education', emi: 4000, outstanding: 95000, interestRate: 10.5, dueIn: 3 }
      ]
    }),
    healthy: freezeProfile({
      id: 'healthy',
      label: 'Healthy Repayment Profile',
      shortLabel: 'Healthy Profile',
      description: 'Low utilisation, full statement covered, zero overdue payments, and spare monthly cash.',
      name: 'Ananya (Sample)',
      income: 85000,
      essentialExpenses: 42000,
      emergencySavings: 15000,
      deriveBudget: true,
      budget: 28000,
      creditScore: 772,
      missedPayments: 0,
      enquiries: 0,
      overdue: false,
      error: false,
      cards: [
        { id: 'card-1', name: 'Everyday Rewards Card', limit: 150000, balance: 18000, bill: 18000, minimum: 900, dueIn: 14, apr: 39 }
      ],
      loans: [
        { id: 'loan-1', name: 'Vehicle Loan', type: 'Vehicle', emi: 8000, outstanding: 340000, interestRate: 8.7, dueIn: 5 }
      ]
    })
  });

  function formatINR(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
    const rounded = Math.round(value);
    const sign = rounded < 0 ? '−' : '';
    return sign + '₹' + Math.abs(rounded).toLocaleString('en-IN');
  }

  function formatPct(value, decimals = 1) {
    if (value === null || value === undefined || !Number.isFinite(value)) return 'N/A';
    const fixed = Number(value.toFixed(decimals));
    return fixed.toLocaleString('en-IN') + '%';
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function assertSafeInt(value, min, max, label) {
    if (!Number.isSafeInteger(value) || value < min || value > max) {
      throw Error('Enter whole numbers from ' + min.toLocaleString('en-IN') + ' to ' + max.toLocaleString('en-IN') + ' for ' + label + '.');
    }
  }

  function assertRate(value, label) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 100) {
      throw Error('Enter a valid interest rate from 0 to 100 for ' + label + '.');
    }
  }

  function sanitizeText(value, fallback, maxLen = 40) {
    if (typeof value !== 'string') return fallback;
    const cleaned = value.trim().slice(0, maxLen);
    return cleaned || fallback;
  }

  // Exact original validator — preserves legacy error messages and behavior.
  function validate(p) {
    if (!isPlainObject(p)) throw Error('Enter a repayment profile.');
    for (const key of [...MONETARY_KEYS, 'emiIn', 'cardIn', 'enquiries']) {
      const max = MONETARY_KEYS.includes(key) ? MONEY_MAX : key === 'enquiries' ? 99 : 31;
      if (!Number.isSafeInteger(p[key]) || p[key] < 0 || p[key] > max) {
        throw Error('Enter whole numbers from 0 to ' + max.toLocaleString('en-IN') + ' for ' + key + '.');
      }
    }
    if (typeof p.overdue !== 'boolean' || typeof p.error !== 'boolean') {
      throw Error('Select a valid credit report status.');
    }
    if (p.limit === 0 && p.balance > 0) {
      throw Error('Enter a positive card limit for an outstanding balance.');
    }
    if (p.bill > p.balance) {
      throw Error('Unpaid statement amount cannot exceed the current balance. Check your latest statement.');
    }
    if (p.minimum > p.bill) {
      throw Error('Minimum due cannot exceed the unpaid statement amount.');
    }
  }

  // Exact original pure plan function — returns exact 11 keys for API/test compatibility.
  function plan(p, proposed) {
    validate(p);
    // All amounts are whole rupees. Interest, new purchases and fees are excluded.
    const required = p.emi + p.minimum;
    const gap = Math.max(0, required - p.budget);
    const paused = p.overdue || gap > 0;
    const cap = paused ? 0 : Math.min(p.balance, p.budget - p.emi);
    const floor = paused ? 0 : p.minimum;
    if (proposed !== undefined && (!Number.isSafeInteger(proposed) || proposed < floor || proposed > cap)) {
      throw Error('Card payment must be within the available range.');
    }
    const pay = proposed === undefined ? cap : proposed;
    const after = p.balance - pay;
    const pct = n => (p.limit ? (n * 100) / p.limit : null);
    return {
      required,
      gap,
      paused,
      cap,
      floor,
      pay,
      after,
      now: pct(p.balance),
      projected: paused ? null : pct(after),
      statementLeft: Math.max(0, p.bill - pay),
      spare: paused ? null : p.budget - p.emi - pay
    };
  }

  function validateCard(card, index) {
    if (!isPlainObject(card)) throw Error('Card ' + (index + 1) + ' must be a valid object.');
    const label = 'card ' + (index + 1);
    assertSafeInt(card.limit, 0, MONEY_MAX, label + ' limit');
    assertSafeInt(card.balance, 0, MONEY_MAX, label + ' balance');
    assertSafeInt(card.bill, 0, MONEY_MAX, label + ' statement amount');
    assertSafeInt(card.minimum, 0, MONEY_MAX, label + ' minimum due');
    assertSafeInt(card.dueIn, 0, 31, label + ' due date offset');
    const apr = card.apr === undefined ? 40 : card.apr;
    assertRate(apr, label + ' interest rate');
    if (card.limit === 0 && card.balance > 0) {
      throw Error('Enter a positive credit limit for ' + sanitizeText(card.name, label) + '.');
    }
    if (card.bill > card.balance) {
      throw Error('Statement amount cannot exceed current balance for ' + sanitizeText(card.name, label) + '.');
    }
    if (card.minimum > card.bill) {
      throw Error('Minimum due cannot exceed unpaid statement for ' + sanitizeText(card.name, label) + '.');
    }
    return {
      id: sanitizeText(card.id, 'card-' + (index + 1), 32),
      name: sanitizeText(card.name, 'Credit Card ' + (index + 1), 40),
      limit: card.limit,
      balance: card.balance,
      bill: card.bill,
      minimum: card.minimum,
      dueIn: card.dueIn,
      apr: Math.round(apr * 100) / 100
    };
  }

  function validateLoan(loan, index) {
    if (!isPlainObject(loan)) throw Error('Loan ' + (index + 1) + ' must be a valid object.');
    const label = 'loan ' + (index + 1);
    assertSafeInt(loan.emi, 0, MONEY_MAX, label + ' EMI');
    const outstanding = loan.outstanding === undefined ? 0 : loan.outstanding;
    assertSafeInt(outstanding, 0, MONEY_MAX, label + ' outstanding amount');
    assertSafeInt(loan.dueIn, 0, 31, label + ' due date offset');
    const interestRate = loan.interestRate === undefined ? 10 : loan.interestRate;
    assertRate(interestRate, label + ' interest rate');
    const rawType = typeof loan.type === 'string' ? loan.type.trim() : 'Other';
    const type = LOAN_TYPES.includes(rawType) ? rawType : 'Other';
    return {
      id: sanitizeText(loan.id, 'loan-' + (index + 1), 32),
      name: sanitizeText(loan.name, 'Loan ' + (index + 1), 40),
      type,
      emi: loan.emi,
      outstanding,
      interestRate: Math.round(interestRate * 100) / 100,
      dueIn: loan.dueIn
    };
  }

  // Accepts either a legacy flat profile or an enriched multi-card / multi-loan profile.
  function normalizeProfile(raw) {
    if (!isPlainObject(raw)) throw Error('Enter a valid financial profile.');
    const hasAccounts = Array.isArray(raw.cards) || Array.isArray(raw.loans);

    let cards = [];
    let loans = [];
    if (hasAccounts) {
      if (raw.cards !== undefined && !Array.isArray(raw.cards)) {
        throw Error('Cards list must be an array.');
      }
      if (raw.loans !== undefined && !Array.isArray(raw.loans)) {
        throw Error('Loans list must be an array.');
      }
      if ((raw.cards || []).length > 10) throw Error('Up to 10 credit cards are supported.');
      if ((raw.loans || []).length > 10) throw Error('Up to 10 loans are supported.');
      cards = (raw.cards || []).map(validateCard);
      loans = (raw.loans || []).map(validateLoan);
    } else {
      // Legacy flat single-card / single-loan format.
      validate(raw);
      if (raw.limit > 0 || raw.balance > 0 || raw.bill > 0 || raw.minimum > 0) {
        cards.push(validateCard({
          id: 'card-1',
          name: 'Credit Card',
          limit: raw.limit,
          balance: raw.balance,
          bill: raw.bill,
          minimum: raw.minimum,
          dueIn: raw.cardIn,
          apr: 42
        }, 0));
      }
      if (raw.emi > 0) {
        loans.push(validateLoan({
          id: 'loan-1',
          name: 'Loan EMI',
          type: 'Education',
          emi: raw.emi,
          outstanding: 0,
          interestRate: 10,
          dueIn: raw.emiIn
        }, 0));
      }
    }

    const overdue = raw.overdue;
    const error = raw.error;
    if (typeof overdue !== 'boolean' || typeof error !== 'boolean') {
      throw Error('Select a valid credit report status.');
    }

    const enquiries = raw.enquiries === undefined ? 0 : raw.enquiries;
    assertSafeInt(enquiries, 0, 99, 'recent applications');

    const missedPayments = raw.missedPayments === undefined ? 0 : raw.missedPayments;
    assertSafeInt(missedPayments, 0, 60, 'previous missed payments');

    let creditScore = null;
    if (raw.creditScore !== undefined && raw.creditScore !== null && raw.creditScore !== '') {
      assertSafeInt(raw.creditScore, 300, 900, 'user-reported credit score');
      creditScore = raw.creditScore;
    }

    const hasIncomeFields = raw.income !== undefined && raw.income !== null;
    let income = null;
    let essentialExpenses = null;
    let emergencySavings = null;
    let derivedBudget = null;
    let incomeShortfall = 0;
    const deriveBudget = Boolean(hasIncomeFields && raw.deriveBudget === true);

    if (hasIncomeFields) {
      assertSafeInt(raw.income, 0, MONEY_MAX, 'monthly income');
      essentialExpenses = raw.essentialExpenses === undefined ? 0 : raw.essentialExpenses;
      emergencySavings = raw.emergencySavings === undefined ? 0 : raw.emergencySavings;
      assertSafeInt(essentialExpenses, 0, MONEY_MAX, 'essential monthly expenses');
      assertSafeInt(emergencySavings, 0, MONEY_MAX, 'emergency savings allocation');
      income = raw.income;
      const net = income - essentialExpenses - emergencySavings;
      derivedBudget = Math.max(0, net);
      incomeShortfall = Math.max(0, -net);
    }

    let budget;
    if (deriveBudget) {
      budget = derivedBudget;
    } else {
      assertSafeInt(raw.budget, 0, MONEY_MAX, 'available repayment budget');
      budget = raw.budget;
    }

    const totalLimit = cards.reduce((sum, c) => sum + c.limit, 0);
    const totalBalance = cards.reduce((sum, c) => sum + c.balance, 0);
    const totalBill = cards.reduce((sum, c) => sum + c.bill, 0);
    const totalMinimum = cards.reduce((sum, c) => sum + c.minimum, 0);
    const totalEmi = loans.reduce((sum, l) => sum + l.emi, 0);
    const totalLoanOutstanding = loans.reduce((sum, l) => sum + l.outstanding, 0);

    for (const [label, sum] of [
      ['total credit limit', totalLimit],
      ['total card balance', totalBalance],
      ['total statement amount', totalBill],
      ['total minimum due', totalMinimum],
      ['total EMI', totalEmi],
      ['total loan outstanding', totalLoanOutstanding]
    ]) {
      if (!Number.isSafeInteger(sum) || sum > MONEY_MAX) {
        throw Error('Combined ' + label + ' exceeds the supported limit of ' + formatINR(MONEY_MAX) + '.');
      }
    }

    const earliestCardDue = cards.filter(c => c.bill > 0).length
      ? Math.min(...cards.filter(c => c.bill > 0).map(c => c.dueIn))
      : cards.length
        ? Math.min(...cards.map(c => c.dueIn))
        : (Number.isSafeInteger(raw.cardIn) ? raw.cardIn : 7);

    const earliestLoanDue = loans.filter(l => l.emi > 0).length
      ? Math.min(...loans.filter(l => l.emi > 0).map(l => l.dueIn))
      : loans.length
        ? Math.min(...loans.map(l => l.dueIn))
        : (Number.isSafeInteger(raw.emiIn) ? raw.emiIn : 3);

    const flat = {
      budget,
      emi: totalEmi,
      balance: totalBalance,
      limit: totalLimit,
      bill: totalBill,
      minimum: totalMinimum,
      emiIn: earliestLoanDue,
      cardIn: earliestCardDue,
      overdue,
      error,
      enquiries
    };

    const combinedUtilisation = totalLimit > 0 ? (totalBalance * 100) / totalLimit : null;
    const weightedApr = totalBalance > 0
      ? cards.reduce((sum, c) => sum + c.balance * c.apr, 0) / totalBalance
      : null;

    return {
      id: sanitizeText(raw.id, 'custom', 32),
      label: sanitizeText(raw.label, 'Custom Profile', 60),
      name: sanitizeText(raw.name, 'User', 60),
      income,
      essentialExpenses,
      emergencySavings,
      deriveBudget,
      derivedBudget,
      incomeShortfall,
      budget,
      creditScore,
      missedPayments,
      enquiries,
      overdue,
      error,
      cards,
      loans,
      totals: {
        totalLimit,
        totalBalance,
        totalBill,
        totalMinimum,
        totalEmi,
        totalLoanOutstanding,
        combinedUtilisation,
        weightedApr,
        requiredObligations: totalEmi + totalMinimum,
        cardCount: cards.length,
        loanCount: loans.length
      },
      flat
    };
  }

  function cloneSample(key) {
    const src = SAMPLE_PROFILES[key] || SAMPLE_PROFILES.base;
    return {
      ...src,
      cards: src.cards.map(c => ({ ...c })),
      loans: src.loans.map(l => ({ ...l }))
    };
  }

  function calculateTargetUtilisation(rawProfile, targetPct = 30, affordableOverride) {
    const p = normalizeProfile(rawProfile);
    if (typeof targetPct !== 'number' || !Number.isFinite(targetPct) || targetPct < 0 || targetPct > 100) {
      throw Error('Enter a target utilisation percentage between 0 and 100.');
    }
    const basePlan = plan(p.flat);
    const { totalLimit, totalBalance, combinedUtilisation } = p.totals;

    if (totalLimit === 0) {
      return {
        applicable: false,
        reason: 'No credit card limit entered. Target utilisation applies only when you have an active card limit.',
        targetPct
      };
    }

    const targetBalance = Math.floor((totalLimit * targetPct) / 100);
    const requiredPayment = Math.max(0, totalBalance - targetBalance);
    const affordablePayment = affordableOverride !== undefined
      ? Math.max(0, Math.min(totalBalance, affordableOverride))
      : basePlan.cap;

    if (basePlan.paused) {
      return {
        applicable: true,
        paused: true,
        targetPct,
        currentUtilisation: combinedUtilisation,
        targetBalance,
        requiredPayment,
        affordablePayment: 0,
        remainingTargetGap: requiredPayment,
        achievableBalance: totalBalance,
        achievableUtilisation: combinedUtilisation,
        alreadyMet: totalBalance <= targetBalance,
        canMeetTarget: false,
        note: 'Target is a user preference, not an official CIBIL rule. Resolve overdue or budget shortfall first.'
      };
    }

    const remainingTargetGap = Math.max(0, requiredPayment - affordablePayment);
    const achievableBalance = Math.max(0, totalBalance - affordablePayment);
    const achievableUtilisation = (achievableBalance * 100) / totalLimit;
    const alreadyMet = totalBalance <= targetBalance;
    const canMeetTarget = affordablePayment >= requiredPayment;

    return {
      applicable: true,
      paused: false,
      targetPct,
      currentUtilisation: combinedUtilisation,
      targetBalance,
      requiredPayment,
      affordablePayment,
      remainingTargetGap,
      achievableBalance,
      achievableUtilisation,
      alreadyMet,
      canMeetTarget,
      note: 'Target is a user preference, not an official CIBIL scoring rule.'
    };
  }

  function simulatePayment(rawProfile, proposedPayment, targetPct = 30) {
    const p = normalizeProfile(rawProfile);
    const summary = plan(p.flat, proposedPayment);
    const targetAnalysis = calculateTargetUtilisation(p, targetPct, summary.cap);
    const reductionPoints = summary.now !== null && summary.projected !== null
      ? Math.max(0, summary.now - summary.projected)
      : null;

    const warnings = [];
    if (p.overdue) warnings.push('Overdue payment reported. Confirm the updated total with your lender before planning extra payments.');
    if (summary.gap > 0) warnings.push('Budget is ' + formatINR(summary.gap) + ' short of required EMI and card minimum obligations (' + formatINR(summary.required) + ').');
    if (p.incomeShortfall > 0) warnings.push('Essential expenses and emergency savings exceed monthly income by ' + formatINR(p.incomeShortfall) + '.');
    if (!summary.paused && p.totals.totalLimit > 0 && summary.now > 100) warnings.push('Current balance exceeds credit limit (' + formatPct(summary.now) + '). Contact the card issuer regarding possible over-limit charges.');
    if (!summary.paused && summary.statementLeft > 0) warnings.push(formatINR(summary.statementLeft) + ' of the unpaid statement remains after this payment. Revolving balances typically attract finance charges.');

    return {
      ...summary,
      profileName: p.name,
      currentBalance: p.totals.totalBalance,
      totalLimit: p.totals.totalLimit,
      totalEmi: p.totals.totalEmi,
      totalBill: p.totals.totalBill,
      totalMinimum: p.totals.totalMinimum,
      proposedPayment: summary.pay,
      remainingBalance: summary.after,
      reductionPoints,
      remainingStatement: summary.statementLeft,
      budgetAfterPayment: summary.spare,
      overLimit: summary.now !== null && summary.now > 100,
      interestWarning: !summary.paused && summary.statementLeft > 0,
      targetAnalysis,
      warnings,
      assumptions: [
        'Assumes fixed credit limits and no new card transactions, fees, or interest during the current billing cycle.',
        'Minimum payment is already included in the unpaid statement bill and is never double-counted.',
        'Lenders may report balances to credit bureaus on the statement date rather than the payment due date.'
      ]
    };
  }

  function allocateCards(cards, strategy, totalCardPayment, paused) {
    const mode = strategy === 'snowball' ? 'snowball' : 'avalanche';
    const items = cards.map(c => ({
      cardId: c.id,
      name: c.name,
      limit: c.limit,
      apr: c.apr,
      dueIn: c.dueIn,
      outstanding: c.balance,
      bill: c.bill,
      minimum: c.minimum,
      extraPayment: 0,
      totalPayment: 0,
      remainingBalance: c.balance,
      currentUtilisation: c.limit > 0 ? (c.balance * 100) / c.limit : null,
      estimatedUtilisation: c.limit > 0 ? (c.balance * 100) / c.limit : null,
      statementLeft: c.bill,
      utilisationReduction: 0,
      priorityRank: null,
      priorityReason: ''
    }));

    if (!paused && items.length > 0) {
      const totalMin = items.reduce((s, c) => s + c.minimum, 0);
      let extraPool = Math.max(0, totalCardPayment - totalMin);

      for (const item of items) {
        item.totalPayment = item.minimum;
        item.remainingBalance = item.outstanding - item.minimum;
      }

      const eligible = items
        .filter(item => item.remainingBalance > 0)
        .sort((a, b) => {
          if (mode === 'avalanche') {
            if (b.apr !== a.apr) return b.apr - a.apr;
            if (b.remainingBalance !== a.remainingBalance) return b.remainingBalance - a.remainingBalance;
            return a.dueIn - b.dueIn;
          }
          // snowball
          if (a.remainingBalance !== b.remainingBalance) return a.remainingBalance - b.remainingBalance;
          if (b.apr !== a.apr) return b.apr - a.apr;
          return a.dueIn - b.dueIn;
        });

      eligible.forEach((item, idx) => {
        item.priorityRank = idx + 1;
        item.priorityReason = mode === 'avalanche'
          ? 'APR ' + item.apr + '% (higher interest rate first)'
          : 'Remaining balance ' + formatINR(item.remainingBalance) + ' (smaller balance first)';
        if (extraPool > 0) {
          const extra = Math.min(extraPool, item.remainingBalance);
          item.extraPayment = extra;
          item.totalPayment += extra;
          item.remainingBalance -= extra;
          extraPool -= extra;
        }
      });

      for (const item of items) {
        item.statementLeft = Math.max(0, item.bill - item.totalPayment);
        item.estimatedUtilisation = item.limit > 0 ? (item.remainingBalance * 100) / item.limit : null;
        item.utilisationReduction = item.currentUtilisation !== null && item.estimatedUtilisation !== null
          ? Math.max(0, item.currentUtilisation - item.estimatedUtilisation)
          : null;
      }
    }

    const totalAllocated = items.reduce((s, c) => s + c.totalPayment, 0);
    const totalRemaining = items.reduce((s, c) => s + c.remainingBalance, 0);
    const totalLimit = items.reduce((s, c) => s + c.limit, 0);
    const estimatedMonthlyInterest = items.reduce(
      (s, c) => s + (c.remainingBalance * (c.apr / 100)) / 12,
      0
    );

    return {
      strategy: mode,
      allocations: items,
      totalAllocated,
      totalMinimumPaid: paused ? 0 : items.reduce((s, c) => s + c.minimum, 0),
      totalExtraPaid: items.reduce((s, c) => s + c.extraPayment, 0),
      totalRemaining,
      combinedProjectedUtilisation: totalLimit > 0 ? (totalRemaining * 100) / totalLimit : null,
      estimatedMonthlyInterest: Math.round(estimatedMonthlyInterest)
    };
  }

  function planMultiCard(rawProfile, strategy = 'avalanche', totalCardPaymentOverride) {
    const p = normalizeProfile(rawProfile);
    if (strategy !== 'avalanche' && strategy !== 'snowball') {
      throw Error('Strategy must be either "avalanche" or "snowball".');
    }
    const basePlan = plan(p.flat, totalCardPaymentOverride);
    const selected = allocateCards(p.cards, strategy, basePlan.pay, basePlan.paused);
    const avalanche = allocateCards(p.cards, 'avalanche', basePlan.pay, basePlan.paused);
    const snowball = allocateCards(p.cards, 'snowball', basePlan.pay, basePlan.paused);

    const upcomingOrder = [];
    for (const loan of p.loans) {
      if (loan.emi > 0) {
        upcomingOrder.push({
          kind: 'loan',
          id: loan.id,
          name: loan.name,
          subtitle: loan.type + ' Loan · ' + loan.interestRate + '% p.a.',
          amount: loan.emi,
          minimum: loan.emi,
          dueIn: loan.dueIn
        });
      }
    }
    for (const card of p.cards) {
      if (card.bill > 0 || card.minimum > 0) {
        upcomingOrder.push({
          kind: 'card',
          id: card.id,
          name: card.name,
          subtitle: 'Statement ' + formatINR(card.bill) + ' · Min ' + formatINR(card.minimum),
          amount: card.bill,
          minimum: card.minimum,
          dueIn: card.dueIn
        });
      }
    }
    upcomingOrder.sort((a, b) => a.dueIn - b.dueIn || (a.kind === 'loan' ? -1 : 1));

    const firstAvalanche = avalanche.allocations.find(a => a.priorityRank === 1) || null;
    const firstSnowball = snowball.allocations.find(a => a.priorityRank === 1) || null;
    const interestDiff = snowball.estimatedMonthlyInterest - avalanche.estimatedMonthlyInterest;

    return {
      strategy,
      paused: basePlan.paused,
      overdue: p.overdue,
      requiredObligations: basePlan.required,
      fundingGap: basePlan.gap,
      budget: p.budget,
      totalEmi: p.totals.totalEmi,
      totalBalance: p.totals.totalBalance,
      totalLimit: p.totals.totalLimit,
      totalBill: p.totals.totalBill,
      totalMinimum: p.totals.totalMinimum,
      availableForCards: basePlan.cap,
      minPayment: basePlan.floor,
      proposedTotalPayment: basePlan.pay,
      spareAfterPlan: basePlan.spare,
      combinedCurrentUtilisation: p.totals.combinedUtilisation,
      combinedProjectedUtilisation: basePlan.paused ? null : selected.combinedProjectedUtilisation,
      allocations: selected.allocations,
      totalAllocated: selected.totalAllocated,
      totalExtraPaid: selected.totalExtraPaid,
      totalRemaining: selected.totalRemaining,
      estimatedMonthlyInterest: selected.estimatedMonthlyInterest,
      upcomingOrder,
      strategyComparison: {
        avalanche: {
          name: 'Debt Avalanche',
          firstCard: firstAvalanche ? firstAvalanche.name : null,
          firstApr: firstAvalanche ? firstAvalanche.apr : null,
          estimatedMonthlyInterest: avalanche.estimatedMonthlyInterest,
          advantages: 'Reduces higher-APR balances first after covering required payments, which can lower illustrative interest cost over time.',
          limitations: 'Progress can feel slower if the highest-APR card also carries the largest balance.'
        },
        snowball: {
          name: 'Debt Snowball',
          firstCard: firstSnowball ? firstSnowball.name : null,
          firstBalance: firstSnowball ? firstSnowball.outstanding : null,
          estimatedMonthlyInterest: snowball.estimatedMonthlyInterest,
          advantages: 'Targets smaller remaining balances first, which can clear individual accounts sooner and build repayment momentum.',
          limitations: 'May leave higher-APR balances revolving longer, potentially increasing total interest charges.'
        },
        monthlyInterestDifference: interestDiff,
        note: 'Estimated monthly interest is an illustrative approximation (remaining balance × APR / 12) assuming revolving interest applies. Actual issuer finance charges depend on statement cycles and grace periods. Neither strategy is universally optimal.'
      }
    };
  }

  function analyseProfile(rawProfile, proposedPayment) {
    const p = normalizeProfile(rawProfile);
    const sim = plan(p.flat, proposedPayment);
    const findings = [];

    // 1. Overdue obligations
    if (p.overdue) {
      findings.push({
        id: 'overdue-status',
        category: 'Overdue Obligations',
        title: 'An overdue payment requires immediate attention',
        priority: 'urgent',
        whyItMatters: 'Unresolved overdue dues can lead to late fees, account restrictions, and negative payment history marks on your credit report.',
        suggestedAction: 'Contact your lender today to confirm the exact overdue amount (including any fees or interest) and arrange payment before simulating extra card repayments.',
        calculation: 'Overdue flag: Yes · Optional payment simulation is paused until overdue obligations are cleared.',
        assumption: 'CreditSteps does not know exact late charges or issuer grace periods; confirm figures directly on your lender statement.'
      });
    } else {
      findings.push({
        id: 'overdue-status',
        category: 'Overdue Obligations',
        title: 'No currently overdue accounts reported',
        priority: 'on_track',
        whyItMatters: 'Staying current on due dates protects your payment history and prevents compounding late fees.',
        suggestedAction: 'Keep calendar reminders active at least one day before each due date and verify funds are in place before auto-debit or payment.',
        calculation: 'Overdue flag: No · Required obligations this cycle: ' + formatINR(sim.required) + '.',
        assumption: 'Based strictly on the self-reported overdue toggle in your profile.'
      });
    }

    // 2. Payment history (previous missed payments)
    if (p.missedPayments > 0) {
      findings.push({
        id: 'payment-history',
        category: 'Payment History',
        title: p.missedPayments + ' previous missed ' + (p.missedPayments === 1 ? 'payment' : 'payments') + ' recorded',
        priority: p.missedPayments >= 2 ? 'urgent' : 'attention',
        whyItMatters: 'Past missed payments stay visible on credit reports for years and make consistent future on-time payments especially important.',
        suggestedAction: 'Prioritise paying at least every loan EMI and card minimum on time going forward. Set up reminders or lender auto-debit if affordable.',
        calculation: 'Self-reported missed payments: ' + p.missedPayments + '.',
        assumption: 'Educational planning rule: any past missed payment triggers a habit-building reminder; actual bureau impact depends on delinquency severity and recency.'
      });
    } else {
      findings.push({
        id: 'payment-history',
        category: 'Payment History',
        title: 'No past missed payments reported',
        priority: 'on_track',
        whyItMatters: 'Consistent on-time repayment is widely described by credit bureaus as a foundational credit health habit.',
        suggestedAction: 'Maintain your repayment buffer and verify lender payment confirmation receipts after each cycle.',
        calculation: 'Self-reported missed payments: 0.',
        assumption: 'Based on user-entered history; confirm your official credit report periodically for accuracy.'
      });
    }

    // 3. Repayment affordability
    if (sim.gap > 0) {
      findings.push({
        id: 'affordability',
        category: 'Repayment Affordability',
        title: 'Monthly budget is ' + formatINR(sim.gap) + ' short of required dues',
        priority: 'urgent',
        whyItMatters: 'When available cash cannot cover EMIs plus card minimums, there is a high risk of missed payments or late fees.',
        suggestedAction: 'Pause extra payment plans, review non-essential spending, and contact lenders proactively before the due date to discuss payment options.',
        calculation: 'Required = EMI (' + formatINR(p.totals.totalEmi) + ') + Card Min (' + formatINR(p.totals.totalMinimum) + ') = ' + formatINR(sim.required) + ' vs Available Budget ' + formatINR(p.budget) + ' → Shortfall: ' + formatINR(sim.gap) + '.',
        assumption: 'Assumes the available repayment budget is strictly after essential living costs and emergency savings.'
      });
    } else if (!sim.paused && p.totals.totalBill > 0 && sim.statementLeft > 0) {
      findings.push({
        id: 'affordability',
        category: 'Repayment Affordability',
        title: 'Planned payment leaves ' + formatINR(sim.statementLeft) + ' of the statement unpaid',
        priority: 'attention',
        whyItMatters: 'Paying less than the full unpaid statement typically triggers revolving finance charges on the remaining balance and may cancel the interest-free period.',
        suggestedAction: 'If your cash flow permits, increase the planned card payment to ' + formatINR(Math.min(sim.cap, p.totals.totalBill)) + ' to cover the full statement.',
        calculation: 'Statement Bill ' + formatINR(p.totals.totalBill) + ' − Planned Payment ' + formatINR(sim.pay) + ' = ' + formatINR(sim.statementLeft) + ' remaining.',
        assumption: 'Minimum due is already inside the statement bill and is not double-counted. Check issuer MITC for exact finance charge rules.'
      });
    } else if (p.incomeShortfall > 0) {
      findings.push({
        id: 'affordability',
        category: 'Repayment Affordability',
        title: 'Expenses and savings exceed monthly income by ' + formatINR(p.incomeShortfall),
        priority: 'urgent',
        whyItMatters: 'Allocating more than you earn is unsustainable and can quickly lead to borrowing cycles or missed payments.',
        suggestedAction: 'Rebalance essential expenses or temporarily adjust your emergency savings allocation before committing to optional extra payments.',
        calculation: 'Income ' + formatINR(p.income) + ' − Essentials ' + formatINR(p.essentialExpenses) + ' − Savings ' + formatINR(p.emergencySavings) + ' = −' + formatINR(p.incomeShortfall) + '.',
        assumption: 'Educational cash-flow check based on the monthly figures you entered.'
      });
    } else {
      findings.push({
        id: 'affordability',
        category: 'Repayment Affordability',
        title: 'Required obligations fit within your repayment budget',
        priority: 'on_track',
        whyItMatters: 'Covering EMIs and card statements from existing cash flow avoids late fees and reduces reliance on revolving credit.',
        suggestedAction: p.totals.totalBill > 0
          ? 'Complete the planned ' + formatINR(sim.pay) + ' card payment and ' + formatINR(p.totals.totalEmi) + ' EMI before their due dates.'
          : 'Continue keeping an emergency buffer and paying your loan EMIs on time.',
        calculation: 'Budget ' + formatINR(p.budget) + ' − EMI ' + formatINR(p.totals.totalEmi) + ' − Card Payment ' + formatINR(sim.pay) + ' = ' + formatINR(sim.spare) + ' spare.',
        assumption: 'Assumes the stated budget is available before the earliest due date.'
      });
    }

    // 4. Credit utilisation
    if (p.totals.totalLimit === 0) {
      findings.push({
        id: 'utilisation',
        category: 'Credit Utilisation',
        title: 'No credit card active — utilisation is N/A',
        priority: 'informational',
        whyItMatters: 'Card utilisation only applies when you hold revolving credit limits. Without cards, timely loan repayment and report accuracy remain your core focus.',
        suggestedAction: 'Continue paying loans on schedule and review your credit report periodically. You do not need to open a card solely for this planner.',
        calculation: 'Combined credit limit: ₹0 → Utilisation ratio is undefined (N/A).',
        assumption: 'Reflects the accounts entered in this session.'
      });
    } else {
      const util = p.totals.combinedUtilisation;
      const highestCard = p.cards.reduce((max, c) => {
        const u = c.limit > 0 ? (c.balance * 100) / c.limit : 0;
        return !max || u > max.util ? { card: c, util: u } : max;
      }, null);

      if (util > 100) {
        findings.push({
          id: 'utilisation',
          category: 'Credit Utilisation',
          title: 'Over-limit balance detected (' + formatPct(util) + ' utilisation)',
          priority: 'urgent',
          whyItMatters: 'Balances above your credit limit indicate heavy credit strain and may trigger over-limit fees or declined transactions.',
          suggestedAction: 'Confirm any over-limit charges with your card issuer and prioritise bringing the balance below the limit as safely as your budget allows.',
          calculation: formatINR(p.totals.totalBalance) + ' ÷ ' + formatINR(p.totals.totalLimit) + ' = ' + formatPct(util) + ' (actual ratio, never capped at 100%).',
          assumption: 'Educational planning rule: over 100% is flagged urgent. Actual reporting timing depends on your issuer.'
        });
      } else if (util > 50) {
        findings.push({
          id: 'utilisation',
          category: 'Credit Utilisation',
          title: 'High combined credit utilisation (' + formatPct(util) + ')',
          priority: 'attention',
          whyItMatters: 'Using a large portion of your available credit limit leaves little buffer and is commonly viewed as elevated revolving usage.',
          suggestedAction: sim.paused
            ? 'First resolve overdue or shortfall issues, then work toward lowering card balances over time.'
            : 'Paying ' + formatINR(sim.pay) + ' lowers combined utilisation from ' + formatPct(util) + ' to ' + formatPct(sim.projected) + ' (' + formatPct(util - sim.projected) + ' pp drop).',
          calculation: formatINR(p.totals.totalBalance) + ' ÷ ' + formatINR(p.totals.totalLimit) + ' = ' + formatPct(util) + (sim.projected !== null ? ' → after payment: ' + formatINR(sim.after) + ' ÷ ' + formatINR(p.totals.totalLimit) + ' = ' + formatPct(sim.projected) : '') + '.',
          assumption: '30% and 50% are educational planning guidelines only — not official CIBIL thresholds or score rules.'
        });
      } else if (util > 30) {
        findings.push({
          id: 'utilisation',
          category: 'Credit Utilisation',
          title: 'Moderate credit utilisation (' + formatPct(util) + ')',
          priority: 'attention',
          whyItMatters: 'Keeping revolving card balances modest relative to limits gives more financial breathing room and helps limit interest exposure.',
          suggestedAction: sim.paused
            ? 'Resolve urgent obligations first, then aim to pay down balances gradually as budget allows.'
            : 'Your planned payment of ' + formatINR(sim.pay) + ' brings utilisation down to ' + formatPct(sim.projected) + '.',
          calculation: formatINR(p.totals.totalBalance) + ' ÷ ' + formatINR(p.totals.totalLimit) + ' = ' + formatPct(util) + '.',
          assumption: '30% is a widely cited educational planning rule, not a fixed official CIBIL cut-off.'
        });
      } else {
        findings.push({
          id: 'utilisation',
          category: 'Credit Utilisation',
          title: 'Credit utilisation is currently low (' + formatPct(util) + ')',
          priority: 'on_track',
          whyItMatters: 'Low utilisation helps preserve available credit buffer and typically accompanies manageable monthly statements.',
          suggestedAction: 'Keep paying statements in full when possible so balances remain comfortable across billing cycles.',
          calculation: formatINR(p.totals.totalBalance) + ' ÷ ' + formatINR(p.totals.totalLimit) + ' = ' + formatPct(util) + '.',
          assumption: 'Educational planning band (≤ 30% used as an on-track benchmark, not an official CIBIL rule).'
        });
      }

      if (p.cards.length > 1 && highestCard && highestCard.util > 50 && util <= 50) {
        findings.push({
          id: 'single-card-utilisation',
          category: 'Credit Utilisation',
          title: highestCard.card.name + ' is individually at ' + formatPct(highestCard.util),
          priority: 'attention',
          whyItMatters: 'Even when combined utilisation looks balanced, one heavily used card can create higher interest exposure and tighter headroom on that account.',
          suggestedAction: 'Check the Repayment Planner to direct affordable extra funds toward high-utilisation or high-APR cards after covering minimums.',
          calculation: formatINR(highestCard.card.balance) + ' ÷ ' + formatINR(highestCard.card.limit) + ' = ' + formatPct(highestCard.util) + '.',
          assumption: 'Individual-card check is an educational guideline; bureau models vary in how they weigh per-card vs combined usage.'
        });
      }
    }

    // 5. Recent credit applications (hard enquiries)
    if (p.enquiries >= 3) {
      findings.push({
        id: 'enquiries',
        category: 'Recent Applications',
        title: p.enquiries + ' credit applications entered in the last 90 days',
        priority: 'attention',
        whyItMatters: 'Frequent loan or card applications create multiple hard enquiries in a short window, which can signal short-term credit demand.',
        suggestedAction: 'Pause non-essential applications for a few months and compare eligibility carefully before applying again.',
        calculation: 'Self-reported applications in last 90 days: ' + p.enquiries + ' (planning threshold: 2+ triggers a reminder).',
        assumption: 'The 90-day lookback and 2-application threshold are CreditSteps educational reminders, independent of bureau scoring formulas.'
      });
    } else if (p.enquiries >= 2) {
      findings.push({
        id: 'enquiries',
        category: 'Recent Applications',
        title: p.enquiries + ' recent credit applications in 90 days',
        priority: 'informational',
        whyItMatters: 'Each formal application usually adds a lender enquiry to your report. Spacing out applications helps keep your profile steady.',
        suggestedAction: 'Avoid applying for unnecessary new credit right now while you focus on existing repayments.',
        calculation: 'Self-reported applications in last 90 days: ' + p.enquiries + '.',
        assumption: 'Product reminder rule only; checking your own credit report is a soft enquiry and does not hurt your score.'
      });
    } else {
      findings.push({
        id: 'enquiries',
        category: 'Recent Applications',
        title: 'Recent credit applications are low (' + p.enquiries + ')',
        priority: 'on_track',
        whyItMatters: 'Minimal recent enquiries avoid adding avoidable hard-enquiry pressure on your credit file.',
        suggestedAction: 'Continue applying only when a credit product fits a genuine planned need and repayment budget.',
        calculation: 'Self-reported applications in last 90 days: ' + p.enquiries + '.',
        assumption: 'Based on your self-reported 90-day application count.'
      });
    }

    // 6. Possible credit report discrepancies
    if (p.error) {
      findings.push({
        id: 'report-errors',
        category: 'Report Accuracy',
        title: 'Possible credit report discrepancy flagged',
        priority: 'urgent',
        whyItMatters: 'Incorrect late-payment marks, unfamiliar accounts, or stale balances can misrepresent your actual repayment record.',
        suggestedAction: 'Download your free annual credit report, cross-check statements with your lender, collect written proof, and raise an official dispute if inaccurate.',
        calculation: 'Discrepancy flag: Yes · CreditSteps never files disputes on your behalf.',
        assumption: 'Always keep statement proofs and dispute reference numbers until the bureau updates your report.'
      });
    } else {
      findings.push({
        id: 'report-errors',
        category: 'Report Accuracy',
        title: 'No report discrepancies flagged — periodic check recommended',
        priority: 'informational',
        whyItMatters: 'Reviewing your own credit report is free once a year and counts as a soft enquiry, so it does not affect your credit score.',
        suggestedAction: 'Check accounts, balances, payment statuses, and unfamiliar enquiries on your official TransUnion CIBIL report.',
        calculation: 'Discrepancy flag: No.',
        assumption: 'Self-check only; CreditSteps does not fetch live credit bureau reports.'
      });
    }

    const order = { urgent: 0, attention: 1, informational: 2, on_track: 3 };
    findings.sort((a, b) => order[a.priority] - order[b.priority]);

    const counts = {
      urgent: findings.filter(f => f.priority === 'urgent').length,
      attention: findings.filter(f => f.priority === 'attention').length,
      on_track: findings.filter(f => f.priority === 'on_track').length,
      informational: findings.filter(f => f.priority === 'informational').length
    };

    const overallStatus = counts.urgent > 0 ? 'urgent' : counts.attention > 0 ? 'attention' : 'on_track';
    const topPriority = findings[0] || null;

    let headline;
    if (p.overdue) {
      headline = 'Resolve your overdue payment with the lender before planning extra card payments.';
    } else if (sim.gap > 0) {
      headline = 'Bridge the ' + formatINR(sim.gap) + ' budget shortfall and speak with your lenders before due dates.';
    } else if (p.error) {
      headline = 'Investigate the flagged credit report mismatch while keeping upcoming payments on schedule.';
    } else if (p.totals.totalLimit === 0) {
      headline = 'Keep loan EMIs on time and periodically review your credit report for accuracy.';
    } else if (p.totals.totalBalance === 0) {
      headline = 'Zero card balance right now — maintain timely loan repayments and review your report.';
    } else if (sim.statementLeft === 0 && p.totals.totalBill > 0) {
      headline = 'Paying ' + formatINR(sim.pay) + ' covers your full statement and lowers utilisation from ' + formatPct(sim.now) + ' to ' + formatPct(sim.projected) + '.';
    } else {
      headline = 'Paying ' + formatINR(sim.pay) + ' lowers utilisation from ' + formatPct(sim.now) + ' to ' + formatPct(sim.projected) + (sim.statementLeft > 0 ? ', leaving ' + formatINR(sim.statementLeft) + ' of the statement unpaid.' : '.');
    }

    return {
      overallStatus,
      headline,
      counts,
      topPriority,
      findings,
      disclaimer: 'All thresholds and priority tags are transparent educational planning rules — not official TransUnion CIBIL scoring weights or score predictions.'
    };
  }

  function buildRoadmap(rawProfile, proposedPayment, strategy = 'avalanche') {
    const p = normalizeProfile(rawProfile);
    const mc = planMultiCard(p, strategy, proposedPayment);
    const items = [];

    const add = (id, phase, phaseLabel, title, description, priority, category, dueOffset = null) => {
      items.push({ id, phase, phaseLabel, title, description, priority, category, dueOffset });
    };

    // TODAY
    if (p.overdue) {
      add('today-overdue', 'today', 'Today', 'Confirm overdue amount with your lender',
        'Ask for the updated payoff amount including any late fees or interest, and arrange payment or a lender-approved plan.',
        'urgent', 'Overdue', 0);
    }
    if (mc.fundingGap > 0) {
      add('today-gap', 'today', 'Today', 'Address the ' + formatINR(mc.fundingGap) + ' funding shortfall',
        'Required EMI and card minimums total ' + formatINR(mc.requiredObligations) + ' against your ' + formatINR(p.budget) + ' budget. Contact lenders early to discuss options.',
        'urgent', 'Affordability', 0);
    }
    add('today-funds', 'today', 'Today', 'Verify available repayment funds',
      'Confirm ' + formatINR(p.budget) + ' is set aside after essential expenses and emergency savings so upcoming payments stay protected.',
      mc.paused ? 'attention' : 'on_track', 'Budget', 0);

    if (!p.overdue && mc.fundingGap === 0) {
      add('today-obligations', 'today', 'Today', 'Review immediate obligations (' + formatINR(mc.requiredObligations) + ')',
        'Double-check total monthly EMIs (' + formatINR(mc.totalEmi) + ') and card minimum dues (' + formatINR(mc.totalMinimum) + ') against your statements.',
        'on_track', 'Obligations', 0);
    }

    // NEXT 7 DAYS
    const soonest = mc.upcomingOrder.slice(0, 3);
    if (soonest.length > 0) {
      for (const due of soonest) {
        add('week-due-' + due.id, 'week', 'Next 7 Days', 'Confirm due date for ' + due.name,
          due.kind === 'loan'
            ? 'Ensure ' + formatINR(due.amount) + ' EMI is ready and set a reminder at least one day prior (due in ' + due.dueIn + ' day' + (due.dueIn === 1 ? '' : 's') + ').'
            : 'Statement ' + formatINR(due.amount) + ' (minimum ' + formatINR(due.minimum) + '). Confirm the exact issuer due date and payment mode.',
          due.dueIn <= 3 ? 'attention' : 'informational', 'Reminders', due.dueIn);
      }
    } else {
      add('week-calendar', 'week', 'Next 7 Days', 'Set monthly payment reminders',
        'No active dues are entered right now. Add reminders whenever you take on a loan or card statement.',
        'informational', 'Reminders', 7);
    }

    if (p.error) {
      add('week-dispute', 'week', 'Next 7 Days', 'Collect proof for the flagged report mismatch',
        'Gather payment receipts and lender statements. Confirm the error with the lender and submit a formal dispute through the bureau if needed.',
        'urgent', 'Report Accuracy', 5);
    } else {
      add('week-report-check', 'week', 'Next 7 Days', 'Check your credit report for unfamiliar entries',
        'Review your free annual report (soft enquiry — does not affect your score) for accounts, late tags, or enquiries you do not recognise.',
        'informational', 'Report Accuracy', 7);
    }

    // NEXT 30 DAYS
    if (!mc.paused) {
      if (mc.totalEmi > 0) {
        add('m30-emi', 'month30', 'Next 30 Days', 'Complete ' + formatINR(mc.totalEmi) + ' in scheduled loan EMIs',
          'Keep payment receipts or transaction reference numbers for every loan instalment paid this month.',
          'on_track', 'Repayment', p.flat.emiIn);
      }
      if (mc.proposedTotalPayment > 0) {
        add('m30-card-pay', 'month30', 'Next 30 Days', 'Execute planned ' + formatINR(mc.proposedTotalPayment) + ' card repayment',
          p.cards.length > 1
            ? 'Follow the ' + (strategy === 'avalanche' ? 'Debt Avalanche' : 'Debt Snowball') + ' allocation across your ' + p.cards.length + ' cards so every payment fits your budget.'
            : 'Planned utilisation moves from ' + formatPct(mc.combinedCurrentUtilisation) + ' to ' + formatPct(mc.combinedProjectedUtilisation) + ' if no new charges are added.',
          mc.totalBill > mc.proposedTotalPayment ? 'attention' : 'on_track', 'Repayment', p.flat.cardIn);
      }
    } else {
      add('m30-stabilise', 'month30', 'Next 30 Days', 'Stabilise cash flow before optional prepayments',
        'Review discretionary spending and confirm lender-agreed repayment schedules for overdue or short-funded accounts.',
        'urgent', 'Budget', 14);
    }

    add('m30-enquiries', 'month30', 'Next 30 Days',
      p.enquiries >= 2 ? 'Pause non-essential credit applications' : 'Keep new credit applications intentional',
      p.enquiries >= 2
        ? 'You reported ' + p.enquiries + ' applications in 90 days. Avoiding unnecessary new enquiries helps keep your profile steady.'
        : 'Only apply for credit that clearly fits your long-term repayment capacity.',
      p.enquiries >= 2 ? 'attention' : 'informational', 'Enquiries', 30);

    add('m30-review-balances', 'month30', 'Next 30 Days', 'Review updated card balances after payments clear',
      'Verify each payment posted on time and check whether unbilled spends pushed utilisation back up.',
      'informational', 'Monitoring', 30);

    // NEXT 60 DAYS
    add('m60-report', 'month60', 'Next 60 Days', 'Review updated credit report entries',
      'Confirm closed balances, on-time repayment flags, and any open dispute ticket updates have propagated accurately.',
      p.error ? 'attention' : 'informational', 'Report Accuracy', 60);

    add('m60-habits', 'month60', 'Next 60 Days', 'Track actual repayment behaviour in Progress Tracker',
      'Save a second monthly snapshot with real balances and dates instead of relying on estimates.',
      'on_track', 'Tracking', 60);

    add('m60-recalc', 'month60', 'Next 60 Days', 'Recalculate utilisation and repayment buffer',
      'Re-run the Payment Simulator with your new balances, updated budget, and any changed interest rates or EMIs.',
      'informational', 'Utilisation', 60);

    // NEXT 90 DAYS
    add('m90-compare', 'month90', 'Next 90 Days', 'Compare actual 90-day progress against baseline',
      'Inspect real balance reduction, missed-payment streak, and any user-reported score updates recorded over the past 3 months.',
      'on_track', 'Tracking', 90);

    add('m90-habits', 'month90', 'Next 90 Days', 'Review financial habits and emergency buffer',
      'Evaluate whether your emergency savings and bill-reminder routine kept you insulated from unexpected expenses.',
      'informational', 'Habits', 90);

    add('m90-adjust', 'month90', 'Next 90 Days', 'Adjust your next-quarter repayment plan',
      'Update income, expenses, cards, or strategy preference (Avalanche vs Snowball) for the next 90-day cycle.',
      'informational', 'Planning', 90);

    const phases = [
      { key: 'today', label: 'Today', subtitle: 'Immediate triage & fund verification' },
      { key: 'week', label: 'Next 7 Days', subtitle: 'Due dates, reminders & report checks' },
      { key: 'month30', label: 'Next 30 Days', subtitle: 'Affordable repayments & application discipline' },
      { key: 'month60', label: 'Next 60 Days', subtitle: 'Report follow-up & utilisation recalculation' },
      { key: 'month90', label: 'Next 90 Days', subtitle: 'Progress comparison & plan renewal' }
    ];

    return {
      phases,
      items,
      totalCount: items.length,
      disclaimer: 'This 90-day roadmap builds responsible repayment habits. It does not promise or guarantee any specific credit score increase within 90 days.'
    };
  }

  const api = {
    MONEY_MAX,
    LOAN_TYPES,
    defaults,
    SAMPLE_PROFILES,
    cloneSample,
    formatINR,
    formatPct,
    validate,
    plan,
    normalizeProfile,
    calculateTargetUtilisation,
    simulatePayment,
    planMultiCard,
    analyseProfile,
    buildRoadmap
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Credit = api;
})(globalThis);
