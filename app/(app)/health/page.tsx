import Link from "next/link";
import { ChartCard } from "@/components/charts";
import { Badge, Empty, PageHead, Progress, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { formatMonth, formatMonthShort } from "@/lib/finance/dates";
import { AREAS, healthAt, healthSeries, type AreaKey } from "@/lib/finance/health";

export const metadata = { title: "Financial Health" };

export default async function Page() {
  const f = await getFinance();
  const h = healthAt(f);
  const s = healthSeries(f, 12);
  const prev = s.at(-2)!.score;
  const known = h.areas.filter((a) => a.score != null).sort((a, b) => b.score! - a.score!);
  const first = s.find((x) => x.score != null)?.score;
  const tone = (n: number) =>
    (n >= 70 ? "good" : n >= 50 ? "warn" : "bad") as "good" | "warn" | "bad";
  const todo = known.filter((a) => a.score! < 85).reverse();

  return (
    <>
      <PageHead
        title="Financial Health"
        sub="A guide to your money habits, worked out from your own records. It is not a credit score or a bank assessment."
      >
        <Button asChild variant="outline">
          <Link href="/advisor?ask=How%20can%20I%20improve%20my%20financial%20health%20score%3F">
            Ask how to improve
          </Link>
        </Button>
      </PageHead>
      <div className="grid gap-5 lg:grid-cols-[1fr_1.7fr]">
        <Card className="p-5">
          <h2 className="text-[13px] text-muted-foreground">Your score</h2>
          {h.score == null ? (
            <p className="mt-2 text-sm">
              Not enough data yet. Record your income and expenses for a few weeks. An overall score
              needs income and at least three areas.
            </p>
          ) : (
            <>
              <p className="num text-6xl font-semibold tracking-tight">{h.score}</p>
              <p className="mt-1 font-medium">{h.band}</p>
              <div className="mt-4">
                <Progress label="Overall score" value={h.score / 100} tone={tone(h.score)} />
              </div>
            </>
          )}
          <p className="mt-4 text-[13px] text-muted-foreground">
            {h.basis.months.length
              ? `Based on ${h.basis.partial ? `${formatMonth(h.basis.months[0])} so far, so expect it to move` : h.basis.months.map(formatMonth).join(", ")}.`
              : ""}
            {h.missing.length
              ? ` Left out for lack of data: ${h.missing.join(", ")}. This does not lower your score.`
              : ""}
          </p>
        </Card>
        <ChartCard
          title="Score over 12 months"
          type="line"
          money={false}
          domain={[0, 100]}
          data={s.map((x) => ({ label: formatMonthShort(x.month), score: x.score }))}
          series={[{ key: "score", name: "Score", color: "c1" }]}
        />
      </div>
      <Stats className="mt-5 sm:grid-cols-5">
        <Stat label="Last month" value={prev ?? "No data"} />
        <Stat label="Six months ago" value={s.at(-7)!.score ?? "No data"} />
        <Stat
          label="Change this year"
          value={
            h.score != null && first != null
              ? `${h.score - first > 0 ? "+" : h.score < first ? "−" : ""}${Math.abs(h.score - first)}`
              : "No data"
          }
          note="Since the first score in 12 months"
        />
        <Stat
          label="Strongest area"
          value={<span className="text-base">{known[0]?.label ?? "No data"}</span>}
        />
        <Stat
          label="Weakest area"
          value={
            <span className="text-base">{known.length > 1 ? known.at(-1)!.label : "No data"}</span>
          }
        />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHead title="Score by area" />
          <ul className="divide-y border-t">
            {h.areas.map((a) => (
              <li key={a.key} className="px-5 py-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="font-medium">
                    {a.label}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      Weight {a.weight}%
                    </span>
                  </p>
                  {a.score == null ? (
                    <Badge>Insufficient data</Badge>
                  ) : (
                    <span className="num font-semibold">
                      {a.score}
                      <span className="text-xs font-normal text-muted-foreground"> / 100</span>
                    </span>
                  )}
                </div>
                {a.score != null && (
                  <div className="mt-2">
                    <Progress label={a.label} value={a.score / 100} tone={tone(a.score)} />
                  </div>
                )}
                <p className="num mt-2 text-sm text-muted-foreground">{a.detail}</p>
              </li>
            ))}
          </ul>
        </Card>
        <Card className="h-fit">
          <CardHead title="What to work on" hint="Lowest area first" />
          {todo.length ? (
            <ol className="divide-y border-t">
              {todo.map((a) => (
                <li key={a.key} className="px-5 py-3.5 text-sm">
                  <p className="font-medium">{a.label}</p>
                  <p className="num mt-0.5">{a.action}</p>
                </li>
              ))}
            </ol>
          ) : known.length ? (
            <p className="px-5 pb-5 text-sm">Every measured area is above 85. Keep going.</p>
          ) : (
            <Empty
              title="Nothing to show yet"
              body="Suggestions appear once there is something to measure."
            />
          )}
        </Card>
      </div>
      <Card className="mt-5">
        <details>
          <summary className="px-5 py-4 text-[15px] font-semibold">
            How the score is calculated
          </summary>
          <div className="border-t px-5 py-4 text-sm">
            <p className="max-w-[70ch]">
              The score is a weighted average of six areas, each marked from 0 to 100 on
              straight-line scales. Income and spending use your last three completed months. An
              area without enough data is left out and its weight is shared among the others, so
              missing records are never treated as poor results. Past scores are recalculated from
              your records at each month end.
            </p>
            <dl className="mt-4 space-y-3">
              {(Object.keys(AREAS) as AreaKey[]).map((k) => (
                <div key={k}>
                  <dt className="font-medium">
                    {AREAS[k].label} ({AREAS[k].weight}%)
                  </dt>
                  <dd className="max-w-[75ch] text-muted-foreground">{AREAS[k].method}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-muted-foreground">
              85 to 100 Excellent. 70 to 84 Good. 50 to 69 Needs improvement. 30 to 49 Financial
              risk. 0 to 29 Critical attention required.
            </p>
          </div>
        </details>
      </Card>
    </>
  );
}
