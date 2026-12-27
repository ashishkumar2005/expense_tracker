import Link from "next/link";
import { Download } from "lucide-react";
import { TxnFilters } from "@/components/txn-filters";
import { TxnItem } from "@/components/txn-row";
import { OpenButton } from "@/components/forms/host";
import { Empty, Flow } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cleanFilter, getFinance, searchTransactions } from "@/lib/data";
import { peopleOf } from "@/lib/people";

export const metadata = { title: "Transactions" };
const SIZE = 25;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const sp = await searchParams;
  const filter = cleanFilter(sp);
  const page = Math.min(100000, Math.max(1, Math.floor(Number(sp.page)) || 1));
  const [f, res] = await Promise.all([
    getFinance(),
    searchTransactions(filter, SIZE, (page - 1) * SIZE),
  ]);
  const pages = Math.max(1, Math.ceil(res.count / SIZE));
  const q = new URLSearchParams(filter as Record<string, string>);
  const link = (p: number) => {
    const x = new URLSearchParams(q);
    x.set("page", String(p));
    return `/transactions?${x}`;
  };
  const filtered = Object.keys(filter).length > 0;

  return (
    <Card>
      <TxnFilters
        key={q.toString()}
        initial={filter as Record<string, string>}
        categories={f.categories}
        members={f.members}
        people={peopleOf(f)}
        funds={f.funds}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-y bg-muted/40 px-5 py-2.5 text-[13px] text-muted-foreground">
        <span className="num">
          {res.count.toLocaleString("en-IN")} {res.count === 1 ? "entry" : "entries"}
        </span>
        <span className="flex items-center gap-1.5">
          Income <Flow v={res.income} />
        </span>
        <span className="flex items-center gap-1.5">
          Expenses <Flow v={-res.expense} />
        </span>
        {res.count > 0 && (
          <span className="ml-auto flex items-center gap-1 pr-1">
            Export
            <Button asChild variant="outline" size="sm">
              <a href={`/api/transactions.csv?${q}`}>
                <Download />
                CSV
              </a>
            </Button>
            <Button asChild variant="outline" size="sm">
              <a href={`/api/transactions.pdf?${q}`}>
                <Download />
                PDF
              </a>
            </Button>
          </span>
        )}
      </div>
      {res.rows.length ? (
        <ul className="divide-y">
          {res.rows.map((t) => (
            <TxnItem key={t.id} t={t} />
          ))}
        </ul>
      ) : filtered ? (
        <Empty title="No matching transactions" body="Try a wider date range or fewer filters.">
          <Button asChild variant="outline">
            <Link href="/transactions">Clear filters</Link>
          </Button>
        </Empty>
      ) : (
        <Empty
          title="No transactions yet"
          body="Add your first income or expense. It takes a few seconds."
        >
          <OpenButton req={{ kind: "txn" }}>Add expense</OpenButton>
        </Empty>
      )}
      {pages > 1 && (
        <nav
          aria-label="Pages"
          className="flex items-center justify-between border-t px-5 py-3 text-sm"
        >
          {page > 1 ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link(page - 1)}>Previous</Link>
            </Button>
          ) : (
            <span />
          )}
          <span className="num text-muted-foreground">
            Page {page} of {pages}
          </span>
          {page < pages ? (
            <Button asChild variant="outline" size="sm">
              <Link href={link(page + 1)}>Next</Link>
            </Button>
          ) : (
            <span />
          )}
        </nav>
      )}
    </Card>
  );
}
