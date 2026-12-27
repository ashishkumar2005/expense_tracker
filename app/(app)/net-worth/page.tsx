import Link from "next/link";
import { ChartCard, RankBars } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { PositionBar } from "@/components/position-bar";
import { RecordMenu } from "@/components/record-menu";
import { Badge, Empty, Money, netTone, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { advise } from "@/lib/finance/advisor";
import { addMonths, formatDate, formatMonthShort, monthEnd, monthStart } from "@/lib/finance/dates";
import { khataBalances } from "@/lib/finance/khata";
import { inr, pct, round2 } from "@/lib/finance/money";
import {
  ASSET_KINDS,
  firstActivity,
  LIABILITY_KINDS,
  netWorthBreakdown,
  netWorthSeries,
  positionAt,
} from "@/lib/finance/position";

export const metadata = { title: "Net Worth" };

export default async function Page() {
  const f = await getFinance();
  const b = netWorthBreakdown(f);
  const p = b.position;
  const prevEnd = monthEnd(addMonths(monthStart(f.today), -1));
  const prev = positionAt(f, prevEnd);
  const has = firstActivity(f) < monthStart(f.today);
  const g = p.netWorth - prev.netWorth;
  const tips = advise(f).netWorthTips;
  const kb = khataBalances(f, f.today);
  const lent = round2(p.receivable - kb.get);
  const owed = round2(p.payable - kb.give);
  const s = netWorthSeries(f, 24);
  const rows = s.map((x) => ({
    label: formatMonthShort(x.month),
    worth: x.netWorth,
    assets: x.assets,
    liabilities: x.liabilities,
  }));
  const change = s.slice(-12).map((x, i, a) => ({
    label: formatMonthShort(x.month),
    change: i ? Math.round((x.netWorth - a[i - 1].netWorth) * 100) / 100 : null,
  }));
  const yr = [...new Set(s.map((x) => x.month.slice(0, 4)))].map((y) => ({
    label: y,
    worth: s.filter((x) => x.month.startsWith(y)).at(-1)!.netWorth,
  }));

  return (
    <>
      <PageHead title="Net Worth" sub="Everything you own minus everything you owe.">
        <OpenButton variant="outline" req={{ kind: "liability" }}>
          Add liability
        </OpenButton>
        <OpenButton req={{ kind: "asset" }}>Add asset</OpenButton>
      </PageHead>
      <Stats className="sm:grid-cols-5">
        <Stat label="Total assets" tone="credit" value={inr(p.assets)} />
        <Stat label="Total liabilities" tone="debit" value={inr(p.liabilities)} />
        <Stat label="Net worth" value={inr(p.netWorth)} tone={netTone(p.netWorth)} />
        <Stat label="End of last month" value={has ? inr(prev.netWorth) : "No data"} />
        <Stat
          label="Change this month"
          value={has ? inr(g, { sign: true }) : "No data"}
          note={
            has && prev.netWorth
              ? `${g >= 0 ? "Up" : "Down"} ${pct(Math.abs(g / prev.netWorth), 1)}`
              : undefined
          }
          tone={!has || !g ? undefined : g > 0 ? "good" : "bad"}
        />
      </Stats>
      <Card className="mt-5 p-5">
        <PositionBar assets={b.assets} liabilities={b.liabilities} />
      </Card>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <ChartCard
          className="lg:col-span-2"
          title="Net worth over time"
          hint="Month ends, up to two years"
          type="line"
          data={rows}
          series={[{ key: "worth", name: "Net worth", color: "bar-pos" }]}
        >
          <p className="mt-2 text-xs text-muted-foreground">
            Cash, savings and loans are recalculated from your records for each month. Items you
            value yourself use the figure saved that month, or today's value where none was saved.
          </p>
        </ChartCard>
        <ChartCard
          title="Monthly change"
          type="bar"
          data={change}
          series={[{ key: "change", name: "Change", color: "bar-pos", signed: true }]}
          empty="Shows up from your second month."
        />
        <ChartCard
          title="Year by year"
          hint="At each year end, and today"
          type="bar"
          data={yr}
          series={[{ key: "worth", name: "Net worth", color: "bar-pos" }]}
        />
        <Card>
          <CardHead title="Asset breakdown" />
          <div className="px-5 pb-4">
            <RankBars
              items={b.assets.filter((x) => x.value > 0).sort((x, y) => y.value - x.value)}
              total={p.assets}
              empty="No assets yet."
            />
          </div>
        </Card>
        <Card>
          <CardHead title="Liability breakdown" />
          <div className="px-5 pb-4">
            <RankBars
              items={b.liabilities.sort((x, y) => y.value - x.value)}
              total={p.liabilities}
              empty="You owe nothing."
            />
          </div>
        </Card>
        <Card>
          <CardHead title="Assets" />
          <ul className="divide-y border-t text-sm">
            {(
              [
                ["Available cash", p.cash, "/transactions"],
                ["Savings goals", p.savings, "/goals"],
                ["Money lent to others", lent, "/loans?show=given"],
                ["Khata: you will get", kb.get, "/khata"],
              ] as const
            ).map(([n, v, h]) => (
              <li key={n} className="flex items-center gap-3 px-5 py-3">
                <Link href={h} className="flex-1 font-medium hover:underline">
                  {n}
                </Link>
                <Badge>Automatic</Badge>
                <Money v={v} className="font-medium" />
              </li>
            ))}
            {f.assets.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{a.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {ASSET_KINDS[a.kind]} · since {formatDate(a.as_of)}
                  </p>
                </div>
                <Money v={a.value} className="font-medium" />
                <RecordMenu
                  name={a.name}
                  edit={{ kind: "asset", edit: a }}
                  extra={[
                    {
                      label: "Buy or add with cash",
                      req: { kind: "move", move: "asset_buy", id: a.id, name: `Add to ${a.name}` },
                    },
                    {
                      label: "Sell or move to cash",
                      req: {
                        kind: "move",
                        move: "asset_sell",
                        id: a.id,
                        name: `Take from ${a.name}`,
                        max: a.value,
                      },
                    },
                  ]}
                  del={{ t: "record", table: "assets", id: a.id }}
                  body="It leaves your net worth. Cash entries linked to it stay."
                />
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardHead title="Liabilities" />
          <ul className="divide-y border-t text-sm">
            <li className="flex items-center gap-3 px-5 py-3">
              <Link href="/loans?show=taken" className="flex-1 font-medium hover:underline">
                Outstanding loans
              </Link>
              <Badge>Automatic</Badge>
              <Money v={owed} className="font-medium" />
            </li>
            <li className="flex items-center gap-3 px-5 py-3">
              <Link href="/khata" className="flex-1 font-medium hover:underline">
                Khata: you will give
              </Link>
              <Badge>Automatic</Badge>
              <Money v={kb.give} className="font-medium" />
            </li>
            {f.liabilities.map((a) => (
              <li key={a.id} className="flex items-center gap-3 px-5 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{a.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {LIABILITY_KINDS[a.kind]} · since {formatDate(a.as_of)}
                  </p>
                </div>
                <Money v={a.amount} className="font-medium" />
                <RecordMenu
                  name={a.name}
                  edit={{ kind: "liability", edit: a }}
                  extra={[
                    {
                      label: "Pay from cash",
                      req: {
                        kind: "move",
                        move: "liability_pay",
                        id: a.id,
                        name: `Pay ${a.name}`,
                        max: a.amount,
                      },
                    },
                  ]}
                  del={{ t: "record", table: "liabilities", id: a.id }}
                  body="It leaves your net worth. Cash entries linked to it stay."
                />
              </li>
            ))}
          </ul>
          {!f.liabilities.length && (
            <p className="border-t px-5 py-3 text-[13px] text-muted-foreground">
              Add credit card balances or debts that are not on the Loans page. Purchases already
              recorded as credit card expenses have reduced your cash, so leave those out.
            </p>
          )}
        </Card>
        <Card className="lg:col-span-2">
          <CardHead title="How to improve it" />
          {tips.length ? (
            <ul className="list-disc space-y-2 px-5 pb-5 pl-9 text-sm">
              {tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : (
            <Empty title="No suggestions yet" body="Add a month of income and expenses first." />
          )}
        </Card>
      </div>
    </>
  );
}
