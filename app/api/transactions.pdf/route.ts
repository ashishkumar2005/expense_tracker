import { cleanFilter, getFinance, searchTransactions } from "@/lib/data";
import { formatDate, todayIST } from "@/lib/finance/dates";
import { download } from "@/lib/http";
import { transactionsPdf } from "@/lib/pdf";

export const maxDuration = 60;

export async function GET(request: Request) {
  const q = cleanFilter(Object.fromEntries(new URL(request.url).searchParams));
  const [f, r] = await Promise.all([getFinance(), searchTransactions(q, 5000)]);
  const fund = f.funds.find((x) => x.id === q.fund);
  const labels = [
    q.from || q.to
      ? `${q.from ? formatDate(q.from) : "Start"} to ${formatDate(q.to ?? todayIST())}`
      : "All dates",
    q.person,
    fund && `Fund: ${fund.name}`,
    f.categories.find((c) => c.id === q.category)?.name,
    q.method,
    q.scope && (q.scope === "family" ? "Family" : "Personal"),
    f.members.find((m) => m.id === q.member)?.name,
    q.type &&
      { income: "Income only", expense: "Expenses only", transfer: "Loans, khata and transfers" }[
        q.type
      ],
    q.q && `Search: ${q.q}`,
  ].filter((x): x is string => !!x);

  return download(
    new Uint8Array(
      await transactionsPdf(
        r,
        labels,
        fund ? `Fund statement: ${fund.name}` : "Transactions",
        fund,
      ),
    ),
    "application/pdf",
    `${fund ? "fund" : "transactions"}-${todayIST()}.pdf`,
  );
}
