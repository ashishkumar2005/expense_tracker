import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ChartCard } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { RecordMenu } from "@/components/record-menu";
import { BudgetSuggestion } from "@/components/suggestion";
import { Badge, Empty, PageHead, Progress } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { advise } from "@/lib/finance/advisor";
import {
  addMonths,
  daysInMonth,
  formatMonth,
  formatMonthShort,
  isDate,
  monthStart,
} from "@/lib/finance/dates";
import { inr } from "@/lib/finance/money";
import { budgetsFor, lastMonths } from "@/lib/finance/position";

export const metadata = { title: "Budgets" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const sp = await searchParams;
  const cur = monthStart(f.today);
  const month = isDate(sp.month) ? monthStart(sp.month) : cur;
  const list = budgetsFor(f, month);
  const tips = month === cur ? advise(f).budgets : [];
  const left = daysInMonth(cur) - +f.today.slice(8) + 1;
  const tone = (u: number) =>
    (u >= 1 ? "bad" : u >= 0.75 ? "warn" : "info") as "bad" | "warn" | "info";
  const overall = list.find((b) => !b.category_id && b.scope === "all");

  return (
    <>
      <PageHead
        title="Budgets"
        sub="Limits for real spending. Loan principal and savings transfers do not count. Alerts come at 75%, 90% and 100%."
      >
        <OpenButton req={{ kind: "budget", month }}>Set a budget</OpenButton>
      </PageHead>
      <div className="mb-5 flex items-center gap-2">
        <Button asChild variant="outline" size="icon">
          <Link href={`?month=${addMonths(month, -1)}`} aria-label="Previous month">
            <ChevronLeft />
          </Link>
        </Button>
        <span className="min-w-36 text-center text-sm font-medium">{formatMonth(month)}</span>
        <Button asChild variant="outline" size="icon">
          <Link href={`?month=${addMonths(month, 1)}`} aria-label="Next month">
            <ChevronRight />
          </Link>
        </Button>
      </div>
      <div className="grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHead
            title="Budget use"
            hint={
              month === cur ? `${left} ${left === 1 ? "day" : "days"} left this month` : undefined
            }
          />
          {list.length ? (
            <ul className="divide-y border-t">
              {list.map((b) => (
                <li key={b.id} className="px-5 py-4">
                  <div className="flex items-center gap-2">
                    <p className="min-w-0 flex-1 truncate font-medium">
                      {b.name}
                      {b.scope !== "all" && (
                        <Badge className="ml-2" tone="violet">
                          {b.scope === "family" ? "Family" : "Personal"}
                        </Badge>
                      )}
                    </p>
                    {b.used >= 1 ? (
                      <Badge tone="bad">{b.left < 0 ? "Over budget" : "Fully used"}</Badge>
                    ) : b.used >= 0.9 ? (
                      <Badge tone="warn">90% used</Badge>
                    ) : b.used >= 0.75 ? (
                      <Badge tone="warn">75% used</Badge>
                    ) : null}
                    <RecordMenu
                      name={`${b.name} budget`}
                      edit={{
                        kind: "budget",
                        month,
                        edit: {
                          id: b.id,
                          scope: b.scope,
                          category_id: b.category_id,
                          amount: b.amount,
                          repeats: b.repeats,
                        },
                      }}
                      del={{ t: "record", table: "budgets", id: b.id }}
                      body={
                        b.inherited
                          ? "This budget repeats from an earlier month. Deleting it removes it from every month."
                          : "Your transactions are not affected."
                      }
                    />
                  </div>
                  <div className="mt-2">
                    <Progress value={b.used} tone={tone(b.used)} label={`${b.name} budget used`} />
                  </div>
                  <p className="num mt-2 flex flex-wrap justify-between gap-2 text-[13px] text-muted-foreground">
                    <span>
                      {inr(b.spent)} of {inr(b.amount)} ({Math.round(b.used * 100)}%)
                    </span>
                    <span className={b.left < 0 ? "font-medium text-negative" : ""}>
                      {b.left < 0
                        ? `${inr(-b.left)} over`
                        : `${inr(b.left)} left${month === cur ? `, about ${inr(Math.floor(b.left / left))} a day` : ""}`}
                    </span>
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={`No budgets for ${formatMonth(month)}`}
              body="Set an overall limit, or one for each category you want to watch."
            >
              <OpenButton req={{ kind: "budget", month }}>Set a budget</OpenButton>
            </Empty>
          )}
        </Card>
        <div className="grid content-start gap-5">
          <ChartCard
            title={overall ? "Overall budget and spending" : "Budgeted and spent"}
            hint="Last 6 months"
            type="bar"
            data={lastMonths(f.today, 6).map((m) => {
              const x = budgetsFor(f, m);
              const o = x.find((b) => !b.category_id && b.scope === "all");
              const l = o ? [o] : x.filter((b) => b.category_id && b.scope === "all");

              return {
                label: formatMonthShort(m),
                budget: l.reduce((s, b) => s + b.amount, 0),
                spent: l.reduce((s, b) => s + b.spent, 0),
              };
            })}
            series={[
              { key: "budget", name: "Budget", color: "c1" },
              { key: "spent", name: "Spent", color: "bar-out" },
            ]}
          />
        </div>
      </div>
      {tips.length > 0 && (
        <Card className="mt-5">
          <CardHead
            title="Suggested budgets"
            hint="Worked out from your past spending, income, EMIs and goals. Nothing changes until you accept."
          />
          <ul className="divide-y border-t">
            {tips.map((t) => (
              <BudgetSuggestion key={t.key} tip={t} month={cur} />
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
