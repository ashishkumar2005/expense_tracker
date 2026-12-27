import Link from "next/link";
import { ChartCard, RankBars } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { RemindButtons } from "@/components/khata";
import { SmartFilters } from "@/components/smart-filters";
import {
  Badge,
  Empty,
  Flow,
  netTone,
  PageHead,
  Stat,
  Stats,
  type Tone,
} from "@/components/ui/bits";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import {
  addDays,
  addMonths,
  diffDays,
  formatDay,
  formatMonthShort,
  monthStart,
} from "@/lib/finance/dates";
import { dueLabel, khataSummary, reminders, type Reminder } from "@/lib/finance/khata";
import { inr, sum } from "@/lib/finance/money";
import { dueBadge } from "@/lib/labels";
import { KHATA_RANGES, readRange, type KhataRange } from "@/lib/range";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Khata Book" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const { db, uid } = await requireUser();
  const sp = await searchParams;
  const all = !sp.range || sp.range === "all" || !KHATA_RANGES.some(([k]) => k === sp.range);
  const r = readRange(sp, f.today);
  const range: KhataRange = all ? "all" : r.key;
  const current = {
    person: sp.person,
    category: f.categories.some((c) => c.id === sp.category) ? sp.category : undefined,
    method: sp.method,
  };
  const filter = { ...current, ...(all ? {} : { from: r.from, to: r.to }) };
  const k = khataSummary(f, filter);
  const narrowed = !all || !!(current.person || current.category || current.method);
  const { data: me } = await db.from("profiles").select("display_name").eq("id", uid).single();
  const from = me?.display_name ?? "";
  const rows = k.accounts.map((a) => {
    const p = k.pieces.filter((x) => x.party_id === a.party.id);
    const net = narrowed ? sum(p.map((x) => (x.side === "get" ? x.left : -x.left))) : a.balance;
    const late = sum(p.filter((x) => x.due && x.due < f.today).map((x) => x.left));
    const due =
      p
        .map((x) => x.due)
        .filter(Boolean)
        .sort()[0] ?? null;

    return { a, net, late, due, any: p.length > 0 };
  });
  const pending = rows
    .filter((x) => x.any || x.net)
    .sort((x, y) => y.late - x.late || Math.abs(y.net) - Math.abs(x.net));
  const settled = narrowed ? [] : rows.filter((x) => !x.any && !x.net);
  const rem = reminders(k.pieces, f.today);
  const start = all ? addMonths(monthStart(f.today), -5) : r.from;
  const stop = all ? f.today : r.to;
  const byMonth = diffDays(start, stop) > 62;
  const step = diffDays(start, stop) > 14 ? 7 : 1;
  const chart: { label: string; gave: number; got: number }[] = [];
  const bucket = (label: string, a: string, b: string) => {
    const l = k.lines.filter((x) => x.date >= a && x.date <= b);
    const t = (d: string) => sum(l.filter((x) => x.direction === d).map((x) => x.amount));
    chart.push({ label, gave: t("gave"), got: t("got") });
  };
  if (byMonth)
    for (let m = monthStart(start); m <= stop && chart.length < 60; m = addMonths(m, 1))
      bucket(formatMonthShort(m), m, addDays(addMonths(m, 1), -1));
  else
    for (let d = start; d <= stop; d = addDays(d, step))
      bucket(formatDay(d), d, addDays(d, step - 1));

  const Group = ({
    title,
    tone,
    items,
    none,
  }: {
    title: string;
    tone: Tone;
    items: Reminder[];
    none: string;
  }) => (
    <div>
      <h3 className="flex items-center gap-2 border-t bg-muted/40 px-5 py-2 text-[13px] font-medium">
        {title}
        <Badge tone={items.length ? tone : "neutral"}>{items.length}</Badge>
      </h3>
      {items.length ? (
        <ul className="divide-y">
          {items.map((x) => (
            <li key={x.party_id + x.side + x.due} className="flex items-center gap-3 px-5 py-3">
              <div className="min-w-0 flex-1">
                <Link
                  href={`/khata/${x.party_id}`}
                  className="block truncate text-sm font-medium hover:underline"
                >
                  {x.name}
                </Link>
                <p className="num text-xs text-muted-foreground">
                  {x.side === "get" ? "Owes you" : "You owe"} {inr(x.amount)} · {dueLabel(x.days)}
                </p>
              </div>
              {x.side === "get" ? (
                <RemindButtons
                  compact
                  name={x.name}
                  phone={x.phone}
                  amount={x.amount}
                  due={x.due}
                  late={x.days < 0}
                  from={from}
                />
              ) : (
                <OpenButton
                  size="sm"
                  variant="outline"
                  req={{ kind: "khata", direction: "gave", person: x.name, amount: x.amount }}
                >
                  Pay
                </OpenButton>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-5 py-3 text-[13px] text-muted-foreground">{none}</p>
      )}
    </div>
  );

  return (
    <>
      <PageHead
        title="Khata Book"
        sub={
          <>
            Who owes whom, person by person. Loans with people are included. Bank loans stay on the{" "}
            <Link href="/loans" className="font-medium text-primary hover:underline">
              Loans page
            </Link>
            .
          </>
        }
      >
        <OpenButton variant="outline" req={{ kind: "party" }}>
          Add person
        </OpenButton>
        <OpenButton variant="outline" req={{ kind: "khata", direction: "got" }}>
          You got
        </OpenButton>
        <OpenButton req={{ kind: "khata", direction: "gave" }}>You gave</OpenButton>
      </PageHead>
      <SmartFilters
        key={JSON.stringify([range, filter])}
        ranges={KHATA_RANGES}
        value={range}
        from={r.from}
        to={r.to}
        people={k.accounts.map((a) => a.party.name)}
        categories={f.categories}
        current={current}
      />
      <Stats className="sm:grid-cols-4">
        <Stat
          label="You will get"
          value={<span data-testid="get">{inr(k.get)}</span>}
          note="Receivables"
          tone={k.get ? "credit" : "settled"}
        />
        <Stat
          label="You will give"
          value={<span data-testid="give">{inr(k.give)}</span>}
          note="Payables"
          tone={k.give ? "debit" : "settled"}
        />
        <Stat
          label="Net balance"
          value={<span data-testid="net">{inr(k.net, { sign: true })}</span>}
          note={k.net > 0 ? "In your favour" : k.net < 0 ? "You owe more" : "All settled"}
          tone={netTone(k.net)}
        />
        <Stat
          label="Overdue today"
          value={<span data-testid="overdue">{inr(k.overdue)}</span>}
          note={
            k.overdue
              ? `${k.overduePeople} ${k.overduePeople === 1 ? "person" : "people"}, ${inr(k.overdueGet)} owed to you`
              : "Nothing is late"
          }
          tone={k.overdue ? "overdue" : undefined}
        />
      </Stats>
      {narrowed && (
        <p className="mt-2 text-[13px] text-muted-foreground">
          Showing what is still unpaid on entries{" "}
          {all
            ? "that match your filters"
            : `dated ${r.label.toLowerCase().startsWith("this") || r.key === "today" ? r.label.toLowerCase() : r.label}`}
          . Choose All to see full balances.
        </p>
      )}
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.5fr_1fr]">
        <div className="grid content-start gap-5">
          <Card>
            <CardHead
              title="Pending"
              hint={
                pending.length
                  ? `${pending.length} ${pending.length === 1 ? "person" : "people"}`
                  : undefined
              }
            />
            {pending.length ? (
              <ul className="divide-y border-t">
                {pending.map(({ a, net, late, due }) => {
                  const b = due ? dueBadge(due, f.today) : null;

                  return (
                    <li key={a.party.id}>
                      <Link
                        href={`/khata/${a.party.id}`}
                        className="flex items-center gap-3 px-5 py-3.5 transition-colors hover:bg-muted/50"
                      >
                        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-violet font-semibold uppercase text-violet-foreground">
                          {a.party.name[0]}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate font-medium">{a.party.name}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                            {b ? (
                              <Badge tone={b[1]}>
                                {b[0]}
                                {late && late !== Math.abs(net) ? `: ${inr(late)}` : ""}
                              </Badge>
                            ) : (
                              "No due date"
                            )}
                            {a.last && <span>Last entry {formatDay(a.last)}</span>}
                          </p>
                        </div>
                        <div className="text-right">
                          <Flow v={net} className="text-sm" />
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {net > 0 ? "You will get" : net < 0 ? "You will give" : "Settled"}
                          </p>
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <Empty
                title={
                  narrowed
                    ? "Nothing pending here"
                    : k.accounts.length
                      ? "All clear"
                      : "Your Khata Book is empty"
                }
                body={
                  narrowed
                    ? "Try another period or clear the filters."
                    : k.accounts.length
                      ? "Nobody owes anything, in either direction."
                      : "Record money or goods you gave or got, and each person gets a running balance."
                }
              >
                {!k.accounts.length && (
                  <>
                    <OpenButton variant="outline" req={{ kind: "khata", direction: "got" }}>
                      You got
                    </OpenButton>
                    <OpenButton req={{ kind: "khata", direction: "gave" }}>You gave</OpenButton>
                  </>
                )}
              </Empty>
            )}
          </Card>
          {settled.length > 0 && (
            <Card>
              <CardHead title="Settled" hint="Balance is ₹0. The full history is kept." />
              <ul className="divide-y border-t">
                {settled.map(({ a }) => (
                  <li key={a.party.id}>
                    <Link
                      href={`/khata/${a.party.id}`}
                      className="flex items-center gap-3 px-5 py-3 hover:bg-muted/50"
                    >
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">
                        {a.party.name}
                      </span>
                      <Badge tone="settled">
                        {a.lines.length ? "Settled / All clear" : "No entries"}
                      </Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
        <Card className="h-fit overflow-hidden">
          <CardHead
            title="Reminders"
            hint="WhatsApp and SMS open with the message ready. You press send."
          />
          <Group title="Overdue" tone="overdue" items={rem.overdue} none="Nothing is overdue." />
          <Group title="Due today" tone="due" items={rem.today} none="Nothing is due today." />
          <Group
            title="Upcoming, next 7 days"
            tone="due"
            items={rem.upcoming}
            none="Nothing in the next 7 days."
          />
        </Card>
        <ChartCard
          title="Gave and got"
          hint={all ? "Last 6 months" : r.label}
          type="bar"
          data={chart}
          series={[
            { key: "gave", name: "You gave", color: "bar-out" },
            { key: "got", name: "You got", color: "bar-in" },
          ]}
          empty="No entries in this period."
        />
        <Card>
          <CardHead title="Largest balances" />
          <div className="max-h-[300px] overflow-y-auto px-5 pb-4">
            <RankBars
              empty="Nothing is pending."
              items={pending
                .filter((x) => x.net)
                .sort((x, y) => Math.abs(y.net) - Math.abs(x.net))
                .slice(0, 10)
                .map((x) => ({
                  name: `${x.a.party.name} (${x.net > 0 ? "get" : "give"})`,
                  value: Math.abs(x.net),
                  color: x.net > 0 ? "var(--bar-in)" : "var(--bar-out)",
                  href: `/khata/${x.a.party.id}`,
                }))}
            />
          </div>
        </Card>
      </div>
    </>
  );
}
