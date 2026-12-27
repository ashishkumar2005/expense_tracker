import Link from "next/link";
import { ChartCard } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { Badge, Empty, Flow, PageHead, Progress, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { addDays, formatDate, formatDay, formatMonthShort } from "@/lib/finance/dates";
import { inr, sum } from "@/lib/finance/money";
import { lastMonths, upcoming, withStates, type LoanWithState } from "@/lib/finance/position";
import { cn } from "@/lib/utils";

export const metadata = { title: "Loans" };

import { dueBadge, STATUS } from "@/lib/labels";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const f = await getFinance();
  const all = withStates(f);
  const given = all.filter((l) => l.direction === "given");
  const taken = all.filter((l) => l.direction === "taken");
  const show = ["given", "taken"].includes(sp.show) ? sp.show : "all";
  const status = STATUS[sp.status] ? sp.status : "";
  const list = all
    .filter((l) => (show === "all" || l.direction === show) && (!status || l.st.status === status))
    .sort(
      (a, b) =>
        +(a.st.status === "fully_repaid") - +(b.st.status === "fully_repaid") ||
        b.st.overdueCount - a.st.overdueCount ||
        b.st.outstanding - a.st.outstanding,
    );
  const s = (x: LoanWithState[], k: "outstanding" | "interestPaid" | "totalPaid") =>
    sum(x.map((l) => l.st[k]));
  const overdue = all.filter((l) => l.st.overdueCount);
  const next = upcoming(f, f.today, addDays(f.today, 45)).filter((u) => u.kind === "emi");
  const months = lastMonths(f.today, 12).map((m) => {
    const r = (d: string) =>
      sum(
        f.repayments
          .filter(
            (x) =>
              x.paid_on.startsWith(m.slice(0, 7)) &&
              f.loans.find((l) => l.id === x.loan_id)?.direction === d,
          )
          .map((x) => x.amount),
      );
    return { label: formatMonthShort(m), paid: r("taken"), received: r("given") };
  });
  const people = [...new Set(all.map((l) => l.direction + "|" + l.counterparty.toLowerCase()))]
    .map((k) => {
      const x = all.filter((l) => l.direction + "|" + l.counterparty.toLowerCase() === k);

      return {
        name: x[0].counterparty,
        direction: x[0].direction,
        n: x.length,
        total: sum(x.map((l) => l.principal)),
        left: s(x, "outstanding"),
      };
    })
    .sort((a, b) => b.left - a.left);
  const tab = (k: string, l: string) => (
    <Link
      key={k}
      href={`/loans?show=${k}${status ? `&status=${status}` : ""}`}
      scroll={false}
      aria-current={show === k ? "true" : undefined}
      className={cn(
        "rounded-full border px-3 py-1.5 text-[13px] font-medium text-muted-foreground",
        show === k && "border-primary bg-soft text-soft-foreground",
      )}
    >
      {l}
    </Link>
  );

  return (
    <>
      <PageHead
        title="Loans"
        sub="Money you gave and money you took. Principal is never counted as income or spending; only interest and charges are."
      >
        <Button asChild variant="outline">
          <Link href="/khata">Khata Book</Link>
        </Button>
        <OpenButton variant="outline" req={{ kind: "repay" }}>
          Record repayment
        </OpenButton>
        <OpenButton variant="outline" req={{ kind: "loan", direction: "given" }}>
          Give loan
        </OpenButton>
        <OpenButton req={{ kind: "loan", direction: "taken" }}>Take loan</OpenButton>
      </PageHead>
      <Stats className="sm:grid-cols-4">
        <Stat label="Total money lent" value={inr(sum(given.map((l) => l.principal)))} />
        <Stat label="Total received back" value={inr(s(given, "totalPaid"))} />
        <Stat label="Outstanding receivables" value={inr(s(given, "outstanding"))} tone="credit" />
        <Stat label="Interest earned" value={inr(s(given, "interestPaid"))} />
        <Stat label="Total money borrowed" value={inr(sum(taken.map((l) => l.principal)))} />
        <Stat label="Total repaid" value={inr(s(taken, "totalPaid"))} />
        <Stat label="Outstanding payables" value={inr(s(taken, "outstanding"))} tone="debit" />
        <Stat label="Interest paid" value={inr(s(taken, "interestPaid"))} />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.7fr_1fr]">
        <Card className="h-fit">
          <div className="flex flex-wrap items-center gap-2 px-5 py-4">
            {tab("all", "All")}
            {tab("given", "I gave")}
            {tab("taken", "I took")}
            <span className="mx-1 h-5 w-px bg-border" />
            {Object.entries(STATUS).map(([k, [l]]) => (
              <Link
                key={k}
                scroll={false}
                href={`/loans?show=${show}${status === k ? "" : `&status=${k}`}`}
                aria-current={status === k ? "true" : undefined}
                className={cn(
                  "rounded-full px-2.5 py-1.5 text-[13px] text-muted-foreground hover:bg-muted",
                  status === k && "bg-muted font-medium text-foreground",
                )}
              >
                {l}
              </Link>
            ))}
          </div>
          {list.length ? (
            <ul className="divide-y border-t">
              {list.map((l) => (
                <li key={l.id}>
                  <Link
                    href={`/loans/${l.id}`}
                    className="block px-5 py-4 transition-colors hover:bg-muted/50"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{l.title}</p>
                        <p className="text-[13px] text-muted-foreground">
                          {l.direction === "given" ? "Lent to" : "Borrowed from"} {l.counterparty}
                        </p>
                      </div>
                      <div className="text-right">
                        <Flow v={l.direction === "given" ? l.st.outstanding : -l.st.outstanding} />
                        <p className="num text-xs text-muted-foreground">of {inr(l.principal)}</p>
                      </div>
                    </div>
                    <div className="mt-3">
                      <Progress
                        value={l.st.progress}
                        label={`${l.title} repaid`}
                        tone={l.st.overdueCount ? "bad" : l.st.outstanding ? "info" : "good"}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                      {l.st.overdueCount ? (
                        <Badge tone="overdue">{dueBadge(l.st.oldestOverdue!, f.today)[0]}</Badge>
                      ) : l.st.next && dueBadge(l.st.next.date, f.today)[1] === "due" ? (
                        <Badge tone="due">{dueBadge(l.st.next.date, f.today)[0]}</Badge>
                      ) : (
                        <Badge tone={STATUS[l.st.status][1]}>{STATUS[l.st.status][0]}</Badge>
                      )}
                      <span className="num">
                        {l.st.overdueCount
                          ? `${inr(l.st.overdueAmount)} overdue since ${formatDay(l.st.oldestOverdue!)}`
                          : l.st.next
                            ? `Next ${inr(l.st.next.amount - l.st.next.paid)} on ${formatDay(l.st.next.date)}`
                            : l.st.outstanding
                              ? l.end_date
                                ? `Due by ${formatDate(l.end_date)}`
                                : "No fixed date"
                              : "Closed"}
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={all.length ? "No loans match" : "No loans yet"}
              body={
                all.length
                  ? "Choose another filter."
                  : "Add money you gave or took, and track every repayment here."
              }
            />
          )}
        </Card>
        <div className="grid content-start gap-5">
          {overdue.length > 0 && (
            <Card>
              <CardHead title="Overdue" />
              <ul className="divide-y border-t">
                {overdue.map((l) => (
                  <li key={l.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                    <Link
                      className="min-w-0 flex-1 truncate font-medium hover:underline"
                      href={`/loans/${l.id}`}
                    >
                      {l.title}
                    </Link>
                    <Badge tone="overdue">{inr(l.st.overdueAmount)}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card>
            <CardHead title="Upcoming EMIs" hint="Next 45 days" />
            {next.length ? (
              <ul className="divide-y border-t">
                {next.map((u, i) => (
                  <li key={i} className="flex gap-3 px-5 py-3 text-sm">
                    <span className="w-14 text-muted-foreground">{formatDay(u.date)}</span>
                    <Link
                      className="min-w-0 flex-1 truncate font-medium hover:underline"
                      href={`/loans/${u.id}`}
                    >
                      {u.title}
                    </Link>
                    <Flow v={-u.amount} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-foreground">No instalments are due.</p>
            )}
          </Card>
          <Card>
            <CardHead title="By person or lender" />
            {people.length ? (
              <ul className="divide-y border-t">
                {people.map((p) => (
                  <li
                    key={p.direction + p.name}
                    className="flex items-center gap-3 px-5 py-3 text-sm"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.name}</p>
                      <p className="num text-xs text-muted-foreground">
                        {p.n} {p.n === 1 ? "loan" : "loans"}, {inr(p.total)}{" "}
                        {p.direction === "given" ? "lent" : "borrowed"}
                      </p>
                    </div>
                    <span className="num text-right font-medium">
                      {inr(p.left)}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {p.direction === "given" ? "owed to you" : "you owe"}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-foreground">
                Names appear here once you add loans.
              </p>
            )}
          </Card>
        </div>
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Given and taken"
          hint="Original amounts and what is left"
          type="bar"
          data={[
            {
              label: "Given",
              total: sum(given.map((l) => l.principal)),
              left: s(given, "outstanding"),
            },
            {
              label: "Taken",
              total: sum(taken.map((l) => l.principal)),
              left: s(taken, "outstanding"),
            },
          ]}
          series={[
            { key: "total", name: "Original", color: "c1" },
            { key: "left", name: "Outstanding", color: "c2" },
          ]}
        />
        <ChartCard
          title="Monthly repayments"
          type="bar"
          data={months}
          series={[
            { key: "paid", name: "Paid by you", color: "bar-out" },
            { key: "received", name: "Received by you", color: "bar-in" },
          ]}
        />
        <ChartCard
          className="lg:col-span-2"
          title="Balance by loan"
          hint="Principal repaid and still outstanding"
          type="stack"
          data={all.slice(0, 12).map((l) => ({
            label: l.title.length > 14 ? l.title.slice(0, 13) + "…" : l.title,
            repaid: l.st.principalRepaid,
            left: l.st.outstanding,
          }))}
          series={[
            { key: "repaid", name: "Repaid", color: "c1" },
            { key: "left", name: "Outstanding", color: "c2" },
          ]}
        />
      </div>
    </>
  );
}
