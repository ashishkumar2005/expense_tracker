import Link from "next/link";
import { OpenButton } from "@/components/forms/host";
import { Badge, Empty, PageHead, Progress, Stat, Stats } from "@/components/ui/bits";
import { Card } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { inr, pct, round2, sum } from "@/lib/finance/money";

export const metadata = { title: "Funds" };

export default async function Page() {
  const f = await getFinance();
  const live = f.funds.filter((x) => !x.is_closed);
  const left = (x: (typeof f.funds)[number]) => round2(x.received - x.spent);

  return (
    <>
      <PageHead
        title="Funds"
        sub="Keep money from one source apart and see exactly where it went. Fund money is part of your available cash, not extra."
      >
        <OpenButton variant="outline" req={{ kind: "fund" }}>
          Add empty fund
        </OpenButton>
        <OpenButton req={{ kind: "txn", type: "income", fund: "new" }}>
          Add money to a new fund
        </OpenButton>
      </PageHead>
      {f.funds.length > 0 && (
        <Stats className="mb-5 grid-cols-3">
          <Stat
            label="Total received"
            value={inr(sum(live.map((x) => x.received)))}
            tone="credit"
          />
          <Stat label="Total spent" value={inr(sum(live.map((x) => x.spent)))} tone="debit" />
          <Stat label="Remaining" value={inr(sum(live.map(left)))} note="Open funds" tone="good" />
        </Stats>
      )}
      {f.funds.length ? (
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {f.funds.map((x) => (
            <li key={x.id}>
              <Link href={`/funds/${x.id}`} className="block">
                <Card className="p-5 transition-colors hover:border-ring">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="min-w-0 truncate font-semibold">{x.name}</h2>
                    {x.is_closed ? (
                      <Badge>Closed</Badge>
                    ) : x.entries > 0 && !left(x) ? (
                      <Badge tone="settled">Fully used</Badge>
                    ) : null}
                  </div>
                  <p className="num mt-3 text-2xl font-semibold">
                    {inr(left(x))}
                    <span className="text-sm font-normal text-muted-foreground">
                      {" "}
                      left of {inr(x.received)}
                    </span>
                  </p>
                  <div className="mt-3">
                    <Progress
                      label={`${x.name} used`}
                      value={x.received ? x.spent / x.received : 0}
                      tone={x.received && x.spent / x.received >= 0.9 ? "warn" : "info"}
                    />
                  </div>
                  <p className="num mt-1.5 text-[13px] text-muted-foreground">
                    {inr(x.spent)} spent{x.received ? ` (${pct(x.spent / x.received)})` : ""}
                  </p>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Card>
          <Empty
            title="No funds yet"
            body="When Papa gives ₹15,000, add it as income in a new fund. Then choose that fund under Paid From when you spend it."
          >
            <OpenButton req={{ kind: "txn", type: "income", fund: "new" }}>
              Add money to a new fund
            </OpenButton>
          </Empty>
        </Card>
      )}
    </>
  );
}
