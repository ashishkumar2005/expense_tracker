import Link from "next/link";
import { ChartCard, RankBars } from "@/components/charts";
import { AccessList, InviteButton, type Access } from "@/components/family";
import { OpenButton } from "@/components/forms/host";
import { RangePicker } from "@/components/range-picker";
import { RecordMenu } from "@/components/record-menu";
import { Empty, netTone, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance, rollup } from "@/lib/data";
import { formatMonthShort } from "@/lib/finance/dates";
import { inr, sum } from "@/lib/finance/money";
import { lastMonths, monthTotals, totalsOf } from "@/lib/finance/position";
import { readRange } from "@/lib/range";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Family" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const { db, uid } = await requireUser();
  const r = readRange(await searchParams, f.today);
  const [rows, { data: acc }, { data: profs }] = await Promise.all([
    rollup(r.from, r.to, "day"),
    db.from("family_access").select("*").order("created_at"),
    db.from("profiles").select("id,username,display_name"),
  ]);
  const fam = rows.filter((x) => x.scope === "family");
  const t = totalsOf(fam, f);
  const savings = sum(f.goals.filter((g) => g.scope === "family").map((g) => g.saved));
  const who = (id: string) => profs?.find((p) => p.id === id)?.display_name ?? "Someone";
  const spend = (m: string | null, type: string) =>
    sum(fam.filter((x) => x.member === m && x.type === type).map((x) => x.total));
  const byMember = [
    ...f.members.map((m) => ({
      name: m.name,
      value: spend(m.id, "expense"),
      href: `/transactions?member=${m.id}&type=expense&from=${r.from}&to=${r.to}`,
    })),
    {
      name: "Whole family",
      value: spend(null, "expense"),
      href: `/transactions?scope=family&type=expense&from=${r.from}&to=${r.to}`,
    },
  ]
    .filter((x) => x.value)
    .sort((a, b) => b.value - a.value);
  const map = (a: Record<string, string>, id: string): Access => ({
    id: a.id,
    name: who(id),
    role: a.role as "viewer",
    status: a.status,
    owner_id: a.owner_id,
    member: f.members.find((m) => m.id === a.family_member_id)?.name,
  });
  const given = (acc ?? []).filter((a) => a.owner_id === uid).map((a) => map(a, a.member_user_id));
  const received = (acc ?? [])
    .filter((a) => a.member_user_id === uid)
    .map((a) => map(a, a.owner_id));

  return (
    <>
      <PageHead
        title="Family"
        sub="Entries marked Family, kept separate from your personal records."
      >
        <Button asChild variant="outline">
          <Link href="/reports?scope=family">Family report</Link>
        </Button>
        <OpenButton req={{ kind: "member" }}>Add family member</OpenButton>
      </PageHead>
      {received.length > 0 && (
        <Card className="mb-5">
          <CardHead title="Shared with you" />
          <AccessList items={received} mine={false} />
        </Card>
      )}
      <div className="mb-5">
        <RangePicker key={r.key + r.from} value={r.key} from={r.from} to={r.to} />
      </div>
      <Stats className="sm:grid-cols-4">
        <Stat label="Family income" tone="credit" value={inr(t.income)} note={r.label} />
        <Stat label="Family expenses" tone="debit" value={inr(t.expense)} note={r.label} />
        <Stat
          label="Left over"
          tone={netTone(t.net)}
          value={inr(t.net)}
          note="Income minus expenses"
        />
        <Stat label="Family savings" value={inr(savings)} note="In family goals" />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card>
          <CardHead title="Members" />
          {f.members.length ? (
            <ul className="divide-y border-t">
              {f.members.map((m) => (
                <li key={m.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="grid size-9 place-items-center rounded-full bg-violet text-sm font-semibold uppercase text-violet-foreground">
                    {m.name[0]}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{m.name}</p>
                    <p className="text-xs text-muted-foreground">{m.relation}</p>
                  </div>
                  <div className="num text-right text-sm">
                    <p className="font-medium">{inr(spend(m.id, "expense"))} spent</p>
                    {spend(m.id, "income") > 0 && (
                      <p className="text-xs text-muted-foreground">
                        {inr(spend(m.id, "income"))} earned
                      </p>
                    )}
                  </div>
                  <RecordMenu
                    name={m.name}
                    edit={{ kind: "member", edit: m }}
                    del={{ t: "record", table: "family_members", id: m.id }}
                    body="Their transactions stay in your records, listed under the whole family."
                  />
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title="No family members yet"
              body="Add people to see who spends what. They do not need an account."
            />
          )}
        </Card>
        <Card>
          <CardHead title="Spending by member" hint={r.label} />
          <div className="px-5 pb-4">
            <RankBars items={byMember} total={t.expense} />
          </div>
        </Card>
        <Card>
          <CardHead title="Spending by category" hint={r.label} />
          <div className="max-h-80 overflow-y-auto px-5 pb-4">
            <RankBars
              total={t.expense}
              items={Object.entries(t.byCategory)
                .map(([id, value]) => ({
                  name: f.categories.find((c) => c.id === id)?.name ?? "No category",
                  value,
                }))
                .sort((a, b) => b.value - a.value)}
            />
          </div>
        </Card>
        <ChartCard
          title="Family income and expenses"
          type="bar"
          data={lastMonths(f.today, 6).map((m) => {
            const x = monthTotals(f, m, "family");
            return { label: formatMonthShort(m), income: x.income, expense: x.expense };
          })}
          series={[
            { key: "income", name: "Income", color: "bar-in" },
            { key: "expense", name: "Expenses", color: "bar-out" },
          ]}
        />
        <Card className="lg:col-span-2">
          <CardHead
            title="Who can see family records"
            hint="Off by default. Loans, savings, net worth, reports and personal entries are never shared."
          >
            <InviteButton members={f.members} />
          </CardHead>
          {given.length ? (
            <AccessList items={given} mine />
          ) : (
            <p className="px-5 pb-5 text-sm text-muted-foreground">
              Only you can see your records.
            </p>
          )}
        </Card>
      </div>
    </>
  );
}
