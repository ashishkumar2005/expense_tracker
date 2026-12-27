import Link from "next/link";
import { MarkAll, NoteRow } from "@/components/notifications";
import { Empty, PageHead } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { formatDate, todayIST } from "@/lib/finance/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Notifications" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const { db, uid } = await requireUser();
  const sp = await searchParams;
  const page = Math.min(1000, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const tab = sp.tab === "unread" || sp.tab === "overdue" ? sp.tab : "all";
  const base = () => {
    const x = db.from("notifications").select("*", { count: "exact" }).eq("user_id", uid);

    return tab === "unread"
      ? x.eq("is_read", false)
      : tab === "overdue"
        ? x.eq("kind", "overdue")
        : x;
  };
  const link = (n: number) => `?${tab === "all" ? "" : `tab=${tab}&`}page=${n}`;
  const { data, count } = await base()
    .order("is_read")
    .order("created_at", { ascending: false })
    .range((page - 1) * 30, page * 30 - 1);
  const more = (count ?? 0) > page * 30;

  return (
    <>
      <PageHead
        title="Notifications"
        sub="EMI dates, overdue loans, budgets, goals and score changes."
      >
        <Button asChild variant="outline">
          <Link href="/settings#notifications">Reminder settings</Link>
        </Button>
        {data?.some((n) => !n.is_read) && <MarkAll />}
      </PageHead>
      <nav aria-label="Filter" className="mb-4 flex flex-wrap gap-2">
        {(
          [
            ["all", "All"],
            ["unread", "Unread"],
            ["overdue", "Overdue"],
          ] as const
        ).map(([k, l]) => (
          <Link
            key={k}
            href={k === "all" ? "/notifications" : `/notifications?tab=${k}`}
            aria-current={tab === k ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium text-muted-foreground hover:bg-muted",
              tab === k && "border-primary bg-soft text-soft-foreground hover:bg-soft",
            )}
          >
            {l}
          </Link>
        ))}
      </nav>
      <Card>
        {data?.length ? (
          <ul className="divide-y">
            {data.map((n) => (
              <NoteRow
                key={n.id}
                n={{ ...n, when: formatDate(todayIST(new Date(n.created_at))) } as never}
              />
            ))}
          </ul>
        ) : (
          <Empty
            title={tab === "overdue" ? "Nothing is overdue" : "You are all caught up"}
            body={
              tab === "all"
                ? "Reminders appear here when a payment is close, a budget is nearly used or a goal is reached."
                : "Choose All to see every notification."
            }
          />
        )}
        {(page > 1 || more) && (
          <div className="flex justify-between border-t px-5 py-3">
            {page > 1 ? (
              <Button asChild size="sm" variant="outline">
                <Link href={link(page - 1)}>Newer</Link>
              </Button>
            ) : (
              <span />
            )}
            {more && (
              <Button asChild size="sm" variant="outline">
                <Link href={link(page + 1)}>Older</Link>
              </Button>
            )}
          </div>
        )}
      </Card>
    </>
  );
}
