import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { ChartCard, RankBars } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { PositionBar } from "@/components/position-bar";
import { FilteredRecord } from "@/components/filtered-record";
import { SmartFilters } from "@/components/smart-filters";
import { TxnItem } from "@/components/txn-row";
import {
  Badge,
  Empty,
  Flow,
  Money,
  netTone,
  PageHead,
  Progress,
  Stat,
  Stats,
} from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { cleanFilter, getFinance, rollup, searchTransactions } from "@/lib/data";
import {
  addDays,
  addMonths,
  formatDay,
  formatMonthShort,
  monthEnd,
  monthStart,
} from "@/lib/finance/dates";
import { healthAt } from "@/lib/finance/health";
import { inr, sum } from "@/lib/finance/money";
import {
  firstActivity,
  lastMonths,
  monthTotals,
  netWorthBreakdown,
  netWorthSeries,
  positionAt,
  totalsOf,
  upcoming,
  withStates,
} from "@/lib/finance/position";
import { khataSummary } from "@/lib/finance/khata";
import { dueBadge } from "@/lib/labels";
import { peopleOf } from "@/lib/people";
import { RANGES, readRange } from "@/lib/range";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Dashboard" };

export default async function Dashboard({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const { db, uid } = await requireUser();
  const sp = await searchParams;
  const r = readRange(sp, f.today);
  const { person, category, method } = cleanFilter(sp);
  const current = { person, category, method };
  const bar = (
    <>
      <PageHead title="Dashboard" />
      <SmartFilters
        key={JSON.stringify([r, current])}
        ranges={RANGES}
        value={r.key}
        from={r.from}
        to={r.to}
        people={peopleOf(f)}
        categories={f.categories}
        current={current}
      />
    </>
  );
  if (person || category || method)
    return (
      <>
        {bar}
        <FilteredRecord
          filter={{
            from: r.from,
            to: r.to,
            ...Object.fromEntries(Object.entries(current).filter(([, v]) => v)),
          }}
          label={r.label}
        />
      </>
    );

  const [rows, recent, { data: alerts }] = await Promise.all([
    rollup(r.from, r.to, "day"),
    searchTransactions({}, 9),
    db
      .from("notifications")
      .select("id,title,body,severity,href")
      .eq("user_id", uid)
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(4),
  ]);
  const t = totalsOf(rows, f);
  const nw = netWorthBreakdown(f);
  const p = nw.position;
  const h = healthAt(f);
  const loans = withStates(f);
  const kb = khataSummary(f, {});
  const funds = f.funds.filter((x) => !x.is_closed);
  const prev = positionAt(f, monthEnd(addMonths(monthStart(f.today), -1)));
  const growth = p.netWorth - prev.netWorth;
  const hasPrev = firstActivity(f) < monthStart(f.today);
  const first = firstActivity(f);
  const months = lastMonths(f.today, 12)
    .filter((m, i) => m >= first || i >= 9)
    .map((m) => ({ m, t: monthTotals(f, m), label: formatMonthShort(m) }));
  const years = [...new Set(f.rollup.map((x) => x.d.slice(0, 4)))].sort().map((y) => ({
    label: y,
    spent: sum(
      f.rollup.filter((x) => x.d.startsWith(y) && x.type === "expense").map((x) => x.total),
    ),
  }));
  const worth = netWorthSeries(f, 12).map((x) => ({
    label: formatMonthShort(x.month),
    worth: x.netWorth,
    assets: x.assets,
    liabilities: x.liabilities,
  }));
  const reps = months.map((x) => {
    const l = f.repayments.filter(
      (y) =>
        y.paid_on.startsWith(x.m.slice(0, 7)) &&
        f.loans.find((z) => z.id === y.loan_id)?.direction === "taken",
    );

    return {
      label: x.label,
      principal: sum(l.map((y) => y.principal_component)),
      interest: sum(l.map((y) => y.interest_component + y.charges_component)),
    };
  });
  const cats = Object.entries(t.byCategory)
    .map(([id, value]) => ({
      name: f.categories.find((c) => c.id === id)?.name ?? "No category",
      value,
      href: `/transactions?from=${r.from}&to=${r.to}&type=expense${id === "none" ? "" : `&category=${id}`}`,
    }))
    .sort((a, b) => b.value - a.value);
  const next = upcoming(f, addDays(f.today, -365), addDays(f.today, 45)).slice(0, 6);
  const repName = (id: string) => f.loans.find((l) => l.id === id);
  const isNew = !recent.count && !f.loans.length;

  return (
    <>
      {bar}
      {isNew && (
        <Card className="mb-5">
          <Empty
            title="Start with your balance and first entry"
            body="Set the cash you have now, then add income and expenses as they happen. Everything here updates from your records."
          >
            <Button asChild variant="outline">
              <Link href="/settings#financial">Set opening balance</Link>
            </Button>
            <OpenButton req={{ kind: "txn", type: "expense" }}>Add an expense</OpenButton>
          </Empty>
        </Card>
      )}
      <div className="grid gap-5 lg:grid-cols-[1.9fr_1fr]">
        <Card className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[13px] text-muted-foreground">Net worth</h2>
              <p
                data-testid="net-worth"
                className={
                  "num mt-0.5 text-4xl font-semibold tracking-tight " +
                  (p.netWorth > 0 ? "text-net-pos" : p.netWorth < 0 ? "text-net-neg" : "")
                }
              >
                {inr(p.netWorth)}
              </p>
            </div>
            {hasPrev && (
              <p className="text-sm text-muted-foreground">
                <Money v={growth} sign tone className="font-medium" /> since last month
              </p>
            )}
          </div>
          <div className="mt-5">
            <PositionBar assets={nw.assets} liabilities={nw.liabilities} />
          </div>
        </Card>
        <Card className="flex flex-col p-5">
          <h2 className="text-[13px] text-muted-foreground">Financial health score</h2>
          {h.score == null ? (
            <p className="mt-2 text-sm">
              Not enough data yet. Record your income and a few expenses to see your score.
            </p>
          ) : (
            <>
              <p className="num mt-0.5 text-4xl font-semibold tracking-tight">
                {h.score}
                <span className="text-lg font-normal text-muted-foreground"> / 100</span>
              </p>
              <p className="mb-3 text-sm font-medium">{h.band}</p>
              <Progress
                label="Financial health score"
                value={h.score / 100}
                tone={h.score >= 70 ? "good" : h.score >= 50 ? "warn" : "bad"}
              />
              <p className="mt-3 text-sm text-muted-foreground">
                Weakest area:{" "}
                {[...h.areas]
                  .filter((a) => a.score != null)
                  .sort((a, b) => a.score! - b.score!)[0]
                  .label.toLowerCase()}
                .
              </p>
            </>
          )}
          <Link
            href="/health"
            className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-medium text-primary hover:underline"
          >
            See the breakdown
            <ArrowRight className="size-4" />
          </Link>
        </Card>
      </div>
      <Stats className="mt-5 md:grid-cols-4">
        <Stat label="Total income" value={inr(t.income)} note={r.label} tone="credit" />
        <Stat label="Total expenses" value={inr(t.expense)} note={r.label} tone="debit" />
        <Stat
          label="Available cash"
          value={inr(p.cash)}
          note="Cash and bank, now"
          tone={netTone(p.cash)}
        />
        <Stat label="Total savings" value={inr(p.savings)} note="In savings goals" />
        <Stat
          label="Money lent"
          value={inr(sum(loans.filter((l) => l.direction === "given").map((l) => l.principal)))}
          note="All loans given"
        />
        <Stat
          label="Money borrowed"
          value={inr(sum(loans.filter((l) => l.direction === "taken").map((l) => l.principal)))}
          note="All loans taken"
        />
        <Stat
          label="Outstanding receivables"
          value={inr(p.receivable)}
          note="Loans and khata, owed to you"
          tone="credit"
        />
        <Stat
          label="Outstanding payables"
          value={inr(p.payable)}
          note="Loans and khata, to repay"
          tone="debit"
        />
      </Stats>
      <div className="mt-5 flex flex-wrap gap-2" aria-label="Quick actions">
        <OpenButton size="sm" variant="soft" req={{ kind: "txn", type: "income" }}>
          Add income
        </OpenButton>
        <OpenButton size="sm" variant="soft" req={{ kind: "txn", type: "expense" }}>
          Add expense
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "khata", direction: "gave" }}>
          You gave
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "khata", direction: "got" }}>
          You got
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "loan", direction: "given" }}>
          Give loan
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "loan", direction: "taken" }}>
          Take loan
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "repay" }}>
          Record repayment
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "member" }}>
          Add family member
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "budget" }}>
          Set budget
        </OpenButton>
        <OpenButton size="sm" variant="outline" req={{ kind: "goal" }}>
          Add savings goal
        </OpenButton>
        <Button size="sm" variant="outline" asChild>
          <Link href="/reports">Generate report</Link>
        </Button>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card className="overflow-hidden">
          <CardHead title="Khata Book" hint="People only, including loans with them">
            <Button asChild variant="ghost" size="sm">
              <Link href="/khata">Open</Link>
            </Button>
          </CardHead>
          <dl className="grid grid-cols-3 gap-px border-t bg-border [&>div]:bg-card">
            <Stat label="You will get" value={inr(kb.get)} tone={kb.get ? "credit" : "settled"} />
            <Stat label="You will give" value={inr(kb.give)} tone={kb.give ? "debit" : "settled"} />
            <Stat
              label="Overdue today"
              value={inr(kb.overdue)}
              tone={kb.overdue ? "overdue" : undefined}
            />
          </dl>
        </Card>
        <Card>
          <CardHead title="Funds" hint="Whose money is left, and how much">
            <Button asChild variant="ghost" size="sm">
              <Link href="/funds">Open</Link>
            </Button>
          </CardHead>
          {funds.length ? (
            <ul className="divide-y border-t">
              {funds.slice(0, 3).map((x) => (
                <li key={x.id} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                  <Link
                    href={`/funds/${x.id}`}
                    className="min-w-0 flex-1 truncate font-medium hover:underline"
                  >
                    {x.name}
                  </Link>
                  <span className="num text-muted-foreground">{inr(x.spent)} spent</span>
                  <Money v={x.received - x.spent} tone className="font-semibold" />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-sm text-muted-foreground">
              Tag money you receive, such as &ldquo;Papa - Dec Fund&rdquo;, to see where it is
              spent.
            </p>
          )}
        </Card>
        <ChartCard
          title="Income and expenses"
          hint="By month"
          type="bar"
          data={months.map((x) => ({ label: x.label, income: x.t.income, expense: x.t.expense }))}
          series={[
            { key: "income", name: "Income", color: "bar-in" },
            { key: "expense", name: "Expenses", color: "bar-out" },
          ]}
        />
        <Card>
          <CardHead title="Where the money went" hint={r.label} />
          <div className="max-h-[300px] overflow-y-auto px-5 pb-4">
            <RankBars items={cats} total={t.expense} color="var(--bar-out)" />
          </div>
        </Card>
        <Card>
          <CardHead title="Recent transactions">
            <Button asChild variant="ghost" size="sm">
              <Link href="/transactions">View all</Link>
            </Button>
          </CardHead>
          {recent.rows.length ? (
            <ul className="divide-y border-t">
              {recent.rows.map((x) => (
                <TxnItem key={x.id} t={x} actions={false} />
              ))}
            </ul>
          ) : (
            <Empty
              title="No transactions yet"
              body="Your latest income and expenses appear here."
            />
          )}
        </Card>
        <div className="grid content-start gap-5">
          <Card>
            <CardHead title="Upcoming payments" hint="Next 45 days, and anything overdue" />
            {next.length ? (
              <ul className="divide-y border-t">
                {next.map((u, i) => (
                  <li key={i} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <span className="w-14 shrink-0 text-muted-foreground">{formatDay(u.date)}</span>
                    <Link
                      href={
                        u.kind === "scheduled"
                          ? "/transactions/scheduled"
                          : u.kind === "khata"
                            ? `/khata/${u.id}`
                            : `/loans/${u.id}`
                      }
                      className="min-w-0 flex-1 truncate font-medium hover:underline"
                    >
                      {u.title}
                    </Link>
                    {dueBadge(u.date, f.today)[1] !== "neutral" && (
                      <Badge tone={dueBadge(u.date, f.today)[1]}>
                        {dueBadge(u.date, f.today)[0]}
                      </Badge>
                    )}
                    <Flow v={u.inflow ? u.amount : -u.amount} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-foreground">Nothing is due soon.</p>
            )}
          </Card>
          <Card>
            <CardHead title="Alerts">
              <Button asChild variant="ghost" size="sm">
                <Link href="/notifications">View all</Link>
              </Button>
            </CardHead>
            {alerts?.length ? (
              <ul className="divide-y border-t">
                {alerts.map((a) => (
                  <li key={a.id} className="flex gap-3 px-5 py-3 text-sm">
                    <span
                      className={
                        "mt-1.5 size-2 shrink-0 rounded-full " +
                        {
                          critical: "bg-overdue",
                          warning: "bg-[#e0a021]",
                          success: "bg-positive",
                          info: "bg-primary",
                        }[a.severity as string]
                      }
                    />
                    <Link href={a.href || "/notifications"} className="min-w-0">
                      <span className="font-medium hover:underline">{a.title}</span>
                      <span className="block text-[13px] text-muted-foreground">{a.body}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-foreground">You are all caught up.</p>
            )}
          </Card>
        </div>
        <ChartCard
          title="Monthly spending"
          type="line"
          data={months.map((x) => ({ label: x.label, spent: x.t.expense }))}
          series={[{ key: "spent", name: "Spent", color: "bar-out" }]}
        />
        <ChartCard
          title="Yearly spending"
          hint="Calendar years"
          type="bar"
          data={years}
          series={[{ key: "spent", name: "Spent", color: "bar-out" }]}
        />
        <ChartCard
          title="Personal and family spending"
          type="stack"
          data={months.map((x) => ({ label: x.label, personal: x.t.personal, family: x.t.family }))}
          series={[
            { key: "personal", name: "Personal", color: "c1" },
            { key: "family", name: "Family", color: "c3" },
          ]}
        />
        <ChartCard
          title="Monthly savings"
          hint="Income minus expenses"
          type="bar"
          data={months.map((x) => ({ label: x.label, net: x.t.net }))}
          series={[{ key: "net", name: "Saved", color: "bar-pos", signed: true }]}
        />
        <ChartCard
          title="Loan repayments"
          hint="What you paid on borrowed money"
          type="stack"
          data={reps}
          series={[
            { key: "principal", name: "Principal", color: "c1" },
            { key: "interest", name: "Interest and charges", color: "c2" },
          ]}
          empty="Repayments you make will appear here."
        />
        <ChartCard
          title="Assets and liabilities"
          type="bar"
          data={worth}
          series={[
            { key: "assets", name: "Assets", color: "bar-in" },
            { key: "liabilities", name: "Liabilities", color: "bar-out" },
          ]}
        />
        <ChartCard
          className="lg:col-span-2"
          title="Net worth growth"
          type="line"
          data={worth}
          series={[{ key: "worth", name: "Net worth", color: "bar-pos" }]}
        />
        <Card>
          <CardHead title="Recently added loans" />
          {f.loans.length ? (
            <ul className="divide-y border-t">
              {[...loans]
                .sort((a, b) => b.created_at.localeCompare(a.created_at))
                .slice(0, 4)
                .map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <Link
                      href={`/loans/${l.id}`}
                      className="min-w-0 flex-1 truncate font-medium hover:underline"
                    >
                      {l.title}
                    </Link>
                    <span className="text-muted-foreground">
                      {l.direction === "given" ? "Lent" : "Borrowed"}
                    </span>
                    <Money v={l.principal} className="font-medium" />
                  </li>
                ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-sm text-muted-foreground">
              Loans you give or take appear here.
            </p>
          )}
        </Card>
        <Card>
          <CardHead title="Recent repayments" />
          {f.repayments.length ? (
            <ul className="divide-y border-t">
              {f.repayments.slice(0, 4).map((x) => (
                <li key={x.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                  <span className="w-14 shrink-0 text-muted-foreground">
                    {formatDay(x.paid_on)}
                  </span>
                  <Link
                    href={`/loans/${x.loan_id}`}
                    className="min-w-0 flex-1 truncate font-medium hover:underline"
                  >
                    {repName(x.loan_id)?.title}
                  </Link>
                  <Flow v={repName(x.loan_id)?.direction === "given" ? x.amount : -x.amount} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-sm text-muted-foreground">Repayments appear here.</p>
          )}
        </Card>
      </div>
    </>
  );
}
