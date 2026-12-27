import { advise, type Advice } from "./advisor";
import { addDays, addMonths, formatDay, formatMonth, monthEnd, monthStart } from "./dates";
import { khataSummary } from "./khata";
import { inr, pct, round2, sum } from "./money";
import { goalPlan, monthTotals, positionAt, upcoming, withStates } from "./position";
import { effectiveRate, simulate } from "./simulate";
import type { Finance } from "./types";

export const SUGGESTED = [
  "Where am I spending too much?",
  "Which loan should I repay first?",
  "How much did I save this month?",
  "How much money will remain after paying my EMIs?",
  "Compare this month with last month.",
  "Can I afford another loan?",
  "How can I save ₹5,000 monthly?",
  "What if I pay ₹3,000 extra monthly?",
  "What is my total family spending?",
  "What is my current net worth?",
  "How can I improve my financial health score?",
];

const list = (x: string[]) => x.map((s) => `• ${s}`).join("\n");

const amountIn = (q: string) => {
  const m = q.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|thousand|lakh|lac)?/i);
  return m ? +m[1] * (/k|th/i.test(m[2] ?? "") ? 1000 : m[2] ? 100000 : 1) : null;
};

export function localAnswer(question: string, f: Finance, a: Advice = advise(f)): string {
  const q = question.toLowerCase();
  const cur = monthStart(f.today);
  const now = monthTotals(f, cur);
  const prev = monthTotals(f, addMonths(cur, -1));
  const p = a.plan;
  const pos = positionAt(f);
  const name = (id: string) => f.categories.find((c) => c.id === id)?.name ?? "No category";
  const taken = withStates(f).filter((l) => l.direction === "taken" && l.st.outstanding > 0);
  const noIncome =
    "No income is recorded yet, so this cannot be worked out. Add your income first.";
  const basis = `These are averages over ${a.periodLabel}.`;
  const target = (extra: number, lump: boolean) => {
    const t = a.loans.avalanche.find((l) => !l.overdue) ?? a.loans.avalanche[0];
    const l = taken.find((x) => x.id === t?.id);
    if (!t || !l) return "You have no outstanding loans to prepay.";
    if (t.ratePct == null)
      return `The interest rate for ${t.title} is not recorded, so savings cannot be estimated. Add it on the loan's page.`;

    if (!t.ratePct)
      return `${t.title} is interest-free, so paying early saves no interest. It would clear ${inr(t.outstanding)} sooner.`;

    if (!l.st.monthlyObligation)
      return `${t.title} has no fixed instalments. Paying ${inr(extra)} of principal saves about ${inr((extra * t.ratePct) / 1200)} of interest for each month it would have stayed unpaid.`;

    const base = {
      balance: t.outstanding,
      original: l.principal,
      ratePct: effectiveRate(l, l.st.emi, l.st.rows.length),
      flat: false,
      emi: l.st.monthlyObligation,
      frequency: "monthly" as const,
      from: f.today,
      prepayPct: l.prepayment_charge_pct ?? 0,
    };
    const x = simulate(base);
    const y = simulate({ ...base, ...(lump ? { oneTime: extra } : { extra }) });
    if (!x.ok || !y.ok)
      return "The recorded instalment does not close this loan, so savings cannot be estimated. Check the loan details.";

    return `On ${t.title} (${inr(t.outstanding)} left at about ${t.ratePct}% a year), ${lump ? `a one-time payment of ${inr(extra)}` : `paying ${inr(extra)} extra each month`} would save an estimated ${inr(round2(x.interest - y.interest - y.charges))} of interest and close it ${x.months - y.months} months sooner.${t.caution ? `\n\n${t.caution}` : ""}${!lump && p.income ? `\n\nYour monthly surplus is ${inr(p.surplus)}, so this ${extra <= p.surplus ? "fits" : "does not fit"} your current budget.` : ""}`;
  };
  const amt = amountIn(q);

  if (
    /(what if|pay|repay).*(extra|additional)|extra.*(month|pay)|lump|one.?time|how much interest/.test(
      q,
    ) &&
    !/which/.test(q)
  ) {
    const lump = /lump|one.?time/.test(q);
    const safe = lump
      ? Math.max(
          0,
          round2(pos.cash - Math.max(0, p.emergencyTarget - p.emergencyHave) - p.spending - p.emi),
        )
      : 0;
    if (lump && !amt)
      return a.loans.avalanche.some((l) => l.overdue)
        ? "Clear your overdue instalments first. A lump sum comes after that."
        : `After keeping one month of expenses and EMIs, and filling your emergency fund, about ${inr(Math.floor(safe / 100) * 100)} of your ${inr(pos.cash)} cash is free for a lump sum.${safe >= 1000 && taken.length ? `\n\n${target(Math.floor(safe / 100) * 100, true)}` : " That is not enough to recommend one now."}`;

    if (!amt && /afford|safely|how much additional/.test(q))
      return p.income
        ? `Your average surplus is ${inr(p.surplus)} a month. A safe extra repayment is about ${inr(p.debt)}.\n\n${p.notes.join(" ")}`
        : noIncome;

    return target(amt ?? 1000, lump);
  }

  if (/which.*(loan|debt)|prepay|(loan|debt).*(first|priorit)|avalanche|snowball/.test(q)) {
    if (!taken.length) return "You have no outstanding loans.";
    const av = a.loans.avalanche;
    const sn = a.loans.snowball[0];
    const t = av[0];

    return `${t.title} comes first. ${t.why}\n\n${list([`Outstanding: ${inr(t.outstanding)}`, `Interest: ${t.statedRate}`, `Regular instalment: ${inr(t.emi)} a month`, ...(t.extra ? [`Suggested extra: ${inr(t.extra)} a month`] : []), ...(t.interestSaved != null ? [`Estimated interest saved: ${inr(t.interestSaved)}`] : [])])}${av.length > 1 && sn.id !== t.id ? `\n\nIf closing one loan quickly matters more to you, the snowball method starts with ${sn.title} (${inr(sn.outstanding)}).` : ""}\n\nKeep paying every EMI on every loan.${t.caution ? ` ${t.caution}` : ""}`;
  }

  if (/afford.*(loan|emi)|another loan|new loan/.test(q)) {
    if (!p.income) return noIncome;
    const room = Math.max(0, Math.min(p.income * 0.4 - p.emi, p.surplus * 0.5));
    const late = taken.some((l) => l.st.overdueCount);

    return late
      ? "Not now. You have overdue instalments, so clear those before taking on anything new."
      : room < 500
        ? `A new EMI is not affordable right now. Your surplus is ${inr(p.surplus)} a month, and EMIs already take ${pct(p.emi / p.income)} of your income.`
        : `You could carry a new EMI of up to about ${inr(Math.floor(room / 100) * 100)} a month.\n\n${list([`Income: ${inr(p.income)}`, `Current EMIs: ${inr(p.emi)} (${pct(p.emi / p.income)} of income)`, `Surplus after spending and EMIs: ${inr(p.surplus)}`])}\n\nThis keeps total EMIs under 40% of income and uses at most half of your surplus. Borrow only if you need to. ${basis}`;
  }

  if (/(remain|left|after).*emi|emi.*(remain|left)/.test(q))
    return p.income
      ? `About ${inr(p.surplus)} a month is left after spending and EMIs.\n\n${list([`Average income: ${inr(p.income)}`, `Average spending without loan interest: ${inr(p.spending)}`, `Monthly EMIs: ${inr(p.emi)}`])}\n\n${basis}`
      : noIncome;

  if (/reserve|emi|instal|upcoming|due/.test(q)) {
    const u = upcoming(f, f.today, addDays(f.today, 31)).filter((x) => x.kind === "emi");
    const od = sum(taken.map((l) => l.st.overdueAmount));

    return u.length || od
      ? `Set aside ${inr(sum(u.map((x) => x.amount)) + od)} for the next month.\n\n${list([...(od ? [`Overdue now: ${inr(od)}`] : []), ...u.map((x) => `${x.title}: ${inr(x.amount)} on ${formatDay(x.date)}`)])}`
      : "No loan payments are due in the next month.";
  }

  if (/compare|last month|previous month/.test(q)) {
    const day = +f.today.slice(8);
    const ch = [...new Set([...Object.keys(now.byCategory), ...Object.keys(prev.byCategory)])]
      .map((k) => ({ k, d: round2((now.byCategory[k] ?? 0) - (prev.byCategory[k] ?? 0)) }))
      .filter((x) => x.d)
      .sort((x, y) => Math.abs(y.d) - Math.abs(x.d))
      .slice(0, 4);
    return `${formatMonth(cur)} so far, against all of ${formatMonth(addMonths(cur, -1))}:\n\n${list([`Income: ${inr(now.income)} (was ${inr(prev.income)})`, `Expenses: ${inr(now.expense)} (was ${inr(prev.expense)})`, `Left over: ${inr(now.net)} (was ${inr(prev.net)})`])}${ch.length ? `\n\nBiggest category changes:\n${list(ch.map((x) => `${name(x.k)}: ${inr(x.d, { sign: true })}`))}` : ""}${day < 25 ? `\n\nOnly ${day} days of this month are recorded, so the totals will still grow.` : ""}`;
  }

  if (/family/.test(q)) {
    const m = f.members
      .map((x) => ({
        n: x.name,
        v: sum(
          f.rollup
            .filter((r) => r.d === cur && r.type === "expense" && r.member === x.id)
            .map((r) => r.total),
        ),
      }))
      .filter((x) => x.v)
      .sort((x, y) => y.v - x.v);
    const fam = monthTotals(f, cur, "family");
    return `Family spending in ${formatMonth(cur)} is ${inr(fam.expense)}, out of ${inr(now.expense)} in total. Last month it was ${inr(monthTotals(f, addMonths(cur, -1), "family").expense)}.${m.length ? `\n\n${list(m.map((x) => `${x.n}: ${inr(x.v)}`))}` : ""}`;
  }

  const fund =
    f.funds.find((x) => q.includes(x.name.toLowerCase())) ??
    (/\bfunds?\b|pocket/.test(q) && !/emergency/.test(q)
      ? f.funds.find((x) =>
          x.name
            .toLowerCase()
            .split(/[^a-z]+/)
            .some((w) => w.length > 2 && w !== "fund" && q.includes(w)),
        )
      : undefined);
  if (fund)
    return `${fund.name}: ${inr(fund.received)} received, ${inr(fund.spent)} spent, ${inr(round2(fund.received - fund.spent))} left.`;

  if (/khata|udhaa?r|who owes|owes? me|will i get|receivable/.test(q)) {
    const k = khataSummary(f, {});
    const row = k.accounts
      .filter((x) => x.balance)
      .sort((x, y) => Math.abs(y.balance) - Math.abs(x.balance));

    return row.length
      ? `You will get ${inr(k.get)} and give ${inr(k.give)}. ${k.overdue ? `${inr(k.overdue)} is overdue.` : "Nothing is overdue."}\n\n${list(row.slice(0, 10).map((x) => `${x.party.name}: ${x.balance > 0 ? "owes you" : "you owe"} ${inr(Math.abs(x.balance))}${x.overdue ? ` (${inr(x.overdue)} overdue)` : ""}`))}`
      : "Your Khata Book is all clear. Nobody owes anything.";
  }

  if (/net worth/.test(q)) {
    const b = positionAt(f, monthEnd(addMonths(cur, -1)));
    return `Your net worth is ${inr(pos.netWorth)}.\n\n${list([`Assets: ${inr(pos.assets)} (cash ${inr(pos.cash)}, savings ${inr(pos.savings)}, lent ${inr(pos.receivable)}, other ${inr(pos.manualAssets)})`, `Liabilities: ${inr(pos.liabilities)}`, `End of last month: ${inr(b.netWorth)}`])}`;
  }

  if (/health|score/.test(q)) {
    const h = a.health;
    const w = h.areas
      .filter((x) => x.score != null && x.score < 85)
      .sort((x, y) => x.score! - y.score!)
      .slice(0, 3);

    return h.score == null
      ? "There is not enough data for a score yet. Record your income and a few weeks of expenses."
      : `Your score is ${h.score} out of 100 (${h.band.toLowerCase()}).${w.length ? `\n\nThese areas would raise it most:\n${list(w.map((x) => `${x.label}, ${x.score}/100. ${x.detail} ${x.action}`))}` : " Every measured area is strong."}`;
  }

  if (/did i save|saved|how much.*save(?!.*monthly)/.test(q) && !/how can|should/.test(q))
    return `In ${formatMonth(cur)} so far you have kept ${inr(now.net)}: income ${inr(now.income)} minus expenses ${inr(now.expense)}.${now.saved ? ` You moved ${inr(now.saved)} into savings goals.` : ""}\n\nLast month you kept ${inr(prev.net)}.`;

  if (/save|saving|goal|emergency/.test(q)) {
    if (!p.income) return noIncome;
    const tips = a.expenses.slice(0, 4);
    const can = sum(tips.map((t) => t.saving));
    const want = amt && amt >= 100 ? amt : null;
    const goals = f.goals
      .filter((g) => !g.is_archived)
      .map((g) => ({ g, p: goalPlan(g, f.today) }))
      .filter((x) => x.p.needed);

    return `${want ? (p.surplus >= want ? `You already have room to save ${inr(want)} a month: your average surplus is ${inr(p.surplus)}. Move it to a goal on the day your income arrives.` : `To save ${inr(want)} a month you need ${inr(want - Math.max(0, p.surplus))} more than your current surplus of ${inr(p.surplus)}.`) : `Your average surplus is ${inr(p.surplus)} a month.${p.surplus > 0 ? ` A sensible split is ${inr(p.emergency)} to emergencies, ${inr(p.goals)} to goals, ${inr(p.debt)} to extra debt repayment and ${inr(p.buffer)} as a buffer.` : ""}`}${tips.length ? `\n\nPlaces to cut, worth about ${inr(can)} a month together:\n${list(tips.map((t) => `${t.category}: from ${inr(t.current)} to ${inr(t.suggested)}`))}` : ""}${goals.length ? `\n\nYour goals need:\n${list(goals.map((x) => `${x.g.name}: ${inr(x.p.needed!)} a month`))}` : ""}\n\n${basis}`;
  }

  if (/spend|spent|expense|reduce|cut|too much|money go/.test(q)) {
    const top = Object.entries((now.expense ? now : prev).byCategory)
      .sort((x, y) => y[1] - x[1])
      .slice(0, 5);
    const t = now.expense ? now : prev;
    if (!top.length) return "No expenses are recorded yet.";

    return `${a.expenses.length ? `These categories look high in ${formatMonth(a.compare.current)}:\n${list(a.expenses.slice(0, 5).map((x) => `${x.category}: ${inr(x.current)}. ${x.reason} A limit of ${inr(x.suggested)} would save about ${inr(x.saving)}.`))}` : "Nothing stands out as unusually high compared with your income and earlier months."}\n\nLargest categories in ${formatMonth(t.month)}:\n${list(top.map(([k, v]) => `${name(k)}: ${inr(v)} (${pct(v / t.expense)})`))}`;
  }

  if (/income|earn/.test(q))
    return `Income in ${formatMonth(cur)} is ${inr(now.income)}. Your monthly average is ${inr(p.income)}.`;

  if (/cash|balance/.test(q)) return `Your available cash is ${inr(pos.cash)}.`;
  if (/owe|debt|loan/.test(q))
    return taken.length || pos.liabilities
      ? `You owe ${inr(pos.liabilities)} in total.\n\n${list(taken.map((l) => `${l.title}: ${inr(l.st.outstanding)}`))}`
      : "You have no outstanding loans or debts.";

  return `That question is outside what can be answered from your records alone. You can ask about spending, savings, loans, EMIs, budgets, family spending, net worth or your health score, for example: "${SUGGESTED[0]}"`;
}

