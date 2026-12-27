import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { Bubble, LedgerBar, PartyMenu, RemindButtons, ScrollEnd } from "@/components/khata";
import { Badge, Empty, netTone, PageHead, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { formatDate } from "@/lib/finance/dates";
import { accountOf } from "@/lib/finance/khata";
import { inr, sum } from "@/lib/finance/money";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Khata" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await getFinance();
  const { db, uid } = await requireUser();
  const party = f.parties.find((p) => p.id === id);
  if (!party) notFound();
  const a = accountOf(f, party);
  const { data: me } = await db.from("profiles").select("display_name").eq("id", uid).single();
  const days = [...new Set(a.lines.map((l) => l.date))];
  const cat = (c: string | null) => f.categories.find((x) => x.id === c)?.name ?? null;
  const left = (ref: string) => sum(a.pieces.filter((p) => p.ref === ref).map((p) => p.left));
  const late = a.pieces.some((p) => p.side === "get" && p.due && p.due < f.today);
  const due =
    a.pieces
      .filter((p) => p.side === "get" && p.due)
      .map((p) => p.due!)
      .sort()[0] ?? null;

  return (
    <>
      <Link
        href="/khata"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Khata Book
      </Link>
      <PageHead
        title={party.name}
        sub={
          <>
            {a.settled ? (
              <Badge tone="settled" className="mr-2">
                Settled / All clear
              </Badge>
            ) : a.overdue ? (
              <Badge tone="overdue" className="mr-2">
                {inr(a.overdue)} overdue
              </Badge>
            ) : null}
            {party.phone || "No mobile number saved"}
            {party.notes ? ` · ${party.notes}` : ""}
          </>
        }
      >
        {a.balance > 0 && (
          <RemindButtons
            name={party.name}
            phone={party.phone}
            amount={a.balance}
            due={due}
            late={late}
            from={me?.display_name ?? ""}
          />
        )}
        {a.lines.length > 0 && (
          <Button asChild variant="outline">
            <a href={`/api/khata?id=${id}`}>
              <Download />
              PDF statement
            </a>
          </Button>
        )}
        <PartyMenu party={party} removable={!a.lines.length} />
      </PageHead>
      <Stats className="sm:grid-cols-4">
        <Stat
          label={a.balance > 0 ? "You will get" : a.balance < 0 ? "You will give" : "Balance"}
          value={<span data-testid="balance">{inr(Math.abs(a.balance))}</span>}
          note={a.balance ? undefined : "Settled"}
          tone={a.balance > 0 ? "credit" : a.balance < 0 ? "debit" : "settled"}
        />
        <Stat label="Total you gave" value={inr(a.gave)} />
        <Stat label="Total you got" value={inr(a.got)} />
        <Stat label="Net" value={inr(a.balance, { sign: true })} tone={netTone(a.balance)} />
      </Stats>
      <Card className="mt-5 overflow-hidden">
        {a.lines.length ? (
          <div className="max-h-[62dvh] min-h-64 space-y-4 overflow-y-auto bg-muted/40 p-4">
            {days.map((d) => (
              <section key={d}>
                <h2 className="mx-auto mb-3 w-fit rounded-full bg-card px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
                  {formatDate(d)}
                </h2>
                <ul className="space-y-2.5">
                  {a.lines
                    .filter((l) => l.date === d)
                    .map((l) => (
                      <Bubble
                        key={l.id}
                        l={l}
                        person={party.name}
                        category={cat(l.category_id)}
                        open={left(l.id)}
                      />
                    ))}
                </ul>
              </section>
            ))}
            <ScrollEnd key={a.lines.length} />
          </div>
        ) : (
          <Empty
            title="No entries yet"
            body={`Use the buttons below to record what you gave to or got from ${party.name}.`}
          />
        )}
      </Card>
      <LedgerBar person={party.name} balance={a.balance} />
    </>
  );
}
