import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { RankBars } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { SharedRow } from "@/components/shared-row";
import { Empty, netTone, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import {
  addMonths,
  formatMonth,
  isDate,
  monthEnd,
  monthStart,
  todayIST,
} from "@/lib/finance/dates";
import { inr, sum } from "@/lib/finance/money";
import type { Category, Member, Txn } from "@/lib/finance/types";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Shared family records" };

export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const { db, uid } = await requireUser();
  const month = isDate(sp.month) ? monthStart(sp.month) : monthStart(todayIST());
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const { data: a } = await db
    .from("family_access")
    .select("role,status")
    .eq("owner_id", id)
    .eq("member_user_id", uid)
    .eq("status", "active")
    .maybeSingle();
  if (!a) notFound();
  const all: Txn[] = [];
  for (let i = 0; ; i += 500) {
    const { data } = await db
      .from("transactions")
      .select("*")
      .eq("user_id", id)
      .gte("txn_date", month)
      .lte("txn_date", monthEnd(month))
      .order("txn_date", { ascending: false })
      .order("id")
      .range(i, i + 499);
    all.push(...((data ?? []) as Txn[]));
    if ((data?.length ?? 0) < 500) break;
  }

  const [{ data: p }, { data: cats }, { data: mem }] = await Promise.all([
    db.from("profiles").select("display_name").eq("id", id).maybeSingle(),
    db.from("categories").select("*").eq("user_id", id).order("name"),
    db.from("family_members").select("*").eq("user_id", id).order("name"),
  ]);
  const c = (cats ?? []) as Category[];
  const m = (mem ?? []) as Member[];
  const name = p?.display_name ?? "Family";
  const exp = all.filter((t) => t.type === "expense");
  const inc = sum(all.filter((t) => t.type === "income").map((t) => t.amount));
  const out = sum(exp.map((t) => t.amount));
  const owner = { id, name, categories: c, members: m };
  const group = (k: "category_id" | "family_member_id", l: (id: string | null) => string) =>
    [...new Set(exp.map((t) => t[k]))]
      .map((x) => ({ name: l(x), value: sum(exp.filter((t) => t[k] === x).map((t) => t.amount)) }))
      .sort((x, y) => y.value - x.value);

  return (
    <>
      <Link
        href="/family"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Family
      </Link>
      <PageHead
        title={`${name}'s family records`}
        sub="You can see entries they marked as Family. Their personal finances stay private."
      >
        <Button asChild variant="outline">
          <Link href={`?month=${addMonths(month, -1)}`}>Previous month</Link>
        </Button>
        {month < monthStart(todayIST()) && (
          <Button asChild variant="outline">
            <Link href={`?month=${addMonths(month, 1)}`}>Next month</Link>
          </Button>
        )}
        {a.role === "contributor" && (
          <OpenButton req={{ kind: "txn", owner }}>Add entry</OpenButton>
        )}
      </PageHead>
      <Stats className="sm:grid-cols-3">
        <Stat label="Family income" tone="credit" value={inr(inc)} note={formatMonth(month)} />
        <Stat label="Family expenses" tone="debit" value={inr(out)} note={formatMonth(month)} />
        <Stat label="Left over" tone={netTone(inc - out)} value={inr(inc - out)} />
      </Stats>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHead title="Transactions" />
          {all.length ? (
            <ul className="divide-y border-t">
              {all.map((t) => (
                <SharedRow
                  key={t.id}
                  t={t}
                  owner={owner}
                  mine={a.role === "contributor" && t.created_by === uid}
                />
              ))}
            </ul>
          ) : (
            <Empty
              title="Nothing this month"
              body="Family entries appear here as they are added."
            />
          )}
        </Card>
        <div className="grid content-start gap-5">
          <Card>
            <CardHead title="By member" />
            <div className="px-5 pb-4">
              <RankBars
                total={out}
                items={group(
                  "family_member_id",
                  (x) => m.find((y) => y.id === x)?.name ?? "Whole family",
                )}
              />
            </div>
          </Card>
          <Card>
            <CardHead title="By category" />
            <div className="px-5 pb-4">
              <RankBars
                total={out}
                items={group(
                  "category_id",
                  (x) => c.find((y) => y.id === x)?.name ?? "No category",
                )}
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}
