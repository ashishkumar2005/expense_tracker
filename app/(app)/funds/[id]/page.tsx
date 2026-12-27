import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { RankBars } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { FundMenu } from "@/components/khata";
import { TxnItem } from "@/components/txn-row";
import { Badge, Empty, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance, searchTransactions } from "@/lib/data";
import { inr, round2, sum } from "@/lib/finance/money";

export const metadata = { title: "Fund" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await getFinance();
  const x = f.funds.find((y) => y.id === id);
  if (!x) notFound();
  const { rows } = await searchTransactions({ fund: id }, 5000);
  const out = rows.filter((t) => t.cash_effect < 0);
  const into = rows.filter((t) => t.cash_effect > 0);
  const left = round2(x.received - x.spent);
  const by = (k: (t: (typeof rows)[number]) => string) =>
    [...new Set(out.map(k))]
      .map((name) => ({ name, value: sum(out.filter((t) => k(t) === name).map((t) => t.amount)) }))
      .sort((a, b) => b.value - a.value);

  return (
    <>
      <Link
        href="/funds"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Funds
      </Link>
      <PageHead
        title={x.name}
        sub={
          <>
            {x.is_closed && <Badge className="mr-2">Closed</Badge>}
            {x.notes ||
              (into.length
                ? `From ${[...new Set(into.map((t) => t.person || t.title))].join(", ")}`
                : "No money added yet")}
          </>
        }
      >
        {!x.is_closed && (
          <>
            <OpenButton variant="outline" req={{ kind: "txn", type: "income", fund: id }}>
              Add money
            </OpenButton>
            {left > 0 && (
              <OpenButton req={{ kind: "txn", type: "expense", fund: id }}>
                Spend from this fund
              </OpenButton>
            )}
          </>
        )}
        {rows.length > 0 && (
          <Button asChild variant="outline">
            <a href={`/api/transactions.pdf?fund=${id}`}>
              <Download />
              PDF
            </a>
          </Button>
        )}
        <FundMenu fund={x} />
      </PageHead>
      <Stats className="grid-cols-1 sm:grid-cols-3">
        <Stat
          label="Total received"
          value={<span data-testid="received">{inr(x.received)}</span>}
          tone="credit"
        />
        <Stat
          label="Total spent"
          value={<span data-testid="spent">{inr(x.spent)}</span>}
          tone="debit"
        />
        <Stat
          label="Remaining balance"
          value={<span data-testid="left">{inr(left)}</span>}
          tone={left ? "good" : "settled"}
        />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="grid content-start gap-5">
          <Card>
            <CardHead
              title="Spent from this fund"
              hint={
                out.length
                  ? `${out.length} ${out.length === 1 ? "item" : "items"}, newest first`
                  : undefined
              }
            />
            {out.length ? (
              <ul className="divide-y border-t">
                {out.map((t) => (
                  <TxnItem key={t.id} t={t} />
                ))}
              </ul>
            ) : (
              <Empty
                title="Nothing spent yet"
                body={`Choose ${x.name} under Paid From when you add an expense.`}
              />
            )}
          </Card>
          <Card>
            <CardHead title="Money received" />
            {into.length ? (
              <ul className="divide-y border-t">
                {into.map((t) => (
                  <TxnItem key={t.id} t={t} />
                ))}
              </ul>
            ) : (
              <p className="px-5 pb-5 text-sm text-muted-foreground">
                Add income and choose this fund.
              </p>
            )}
          </Card>
        </div>
        <div className="grid content-start gap-5">
          <Card>
            <CardHead title="By category" />
            <div className="px-5 pb-4">
              <RankBars
                color="var(--bar-out)"
                total={x.spent}
                empty="Nothing spent yet."
                items={by((t) => t.category_name ?? "No category")}
              />
            </div>
          </Card>
          <Card>
            <CardHead title="By mode of payment" />
            <div className="px-5 pb-4">
              <RankBars
                color="var(--bar-out)"
                total={x.spent}
                empty="Nothing spent yet."
                items={by((t) => t.payment_method)}
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
