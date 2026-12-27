import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { CalendarGrid, type Day } from "@/components/calendar";
import { PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { getFinance, searchTransactions } from "@/lib/data";
import {
  addDays,
  addMonths,
  daysInMonth,
  formatMonth,
  isDate,
  monthEnd,
  monthStart,
} from "@/lib/finance/dates";
import { inr, sum } from "@/lib/finance/money";
import { upcoming } from "@/lib/finance/position";

export const metadata = { title: "Calendar" };

const MOVE: Record<string, string> = {
  lend: "Money lent",
  borrow: "Money borrowed",
  principal_in: "Principal received",
  principal_out: "Principal repaid",
  saving_in: "Moved to savings",
  saving_out: "Taken from savings",
  asset_buy: "Moved to an asset",
  asset_sell: "Taken from an asset",
  liability_pay: "Debt payment",
  khata_in: "Khata: you got",
  khata_out: "Khata: you gave",
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const sp = await searchParams;
  const m = isDate(sp.month) ? monthStart(sp.month) : monthStart(f.today);
  const end = monthEnd(m);
  const { rows, income, expense } = await searchTransactions({ from: m, to: end }, 100000);
  const due = upcoming(f, m, end);
  const days: Day[] = Array.from({ length: daysInMonth(m) }, (_, i) => {
    const date = addDays(m, i);
    const t = rows.filter((r) => r.txn_date === date);

    return {
      date,
      income: sum(t.filter((r) => r.type === "income").map((r) => r.amount)),
      expense: sum(t.filter((r) => r.type === "expense").map((r) => r.amount)),
      events: [
        ...due
          .filter((u) => u.date === date)
          .map((u) => ({
            title: u.title,
            note:
              u.kind === "emi"
                ? "Loan instalment"
                : u.kind === "receivable"
                  ? "Repayment owed to you"
                  : u.kind === "khata"
                    ? u.inflow
                      ? "Khata: you will get"
                      : "Khata: you will give"
                    : "Scheduled",
            amount: u.inflow ? u.amount : -u.amount,
            kind: u.overdue ? ("overdue" as const) : ("due" as const),
            href:
              u.kind === "scheduled"
                ? "/transactions/scheduled"
                : u.kind === "khata"
                  ? `/khata/${u.id}`
                  : `/loans/${u.id}`,
          })),
        ...t.map((r) => ({
          title: r.title,
          note: r.category_name ?? MOVE[r.type] ?? "No category",
          amount: r.cash_effect,
          kind:
            r.type === "income"
              ? ("income" as const)
              : r.type === "expense"
                ? ("expense" as const)
                : ("move" as const),
          href: r.loan_id
            ? `/loans/${r.loan_id}`
            : r.khata_id && r.party_id
              ? `/khata/${r.party_id}`
              : `/transactions?from=${date}&to=${date}`,
        })),
      ],
    };
  });

  return (
    <>
      <PageHead title="Calendar" sub="Everything recorded and everything due, day by day.">
        <nav aria-label="Month" className="mr-1 flex shrink-0 flex-nowrap items-center gap-1.5">
          {m !== monthStart(f.today) && (
            <Button asChild variant="ghost" size="sm">
              <Link href="/calendar">Today</Link>
            </Button>
          )}
          <Button asChild variant="outline" size="icon">
            <Link href={`/calendar?month=${addMonths(m, -1)}`} aria-label="Previous month">
              <ChevronLeft />
            </Link>
          </Button>
          <span className="w-32 shrink-0 text-center text-sm font-medium">{formatMonth(m)}</span>
          <Button asChild variant="outline" size="icon">
            <Link href={`/calendar?month=${addMonths(m, 1)}`} aria-label="Next month">
              <ChevronRight />
            </Link>
          </Button>
        </nav>
      </PageHead>
      <Stats className="mb-5 sm:grid-cols-4">
        <Stat label="Income" value={inr(income)} tone="credit" />
        <Stat label="Expenses" value={inr(expense)} tone="debit" />
        <Stat
          label="Still due this month"
          value={inr(sum(due.filter((u) => !u.inflow).map((u) => u.amount)))}
          note="EMIs, khata and scheduled payments"
        />
        <Stat
          label="Expected in"
          value={inr(sum(due.filter((u) => u.inflow).map((u) => u.amount)))}
          note="Repayments and scheduled income"
        />
      </Stats>
      <CalendarGrid key={m} days={days} today={f.today} />
    </>
  );
}
