import { Download } from "lucide-react";
import { ChartCard, RankBars } from "@/components/charts";
import { ReportForm } from "@/components/report-form";
import { Flow, netTone, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { formatDate, formatMonth } from "@/lib/finance/dates";
import { inr } from "@/lib/finance/money";
import { buildReport } from "@/lib/report";

export const metadata = { title: "Reports" };

const Table = ({ head, rows }: { head: string[]; rows: React.ReactNode[][] }) => (
  <div className="overflow-x-auto border-t">
    <table className="num w-full text-sm">
      <thead>
        <tr className="text-[13px] text-muted-foreground">
          {head.map((h, i) => (
            <th
              key={i}
              className={
                "whitespace-nowrap px-5 py-2.5 font-medium " + (i ? "text-right" : "text-left")
              }
            >
              {h}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i} className="border-t">
            {r.map((c, j) => (
              <td key={j} className={"px-5 py-2.5 " + (j ? "whitespace-nowrap text-right" : "")}>
                {c}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const raw = await searchParams;
  const sp = Object.fromEntries(Object.entries(raw).filter(([, v]) => typeof v === "string"));
  const f = await getFinance();
  const r = await buildReport(sp);
  const t = r.totals;
  const q = new URLSearchParams(sp);
  const link = (format: string) => {
    const x = new URLSearchParams(q);
    x.set("format", format);
    return `/api/report?${x}`;
  };

  return (
    <>
      <PageHead title="Reports">
        <Button asChild>
          <a href={link("pdf")}>
            <Download />
            PDF
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={link("xlsx")}>
            <Download />
            Excel
          </a>
        </Button>
        <Button asChild variant="outline">
          <a href={link("csv")}>
            <Download />
            CSV
          </a>
        </Button>
      </PageHead>
      <ReportForm
        key={q.toString()}
        categories={f.categories}
        members={f.members}
        initial={{ ...sp, type: r.type, date: sp.date ?? f.today, from: r.from, to: r.to }}
      />
      <div className="mb-4 mt-7">
        <h2 className="text-xl font-semibold">{r.title}</h2>
        <p className="text-sm text-muted-foreground">
          {r.period}
          {r.labels.length ? `. ${r.labels.join(", ")}` : ""}
        </p>
      </div>
      <Stats className="sm:grid-cols-4">
        <Stat
          label="Total income"
          tone="credit"
          value={inr(t.income)}
          note={`${inr(r.prev.income)} before`}
        />
        <Stat
          label="Total expenses"
          tone="debit"
          value={inr(t.expense)}
          note={`${inr(r.prev.expense)} before`}
        />
        <Stat
          label="Net cash flow"
          value={inr(t.net)}
          note="Income minus expenses"
          tone={netTone(t.net)}
        />
        <Stat label="Moved to savings" value={inr(t.saved)} />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Income and expenses"
          type="bar"
          data={r.series}
          series={[
            { key: "income", name: "Income", color: "bar-in" },
            { key: "expense", name: "Expenses", color: "bar-out" },
          ]}
        />
        <Card>
          <CardHead title="Spending by category" />
          <div className="max-h-80 overflow-y-auto px-5 pb-4">
            <RankBars items={r.categories} total={t.expense} />
          </div>
        </Card>
        <Card>
          <CardHead title="Personal and family" />
          <div className="px-5 pb-4">
            <RankBars
              total={t.expense}
              items={[
                { name: "Personal", value: t.personal },
                { name: "Family", value: t.family },
              ].filter((x) => x.value)}
            />
            {r.members.length > 0 && (
              <>
                <h3 className="mt-3 text-[13px] font-medium text-muted-foreground">By member</h3>
                <RankBars total={t.expense} items={r.members} />
              </>
            )}
          </div>
        </Card>
        <Card>
          <CardHead title={`Compared with ${r.prevLabel}`} />
          <Table
            head={["", "This period", "Earlier", "Change"]}
            rows={(
              [
                ["Income", t.income, r.prev.income],
                ["Expenses", t.expense, r.prev.expense],
                ["Net savings", t.net, r.prev.net],
              ] as const
            ).map(([k, a, b]) => [k, inr(a), inr(b), inr(a - b, { sign: true })])}
          />
        </Card>
      </div>
      {r.type === "yearly" && (
        <Card className="mt-5">
          <CardHead title="Month by month" />
          <Table
            head={["Month", "Income", "Expenses", "Net"]}
            rows={r.series.map((x) => [
              x.label,
              inr(x.income),
              inr(x.expense),
              inr(x.income - x.expense),
            ])}
          />
        </Card>
      )}
      {r.budgets.length > 0 && (
        <Card className="mt-5">
          <CardHead title="Budget performance" />
          <Table
            head={["Budget", "Limit", "Spent", "Left", "Used"]}
            rows={r.budgets.map((b) => [
              b.name,
              inr(b.amount),
              inr(b.spent),
              inr(b.left),
              `${Math.round(b.used * 100)}%`,
            ])}
          />
        </Card>
      )}
      {r.worth.length > 0 && (
        <Card className="mt-5">
          <CardHead title="Net worth and health score" />
          <Table
            head={["Month end", "Net worth", "Health score"]}
            rows={r.worth.map((x) => [formatMonth(x.month), inr(x.netWorth), x.score ?? "No data"])}
          />
        </Card>
      )}
      {r.loans.length > 0 && (
        <Card className="mt-5">
          <CardHead title="Loans" />
          <Table
            head={["Loan", "With", "Original", "Outstanding"]}
            rows={r.loans.map((l) => [
              l.title,
              l.counterparty,
              inr(l.principal),
              inr(l.st.outstanding),
            ])}
          />
        </Card>
      )}
      {r.repayments.length > 0 && (
        <Card className="mt-5">
          <CardHead title="Loan repayments" />
          <Table
            head={["Loan", "Date", "Principal", "Interest", "Total"]}
            rows={r.repayments.map((x) => [
              `${x.loan} (${x.direction === "given" ? "received" : "paid"})`,
              formatDate(x.paid_on),
              inr(x.principal_component),
              inr(x.interest_component + x.charges_component),
              inr(x.amount),
            ])}
          />
        </Card>
      )}
      {r.insightsAsked && (
        <Card className="mt-5">
          <CardHead
            title="Insights"
            hint="Estimates from your records. Educational guidance, not professional advice."
          >
            <Button asChild variant="outline" size="sm">
              <a href="/api/report?only=insights">Download separately</a>
            </Button>
          </CardHead>
          {r.insights.length ? (
            <ul className="num list-disc space-y-2 px-5 pb-5 pl-9 text-sm">
              {r.insights.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-5 text-sm text-muted-foreground">
              There is not enough recorded data for suggestions yet.
            </p>
          )}
        </Card>
      )}
      <Card className="mt-5">
        <CardHead
          title="Transactions"
          hint={`${r.transactions.length} in this period${r.transactions.length > 200 ? ". The first 200 are shown here; downloads include all of them" : ""}`}
        />
        {r.transactions.length ? (
          <Table
            head={["Title", "Date", "Category", "Method", "Cash effect"]}
            rows={r.transactions
              .slice(0, 200)
              .map((x) => [
                x.title,
                formatDate(x.txn_date),
                x.category_name ?? "None",
                x.payment_method,
                <Flow key="m" v={x.cash_effect} />,
              ])}
          />
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">No transactions in this period.</p>
        )}
      </Card>
    </>
  );
}
