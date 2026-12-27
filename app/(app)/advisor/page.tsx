import { AdvisorChat } from "@/components/chat";
import { AiConsent } from "@/components/consent";
import { LoanPriority } from "@/components/loan-priority";
import { BudgetSuggestion } from "@/components/suggestion";
import { OpenButton } from "@/components/forms/host";
import { Badge, Empty, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { aiConfigured, env } from "@/lib/env";
import { advise } from "@/lib/finance/advisor";
import { formatMonth, monthStart } from "@/lib/finance/dates";
import { inr, pct, sum } from "@/lib/finance/money";
import { positionAt } from "@/lib/finance/position";

export const metadata = { title: "AI Financial Advisor" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const a = advise(f);
  const sp = await searchParams;
  const p = a.plan;
  const b = a.basis;
  const pos = positionAt(f);
  const ai = aiConfigured();
  const avgOf = (k: "personal" | "family") =>
    b.totals.length ? Math.round(sum(b.totals.map((t) => t[k])) / b.totals.length) : 0;

  return (
    <>
      <PageHead
        title="AI Financial Advisor"
        sub="Suggestions worked out from your own records. Each one shows the figures behind it."
      >
        {a.ready && (
          <Button asChild variant="outline">
            <a href="/api/report?only=insights">Download insights</a>
          </Button>
        )}
      </PageHead>
      {ai && !f.settings.ai_consent && <AiConsent host={new URL(env.aiUrl).host} />}
      <div className="grid gap-5 lg:grid-cols-[1.15fr_1fr]">
        <AdvisorChat ask={sp.ask} live={ai && f.settings.ai_consent} />
        <div className="grid content-start gap-5">
          <Card>
            <CardHead
              title="Your monthly picture"
              hint={a.ready ? `Averages over ${a.periodLabel}` : undefined}
            />
            {a.ready ? (
              <dl className="num divide-y border-t text-sm">
                {(
                  [
                    ["Income", inr(b.income)],
                    ["Essential spending", inr(b.essential)],
                    ["Non-essential spending", inr(b.discretionary)],
                    ["Personal / family", `${inr(avgOf("personal"))} / ${inr(avgOf("family"))}`],
                    ["EMIs", inr(p.emi)],
                    ["Left after spending and EMIs", inr(p.surplus)],
                    [
                      "Kept from income",
                      b.income ? `${inr(b.net)} (${pct(b.net / b.income)})` : "No income recorded",
                    ],
                    ["Total owed", inr(pos.liabilities)],
                    ["Emergency savings", `${inr(p.emergencyHave)} of ${inr(p.emergencyTarget)}`],
                  ] as [string, string][]
                ).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 px-5 py-2.5">
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="text-right font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <Empty
                title="Add some records first"
                body="Suggestions start once you have income and expenses recorded."
              >
                <OpenButton req={{ kind: "txn", type: "income" }}>Add income</OpenButton>
              </Empty>
            )}
            {b.partial && (
              <p className="border-t px-5 py-3 text-[13px] text-muted-foreground">
                Based on an unfinished month, so these figures will move.
              </p>
            )}
          </Card>
          {p.surplus > 0 && (
            <Card>
              <CardHead title="What to do with the surplus" hint={p.notes.join(" ")} />
              <Stats className="grid-cols-2 rounded-t-none border-x-0 border-b-0">
                <Stat label="Emergency fund" value={inr(p.emergency)} />
                <Stat label="Extra repayment" value={inr(p.debt)} />
                <Stat label="Savings goals" value={inr(p.goals)} />
                <Stat label="Cash buffer" value={inr(p.buffer)} />
              </Stats>
            </Card>
          )}
        </div>
      </div>
      {a.ready && (
        <div className="mt-5 grid gap-5">
          <Card>
            <CardHead
              title="Where you can spend less"
              hint={`${formatMonth(a.compare.current)} against ${formatMonth(a.compare.previous)} and your average`}
            />
            {a.expenses.length ? (
              <>
                <ul className="divide-y border-t">
                  {a.expenses.map((e) => (
                    <li key={e.category_id} className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-medium">{e.category}</p>
                        <Badge
                          tone={
                            e.priority === "High"
                              ? "bad"
                              : e.priority === "Medium"
                                ? "warn"
                                : "neutral"
                          }
                        >
                          {e.priority} priority
                        </Badge>
                        <OpenButton
                          size="sm"
                          variant="outline"
                          className="ml-auto"
                          req={{
                            kind: "budget",
                            edit: { category_id: e.category_id, amount: e.suggested },
                          }}
                        >
                          Set this limit
                        </OpenButton>
                      </div>
                      <dl className="num mt-2 grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] sm:flex sm:flex-wrap sm:gap-x-10">
                        {[
                          ["Current", inr(e.current)],
                          ["Previous month", inr(e.previous)],
                          ["Suggested limit", inr(e.suggested)],
                          ["Possible saving", `${inr(e.saving)} a month`],
                        ].map(([k, v]) => (
                          <div key={k}>
                            <dt className="text-muted-foreground">{k}</dt>
                            <dd className="text-sm font-semibold">{v}</dd>
                          </div>
                        ))}
                      </dl>
                      <p className="num mt-2 text-sm text-muted-foreground">
                        {e.reason} {e.action}
                      </p>
                    </li>
                  ))}
                </ul>
                <p className="num border-t px-5 py-3 text-sm">
                  Together, up to{" "}
                  <b className="font-semibold">{inr(sum(a.expenses.map((e) => e.saving)))}</b> a
                  month. This is an estimate, not a guarantee.
                </p>
              </>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-foreground">
                Nothing looks unusually high against your income and past months.
              </p>
            )}
          </Card>
          {a.loans.avalanche.length > 0 && <LoanPriority {...a.loans} extra={p.debt} />}
          {a.budgets.length > 0 && (
            <Card>
              <CardHead
                title="Suggested monthly budgets"
                hint="Accept, change or reject each one."
              />
              <ul className="divide-y border-t">
                {a.budgets.map((t) => (
                  <BudgetSuggestion key={t.key} tip={t} month={monthStart(f.today)} />
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
      <p className="mt-6 max-w-[80ch] text-[13px] text-muted-foreground">
        This is educational guidance based on what you recorded. It is not professional financial,
        tax, legal or investment advice, and savings are estimates. Check your lender's terms before
        paying a loan early.
      </p>
    </>
  );
}