export function aiSummary(f: Finance, a: Advice) {
  const cur = monthStart(f.today);
  const name = (id: string) => f.categories.find((c) => c.id === id)?.name ?? "No category";
  const p = positionAt(f);
  const month = (m: string) => {
    const t = monthTotals(f, m);

    return {
      month: m.slice(0, 7),
      income: t.income,
      expenses: t.expense,
      left: t.net,
      essential: t.essential,
      nonEssential: t.discretionary,
      personal: t.personal,
      family: t.family,
      movedToSavings: t.saved,
      loanPrincipalPaid: t.principalPaid,
      byCategory: Object.fromEntries(Object.entries(t.byCategory).map(([k, v]) => [name(k), v])),
    };
  };

  return {
    today: f.today,
    currency: "INR",
    monthInProgress: cur.slice(0, 7),
    months: [0, 1, 2, 3].map((i) => month(addMonths(cur, -i))),
    averages: {
      period: a.periodLabel,
      income: a.plan.income,
      spendingExcludingLoanInterest: a.plan.spending,
      monthlyEmi: a.plan.emi,
      surplusAfterEmi: a.plan.surplus,
    },
    position: p,
    loansTaken: a.loans.avalanche.map((l) => ({
      name: l.title,
      outstanding: l.outstanding,
      interest: l.statedRate,
      effectiveYearlyRatePct: l.ratePct,
      monthlyInstalment: l.emi,
      overdue: l.overdue,
      nextDue: l.nextDue,
      prepaymentChargePct: l.prepayPct ?? "not recorded",
      avalancheRank: l.rank,
      suggestedExtraMonthly: l.extra,
      estimatedInterestSaved: l.interestSaved,
    })),
    snowballFirst: a.loans.snowball[0]?.title ?? null,
    payoff: a.loans.strategy,
    suggestedSplitOfSurplus: {
      emergency: a.plan.emergency,
      debt: a.plan.debt,
      goals: a.plan.goals,
      buffer: a.plan.buffer,
    },
    emergencyFund: { have: a.plan.emergencyHave, target: a.plan.emergencyTarget },
    expenseSuggestions: a.expenses.map((e) => ({
      category: e.category,
      current: e.current,
      previous: e.previous,
      average: e.average,
      suggested: e.suggested,
      saving: e.saving,
      reason: e.reason,
    })),
    goals: f.goals
      .filter((g) => !g.is_archived)
      .map((g) => ({
        name: g.name,
        target: g.target_amount,
        saved: g.saved,
        targetDate: g.target_date,
        neededMonthly: goalPlan(g, f.today).needed,
      })),
    healthScore: {
      score: a.health.score,
      areas: a.health.areas.map((x) => ({ area: x.label, score: x.score, detail: x.detail })),
    },
  };
}

export function unverifiedFigures(reply: string, known: string): string[] {
  const nums = new Set(
    (known.replace(/(\d),(?=\d)/g, "$1").match(/\d+(?:\.\d+)?/g) ?? []).map((x) => Math.round(+x)),
  );
  const found = [...reply.matchAll(/(?:₹|Rs\.?|INR)\s*(\d[\d,]*(?:\.\d+)?)/gi)].map((m) => ({
    s: m[0],
    n: +m[1].replace(/,/g, ""),
  }));

  return [
    ...new Set(
      found
        .filter((x) => x.n >= 1 && ![-1, 0, 1].some((d) => nums.has(Math.round(x.n) + d)))
        .map((x) => x.s.trim()),
    ),
  ];
}
