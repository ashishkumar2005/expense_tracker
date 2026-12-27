import { searchTransactions } from "@/lib/data";
import { APP_NAME } from "@/lib/config";
import { todayIST } from "@/lib/finance/dates";
import { download } from "@/lib/http";
import { requireUser } from "@/lib/supabase/server";

export async function GET() {
  const { db, uid, username } = await requireUser();
  const [{ data, error }, tx, docs, access] = await Promise.all([
    db.rpc("finance_bundle"),
    searchTransactions({}, 500000),
    db.from("loan_documents").select("*").eq("user_id", uid),
    db.from("family_access").select("role,status,created_at").eq("owner_id", uid),
  ]);
  if (error)
    return Response.json({ error: "The backup could not be created. Try again." }, { status: 500 });

  const { rollup: _r, ...rest } = data as Record<string, unknown>;

  return download(
    JSON.stringify(
      {
        app: APP_NAME,
        version: 1,
        exportedAt: new Date().toISOString(),
        username,
        ...rest,
        transactions: tx.rows,
        loanDocuments: docs.data,
        familyAccess: access.data,
      },
      null,
      2,
    ),
    "application/json",
    `finance-backup-${todayIST()}.json`,
  );
}
