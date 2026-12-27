import { addDays, addMonths, formatDay, monthEnd, monthStart } from "./finance/dates";
import { healthAt } from "./finance/health";
import { dueLabel, duePieces, reminders } from "./finance/khata";
import { inr } from "./finance/money";
import { budgetsFor, positionAt, withStates } from "./finance/position";
import type { Finance } from "./finance/types";

export interface Alert {
  kind: "emi" | "loan" | "overdue" | "budget" | "savings" | "scheduled" | "health";
  severity: "info" | "success" | "warning" | "critical";
  title: string;
  body: string;
  href: string;
  dedupe_key: string;
}

export function buildAlerts(f: Finance): Alert[] {
  const s = f.settings;
  const out: Alert[] = [];
  const horizon = addDays(f.today, s.emi_reminder_days);
  const month = monthStart(f.today);
  if (s.emi_reminders)
    for (const l of withStates(f)) {
      if (!l.st.outstanding) continue;
      const taken = l.direction === "taken";
      const href = `/loans/${l.id}`;
      if (l.st.overdueCount)
        out.push({
          kind: "overdue",
          severity: taken ? "critical" : "warning",
          href,
          dedupe_key: `overdue:${l.id}:${l.st.oldestOverdue}:${l.st.overdueCount}`,
          title: taken ? `${l.title} is overdue` : `${l.counterparty} has not repaid on time`,
          body: `${inr(l.st.overdueAmount)} has been due since ${formatDay(l.st.oldestOverdue!)}.`,
        });

      for (const r of l.st.rows)
        if ((r.status === "upcoming" || r.status === "partial") && r.date <= horizon)
          out.push({
            kind: taken ? "emi" : "loan",
            severity: "info",
            href,
            dedupe_key: `due:${l.id}:${r.date}`,
            title: taken
              ? `${l.title}: payment due ${formatDay(r.date)}`
              : `${l.counterparty} should repay you by ${formatDay(r.date)}`,
            body: `${inr(r.amount - r.paid)} for instalment ${r.no}.`,
          });

      if (!l.st.rows.length && l.end_date && l.end_date >= f.today && l.end_date <= horizon)
        out.push({
          kind: taken ? "emi" : "loan",
          severity: "info",
          href,
          dedupe_key: `due:${l.id}:${l.end_date}`,
          title: `${l.title}: final date ${formatDay(l.end_date)}`,
          body: `${inr(l.st.outstanding + l.st.interestDue)} is still open.`,
        });
    }

  if (s.emi_reminders) {
    const r = reminders(
      duePieces(f).filter((p) => p.source === "khata"),
      f.today,
    );
    for (const x of [...r.overdue, ...r.today, ...r.upcoming.filter((u) => u.due <= horizon)]) {
      const late = x.days < 0;
      const get = x.side === "get";
      out.push({
        kind: late ? "overdue" : "loan",
        severity: late ? "critical" : x.days === 0 ? "warning" : "info",
        href: `/khata/${x.party_id}`,
        dedupe_key: `khata:${x.party_id}:${x.side}:${late ? "late:" : ""}${x.due}`,
        title: get ? `${x.name} owes you ${inr(x.amount)}` : `You owe ${x.name} ${inr(x.amount)}`,
        body: `${late ? `Was due ${formatDay(x.due)}` : dueLabel(x.days)}. Open the khata to ${get ? "send a reminder" : "record the payment"}.`,
      });
    }
  }

  if (s.scheduled_alerts)
    for (const x of f.scheduled)
      if (x.is_active && x.next_date <= addDays(f.today, 3))
        out.push({
          kind: "scheduled",
          severity: x.next_date < f.today ? "warning" : "info",
          href: "/transactions/scheduled",
          dedupe_key: `sched:${x.id}:${x.next_date}`,
          title: `${x.title} ${x.next_date < f.today ? "was" : "is"} due ${formatDay(x.next_date)}`,
          body: `${inr(x.amount)}. Mark it as paid once done.`,
        });

  if (s.budget_alerts)
    for (const b of budgetsFor(f, month)) {
      const t = b.used >= 1 ? 100 : b.used >= 0.9 ? 90 : b.used >= 0.75 ? 75 : 0;
      if (t)
        out.push({
          kind: "budget",
          severity: t === 100 ? "critical" : "warning",
          href: "/budgets",
          dedupe_key: `budget:${b.id}:${month}:${t}`,
          title:
            t === 100
              ? b.left < 0
                ? `${b.name} is over budget`
                : `${b.name} budget is fully used`
              : `${b.name}: ${t}% of the budget is used`,
          body:
            b.left < 0
              ? `${inr(b.spent)} spent, ${inr(-b.left)} over the ${inr(b.amount)} limit.`
              : `${inr(b.spent)} of ${inr(b.amount)} spent. ${inr(b.left)} is left this month.`,
        });
    }

  if (s.savings_alerts)
    for (const g of f.goals) {
      const p = (g.saved / g.target_amount) * 100;
      const t = [100, 75, 50, 25].find((x) => p >= x);
      if (t && !g.is_archived)
        out.push({
          kind: "savings",
          severity: "success",
          href: "/goals",
          dedupe_key: `goal:${g.id}:${t}`,
          title: t === 100 ? `Goal reached: ${g.name}` : `${g.name} is ${t}% funded`,
          body: `${inr(g.saved)} saved of ${inr(g.target_amount)}.`,
        });
    }

  if (s.health_alerts) {
    const now = healthAt(f).score;
    const before = healthAt(f, monthEnd(addMonths(month, -1))).score;
    if (now != null && before != null && Math.abs(now - before) >= 5)
      out.push({
        kind: "health",
        severity: now > before ? "success" : "warning",
        href: "/health",
        dedupe_key: `health:${month}:${now > before ? "up" : "down"}`,
        title: `Your financial health score ${now > before ? "rose" : "fell"} to ${now}`,
        body: `It was ${before} at the end of last month.`,
      });
  }

  return out;
}

export const snapshotOf = (f: Finance) => {
  const p = positionAt(f);
  const h = healthAt(f);
  const month = monthStart(f.today);

  return {
    net: {
      month,
      total_assets: p.assets,
      total_liabilities: p.liabilities,
      net_worth: p.netWorth,
      manual_assets: p.manualAssets,
      manual_liabilities: p.manualLiabilities,
    },
    health: {
      month,
      score: h.score,
      breakdown: Object.fromEntries(h.areas.map((a) => [a.key, a.score])),
    },
  };
};
