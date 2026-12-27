import { OpenButton } from "@/components/forms/host";
import { CatIcon } from "@/components/icon";
import { PayScheduled, RecordMenu } from "@/components/record-menu";
import { Badge, Empty, Flow } from "@/components/ui/bits";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { dueBadge } from "@/lib/labels";
import { formatDate } from "@/lib/finance/dates";

export const metadata = { title: "Scheduled payments" };

const F: Record<string, string> = {
  once: "Once",
  weekly: "Weekly",
  monthly: "Monthly",
  quarterly: "Quarterly",
  yearly: "Yearly",
};

export default async function Page() {
  const f = await getFinance();
  const list = f.scheduled.filter((s) => s.is_active);

  return (
    <Card>
      <CardHead
        title="Rent, bills, subscriptions and salary"
        hint="You get a reminder three days before. Nothing is recorded until you confirm it."
      >
        <OpenButton size="sm" req={{ kind: "scheduled" }}>
          Schedule a payment
        </OpenButton>
      </CardHead>
      {list.length ? (
        <ul className="divide-y border-t">
          {list.map((s) => {
            const c = f.categories.find((x) => x.id === s.category_id);

            return (
              <li key={s.id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <CatIcon name={c?.icon} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-2 text-sm font-medium">
                    <span className="truncate">{s.title}</span>
                    {dueBadge(s.next_date, f.today)[1] !== "neutral" && (
                      <Badge tone={dueBadge(s.next_date, f.today)[1]}>
                        {dueBadge(s.next_date, f.today)[0]}
                      </Badge>
                    )}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {formatDate(s.next_date)} · {F[s.frequency]}
                    {c ? ` · ${c.name}` : ""}
                  </p>
                </div>
                <Flow v={s.type === "income" ? s.amount : -s.amount} className="text-sm" />
                <PayScheduled key={s.next_date} s={s} />
                <RecordMenu
                  name={s.title}
                  edit={{ kind: "scheduled", edit: s }}
                  del={{ t: "record", table: "scheduled_transactions", id: s.id }}
                  body="Past transactions stay as they are."
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <Empty
          title="Nothing scheduled"
          body="Add regular bills and income so they show up in your calendar and reminders."
        />
      )}
    </Card>
  );
}
