/* Rule-based educational credit assistant (English & Hinglish).
 * Strictly deterministic — uses live calculated results from Credit engine.
 * NO external AI model, NO API keys, NO invented score predictions.
 */
(function (root) {
  'use strict';

  const QUESTIONS = [
    { id: 'what_score', en: 'What is a credit score?', hi: 'Credit score kya hota hai?' },
    { id: 'why_util_high', en: 'Why is my utilisation high?', hi: 'Mera utilisation high kyun hai?' },
    { id: 'how_much_pay', en: 'How much can I pay this month?', hi: 'Main is mahine kitna pay kar sakta/sakti hoon?' },
    { id: 'min_only', en: 'What happens if I pay only the minimum amount?', hi: 'Sirf minimum amount pay karne se kya hoga?' },
    { id: 'why_paused', en: 'Why has my payment simulator paused?', hi: 'Payment simulator pause kyun ho gaya hai?' },
    { id: 'hard_enquiry', en: 'What is a hard enquiry?', hi: 'Hard enquiry kya hoti hai?' },
    { id: 'soft_enquiry', en: 'What is a soft enquiry?', hi: 'Soft enquiry kya hoti hai?' },
    { id: 'fix_error', en: 'How can I correct a credit report error?', hi: 'Credit report mein error kaise theek karein?' },
    { id: 'how_calc', en: 'How is my repayment amount calculated?', hi: 'Mera repayment amount kaise calculate hota hai?' }
  ];

  const GUIDE_CARDS = [
    {
      title: 'Credit Utilisation & Planning Bands',
      body: 'Utilisation is your outstanding card balance divided by your total credit limit. Bands such as 30% and 50% are educational planning rules — not official CIBIL thresholds. Lower balances generally leave more buffer, without guaranteeing a specific score change.'
    },
    {
      title: 'Why Minimum Due Is Not Included Separately',
      body: 'Your minimum amount due is already part of your unpaid statement bill, and the statement bill is already part of your total card balance. CreditSteps never double-counts them when projecting remaining balances.'
    },
    {
      title: 'Why EMIs Are Reserved First',
      body: 'Missing a loan EMI or a credit card minimum can trigger late fees and negative repayment marks. The planner checks whether your available budget covers EMIs + minimums together before suggesting extra card payments.'
    },
    {
      title: 'Hard vs Soft Enquiries',
      body: 'Applying for a new loan or credit card usually creates a hard enquiry by the lender. Checking your own official credit report creates a soft enquiry and does not affect your credit score.'
    },
    {
      title: 'Privacy & Data Boundaries',
      body: 'Use synthetic or rounded figures only. Never enter PAN, Aadhaar, OTPs, passwords, account numbers, or full card numbers. By default everything lives only in page memory until you explicitly opt in under Settings.'
    }
  ];

  function answer(questionIdOrText, ctx, lang = 'en') {
    const fmt = root.Credit.formatINR;
    const pct = root.Credit.formatPct;
    const { norm, sim, mc } = ctx;
    const hi = lang === 'hi';

    const matchedId = matchIntent(questionIdOrText);

    switch (matchedId) {
      case 'what_score':
        return hi
          ? 'Credit score (jaise TransUnion CIBIL score, aam taur par 300–900 ke beech) ek number hai jo aapke past loan aur credit card repayment behaviour ka summary deta hai. CreditSteps official CIBIL score calculate ya predict nahi karta — yeh sirf aapke repayment habits aur budget planning mein madad karta hai.'
          : 'A credit score (such as a TransUnion CIBIL score, typically 300–900) summarises your past borrowing and repayment behaviour. Lenders review it alongside income and other checks. CreditSteps never calculates, fetches, or predicts an official CIBIL score — it helps you plan responsible repayments.';

      case 'why_util_high': {
        if (!norm.totals.totalLimit) {
          return hi
            ? 'Aapke profile mein abhi koi credit card limit entered nahi hai, isliye utilisation N/A hai.'
            : 'No credit card limit is entered in your profile right now, so credit utilisation is N/A.';
        }
        const u = norm.totals.combinedUtilisation;
        if (u > 100) {
          return hi
            ? `Aapka balance (${fmt(norm.totals.totalBalance)}) credit limit (${fmt(norm.totals.totalLimit)}) se zyada hai — actual ratio ${pct(u)} hai. Issuer se over-limit fees confirm karein aur budget ke andar balance neeche laane ka plan banayein.`
            : `Your outstanding balance (${fmt(norm.totals.totalBalance)}) exceeds your combined credit limit (${fmt(norm.totals.totalLimit)}), giving an actual ratio of ${pct(u)}. Check with your card issuer about any over-limit charges and prioritise bringing it below the limit.`;
        }
        if (u > 30) {
          return hi
            ? `Abhi aap ${fmt(norm.totals.totalLimit)} limit mein se ${fmt(norm.totals.totalBalance)} (${pct(u)}) use kar rahe hain. 30% aur 50% sirf educational planning rules hain (official CIBIL rule nahi). ${sim.paused ? 'Pehle overdue ya shortfall issue solve karein.' : `Is plan mein ${fmt(sim.pay)} pay karne se utilisation ${pct(sim.projected)} ho jayega.`}`
            : `You are currently using ${fmt(norm.totals.totalBalance)} of your ${fmt(norm.totals.totalLimit)} combined limit (${pct(u)}). Note that 30% and 50% are educational planning guidelines rather than official CIBIL rules. ${sim.paused ? 'Resolve your overdue payment or budget shortfall before planning extra reductions.' : `Paying ${fmt(sim.pay)} reduces it to ${pct(sim.projected)}.`}`;
        }
        return hi
          ? `Aapka utilisation abhi high nahi hai — ${pct(u)} (${fmt(norm.totals.totalBalance)} / ${fmt(norm.totals.totalLimit)}). Yeh 30% planning benchmark ke andar hai.`
          : `Your utilisation is not high right now — it is ${pct(u)} (${fmt(norm.totals.totalBalance)} of ${fmt(norm.totals.totalLimit)}), which sits within the 30% educational reference band.`;
      }

      case 'how_much_pay':
        if (sim.paused) {
          return hi
            ? `Abhi extra payment suggestion pause hai kyunki ${norm.overdue ? 'aapka ek payment overdue hai' : ''}${norm.overdue && sim.gap > 0 ? ' aur ' : ''}${sim.gap > 0 ? `required dues (${fmt(sim.required)}) budget (${fmt(norm.budget)}) se ${fmt(sim.gap)} zyada hain` : ''}. Pehle lender se exact due confirm karein.`
            : `Optional card payments are currently paused because ${norm.overdue ? 'a payment is marked overdue' : ''}${norm.overdue && sim.gap > 0 ? ' and ' : ''}${sim.gap > 0 ? `your required obligations (${fmt(sim.required)}) exceed your budget (${fmt(norm.budget)}) by ${fmt(sim.gap)}` : ''}. Confirm exact dues with your lender first.`;
        }
        if (!norm.totals.totalBalance) {
          return hi
            ? `Aapke card par koi outstanding balance nahi hai. Loan EMI (${fmt(norm.totals.totalEmi)}) reserve karne ke baad ${fmt(sim.spare)} budget mein bachta hai.`
            : `You have no credit card balance due. After reserving ${fmt(norm.totals.totalEmi)} for EMIs, ${fmt(sim.spare)} remains in your repayment budget.`;
        }
        return hi
          ? `EMI (${fmt(norm.totals.totalEmi)}) reserve karne ke baad aap card ke liye ${fmt(sim.floor)} (minimum) se lekar ${fmt(sim.cap)} (max affordable) tak pay kar sakte hain. Abhi selected payment ${fmt(sim.pay)} hai, jisse ${fmt(sim.spare)} spare cash bachta hai.`
          : `After reserving ${fmt(norm.totals.totalEmi)} for loan EMIs, your affordable card payment range is ${fmt(sim.floor)} (minimum due) to ${fmt(sim.cap)} (maximum affordable). With your current selection of ${fmt(sim.pay)}, ${fmt(sim.spare)} remains spare in your budget.`;

      case 'min_only': {
        const minLeft = Math.max(0, norm.totals.totalBill - norm.totals.totalMinimum);
        return hi
          ? `Minimum due pay karne se late fee aur overdue mark se bachav hota hai, lekin baaki bacha hua statement amount (${fmt(minLeft)}) par lender ke hisaab se interest (finance charge) lag sakta hai aur interest-free period khatam ho sakta hai. Jab possible ho, poora statement bill pay karein.`
          : `Paying only the minimum helps avoid late fees and an overdue status, but the remaining statement balance (${fmt(minLeft)}) typically attracts revolving interest charges and can remove the interest-free grace period. Check your issuer's MITC terms and pay the full statement whenever affordable.`;
      }

      case 'why_paused':
        if (!sim.paused) {
          return hi
            ? `Aapka payment simulator paused nahi hai! Overdue = No hai aur budget (${fmt(norm.budget)}) required EMI + minimum (${fmt(sim.required)}) ko cover karta hai.`
            : `Your payment simulator is not paused right now. No account is marked overdue, and your budget (${fmt(norm.budget)}) covers required EMI + minimums (${fmt(sim.required)}).`;
        }
        return hi
          ? `Simulator do safety rules par pause hota hai: (1) Agar koi payment overdue hai, ya (2) agar budget required EMI + card minimum se kam hai. Aapke profile mein: overdue = ${norm.overdue ? 'Yes' : 'No'}, funding gap = ${fmt(sim.gap)}. Pehle yeh resolve karein taaki extra payments galti se urgent dues ko block na karein.`
          : `The simulator pauses under two safety rules: (1) an overdue payment is reported, or (2) available budget cannot cover EMIs plus card minimums. In your profile: overdue = ${norm.overdue ? 'Yes' : 'No'}, funding gap = ${fmt(sim.gap)}. Clearing urgent obligations first keeps planning responsible.`;

      case 'hard_enquiry':
        return hi
          ? `Jab aap naye loan ya credit card ke liye apply karte hain, lender aapka credit report check karta hai — ise hard enquiry kehte hain. Kam time mein bahut saari hard enquiries aapke report par credit hunger dikha sakti hain. Aapke profile mein last 90 days mein ${norm.enquiries} applications entered hain.`
          : `A hard enquiry happens when you formally apply for a new loan or credit card and the lender pulls your credit report. Several hard enquiries in a short period can indicate higher short-term credit demand. You entered ${norm.enquiries} application${norm.enquiries === 1 ? '' : 's'} in the last 90 days (CreditSteps reminder threshold is 2+).`;

      case 'soft_enquiry':
        return hi
          ? `Apna khud ka credit report check karna (ya kuch pre-check offers dekhna) soft enquiry hota hai. Soft enquiry se aapke credit score par koi negative impact nahi padta.`
          : `A soft enquiry occurs when you check your own credit report (for example, your free annual TransUnion CIBIL report). Soft enquiries do not affect your credit score.`;

      case 'fix_error':
        return hi
          ? `Agar aapko report mein galat late-payment mark ya unfamiliar account dikhta hai: (1) Apna free annual CIBIL report download karein, (2) payment receipts aur lender statements jama karein, (3) pehle lender se verify karein, aur (4) official CIBIL dispute portal par complaint raise karke reference number save rakhein. CreditSteps aapke behalf par dispute file nahi karta.`
          : `If you spot an incorrect late mark, stale balance, or unfamiliar account: (1) download your free annual report, (2) gather payment receipts and statements, (3) confirm the discrepancy with the lender, and (4) file an official dispute via CIBIL's dispute page while keeping the reference number. CreditSteps never files disputes on your behalf.`;

      case 'how_calc':
        return hi
          ? `Formula: Available Budget = ${norm.income !== null ? `Income (${fmt(norm.income)}) − Essentials (${fmt(norm.essentialExpenses)}) − Savings (${fmt(norm.emergencySavings)}) = ${fmt(norm.budget)}` : `${fmt(norm.budget)} (manual)`}. Required = EMIs (${fmt(norm.totals.totalEmi)}) + Card Minimums (${fmt(norm.totals.totalMinimum)}) = ${fmt(sim.required)}. Max Card Payment = min(Card Balance ${fmt(norm.totals.totalBalance)}, Budget − EMIs) = ${fmt(sim.cap)}. Multiple cards par ${mc.strategy === 'avalanche' ? 'Avalanche (highest APR first)' : 'Snowball (smallest balance first)'} apply hota hai.`
          : `Calculation: Available Budget = ${norm.income !== null ? `Income (${fmt(norm.income)}) − Essentials (${fmt(norm.essentialExpenses)}) − Savings (${fmt(norm.emergencySavings)}) = ${fmt(norm.budget)}` : `${fmt(norm.budget)} (entered directly)`}. Required Dues = EMIs (${fmt(norm.totals.totalEmi)}) + Card Minimums (${fmt(norm.totals.totalMinimum)}) = ${fmt(sim.required)}. Max Affordable Card Payment = min(Card Balance ${fmt(norm.totals.totalBalance)}, Budget − EMIs) = ${fmt(sim.cap)}. On multiple cards, ${mc.strategy === 'avalanche' ? 'Debt Avalanche (highest APR first)' : 'Debt Snowball (smallest balance first)'} allocates extra funds after minimums.`;

      default:
        return hi
          ? `Main ek rule-based educational assistant hoon (external AI model nahi). Main aapke live numbers se credit score, utilisation (${pct(norm.totals.combinedUtilisation)}), affordable payment (${fmt(sim.cap)}), minimum due risk, paused simulator, hard/soft enquiry, report error dispute, aur calculation formulas explain kar sakta hoon. Upar ke kisi quick question button ko click karein!`
          : `I am a deterministic rule-based assistant (not an external AI model). I can answer questions using your live numbers about credit scores, utilisation (${pct(norm.totals.combinedUtilisation)}), affordable payment (${fmt(sim.cap)}), minimum due charges, why the simulator paused, hard vs soft enquiries, disputing report errors, and how repayment amounts are calculated. Try one of the quick questions above!`;
    }
  }

  function matchIntent(input) {
    const knownIds = QUESTIONS.map(q => q.id);
    if (knownIds.includes(input)) return input;
    const text = String(input || '').toLowerCase();
    if (/soft\s*enquir|khud.*check|own\s*report/.test(text)) return 'soft_enquiry';
    if (/hard\s*enquir|appli|recent\s*enquir|new\s*card/.test(text)) return 'hard_enquiry';
    if (/error|dispute|mistake|galat|mismatch|wrong|fix/.test(text)) return 'fix_error';
    if (/pause|stop|band|block|lock/.test(text)) return 'why_paused';
    if (/minimum|min\s*due|sirf\s*min|partial|interest/.test(text)) return 'min_only';
    if (/calculat|formula|kaise.*calc|budget.*math/.test(text)) return 'how_calc';
    if (/how\s*much|kitna.*pay|afford|can\s*i\s*pay/.test(text)) return 'how_much_pay';
    if (/utilis|utiliz|usage|limit|percent|ratio|56|high/.test(text)) return 'why_util_high';
    if (/credit\s*score|cibil|kya\s*hota/.test(text)) return 'what_score';
    return 'fallback';
  }

  root.CreditAssistant = {
    QUESTIONS,
    GUIDE_CARDS,
    answer,
    matchIntent
  };
})(globalThis);
