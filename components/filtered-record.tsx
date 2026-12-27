import Link from "next/link";
import { Download } from "lucide-react";
import { filteredRollup, getFinance, searchTransactions, type TxnFilter } from "@/lib/data";
import {
  addDays,
  addMonths,
  diffDays,
  formatDay,
  formatMonthShort,
  monthStart,
} from "@/lib/finance/dates";
import { inr, round2, sum } from "@/lib/finance/money";
import { signed, totalsOf } from "@/lib/finance/position";
import { ChartCard, RankBars } from "./charts";
import { TxnItem } from "./txn-row";
import { Empty, netTone, Stat, Stats } from "./ui/bits";
import { Button } from "./ui/button";
import { Card, CardHead } from "./ui/card";

export async function FilteredRecord({
  filter,
  label,
}: {
  filter: TxnFilter & { from?: string; to?: string };
  label: string;
}) {
  const f = await getFinance();
  const from = filter.from!;
  const to = filter.to! > f.today ? f.today : filter.to!;
  const long = diffDays(from, to) > 62;
  const [rows, list] = await Promise.all([
    filteredRollup(filter, "day"),
    searchTransactions(filter, 25),
  ]);
  const t = totalsOf(rows, f);
  const q = new URLSearchParams(filter as Record<string, string>);
  const cat = f.categories.find((c) => c.id === filter.category);
  const title = [filter.person, cat?.name, filter.method].filter(Boolean).join(" · ");
  const party = f.parties.find(
    (p) => p.name.toLowerCase() === filter.person?.toLowerCase() && p.in_khata,
  );
  const data: { label: string; in: number; out: number }[] = [];
  const put = (l: string, a: string, b: string) => {
    const x = rows.filter((r) => r.d >= a && r.d <= b).map(signed);
    data.push({
      label: l,
      in: sum(x.filter((v) => v > 0)),
      out: sum(x.filter((v) => v < 0).map((v) => -v)),
    });
  };
  if (long)
    for (let m = monthStart(from); m <= to && data.length < 60; m = addMonths(m, 1))
      put(formatMonthShort(m), m, addDays(addMonths(m, 1), -1));
  else {
    const step = diffDays(from, to) > 14 ? 7 : 1;
    for (let d = from; d <= to; d = addDays(d, step)) put(formatDay(d), d, addDays(d, step - 1));
  }

  const cats = Object.entries(t.byCategory)
    .map(([id, value]) => ({
      name: f.categories.find((c) => c.id === id)?.name ?? "No category",
      value,
    }))
    .sort((a, b) => b.value - a.value);
  const net = round2(list.money_in - list.money_out);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 pr-1">
        <div>
          <h2 className="text-xl font-semibold">{title}</h2>
          <p className="text-sm text-muted-foreground">{label}. Every entry that matches.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {party && (
            <Button asChild variant="outline" size="sm">
              <Link href={`/khata/${party.id}`}>Open khata</Link>
            </Button>
          )}
          {list.count > 0 && (
            <>
              <Button asChild variant="outline" size="sm">
                <a href={`/api/transactions.csv?${q}`}>
                  <Download />
                  CSV
                </a>
              </Button>
              <Button asChild variant="outline" size="sm">
                <a href={`/api/transactions.pdf?${q}`}>
                  <Download />
                  PDF
                </a>
              </Button>
            </>
          )}
        </div>
      </div>
      <Stats className="sm:grid-cols-5">
        <Stat label="Income" value={inr(list.income)} tone="credit" />
        <Stat
          label="Expenses"
          value={<span data-testid="record-expense">{inr(list.expense)}</span>}
          tone="debit"
        />
        <Stat label="All money in" value={inr(list.money_in)} note="With loans and khata" />
        <Stat label="All money out" value={inr(list.money_out)} note="With loans and khata" />
        <Stat label="Net" value={inr(net, { sign: true })} tone={netTone(net)} />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <ChartCard
          title="Money in and out"
          type="bar"
          data={data}
          series={[
            { key: "in", name: "In", color: "bar-in" },
            { key: "out", name: "Out", color: "bar-out" },
          ]}
          empty="No entries in this period."
        />
        <Card>
          <CardHead title="Spending by category" />
          <div className="max-h-[300px] overflow-y-auto px-5 pb-4">
            <RankBars items={cats} total={t.expense} color="var(--bar-out)" />
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHead
            title="Entries"
            hint={`${list.count} ${list.count === 1 ? "entry" : "entries"}`}
          >
            {list.count > 25 && (
              <Button asChild variant="ghost" size="sm">
                <Link href={`/transactions?${q}`}>View all</Link>
              </Button>
            )}
          </CardHead>
          {list.rows.length ? (
            <ul className="divide-y border-t">
              {list.rows.map((x) => (
                <TxnItem key={x.id} t={x} />
              ))}
            </ul>
          ) : (
            <Empty title="No matching entries" body="Try a longer period or clear a filter." />
          )}
        </Card>
      </div>
    </>
  );
}
