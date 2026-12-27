import { cleanFilter, searchTransactions } from "@/lib/data";
import { todayIST } from "@/lib/finance/dates";
import { csv, download } from "@/lib/http";
import { txnRows } from "@/lib/report";

export async function GET(request: Request) {
  const { rows } = await searchTransactions(
    cleanFilter(Object.fromEntries(new URL(request.url).searchParams)),
    200000,
  );
  return download(csv(txnRows(rows)), "text/csv; charset=utf-8", `transactions-${todayIST()}.csv`);
}
