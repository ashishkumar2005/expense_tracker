import Link from "next/link";
import { MarkAll, NoteRow } from "@/components/notifications";
import { Empty, PageHead } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { formatDate, todayIST } from "@/lib/finance/dates";
import { requireUser } from "@/lib/supabase/server";
export const metadata = { title: "Notifications" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const { db, uid } = await requireUser(), page = Math.min(1000, Math.max(1, Math.floor(Number((await searchParams).page)) || 1)), { data, count } = await db.from("notifications").select("*", { count: "exact" }).eq("user_id", uid).order("is_read").order("created_at", { ascending: false }).range((page - 1) * 30, page * 30 - 1), more = (count ?? 0) > page * 30;
  return <><PageHead title="Notifications" sub="EMI dates, overdue loans, budgets, goals and score changes."><Button asChild variant="ghost"><Link href="/settings#notifications">Reminder settings</Link></Button>{data?.some((n) => !n.is_read) && <MarkAll />}</PageHead>
    <Card>{data?.length ? <ul className="divide-y">{data.map((n) => <NoteRow key={n.id} n={{ ...n, when: formatDate(todayIST(new Date(n.created_at))) } as never} />)}</ul> : <Empty title="You are all caught up" body="Reminders appear here when a payment is close, a budget is nearly used or a goal is reached." />}{(page > 1 || more) && <div className="flex justify-between border-t px-5 py-3">{page > 1 ? <Button asChild size="sm" variant="outline"><Link href={`?page=${page - 1}`}>Newer</Link></Button> : <span />}{more && <Button asChild size="sm" variant="outline"><Link href={`?page=${page + 1}`}>Older</Link></Button>}</div>}</Card></>;
}
