import { getFinance } from "@/lib/data";
import { round2, sum } from "@/lib/finance/money";
import { bad, download } from "@/lib/http";
import { receiptPdf } from "@/lib/pdf";
import { requireUser } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { db, uid, username } = await requireUser();
  const f = await getFinance();
  const r = f.repayments.find((x) => x.id === new URL(request.url).searchParams.get("id"));
  const l = f.loans.find((x) => x.id === r?.loan_id);
  if (!r || !l) return bad("Receipt not found.", 404);
  const { data } = await db.from("profiles").select("display_name").eq("id", uid).single();
  const paid = sum(
    f.repayments
      .filter(
        (x) =>
          x.loan_id === l.id &&
          (x.paid_on < r.paid_on || (x.paid_on === r.paid_on && x.receipt_no <= r.receipt_no)),
      )
      .map((x) => x.principal_component),
  );

  return download(
    new Uint8Array(
      await receiptPdf(
        r,
        l,
        round2(l.principal - l.prior_principal_paid - paid),
        data?.display_name || username,
      ),
    ),
    "application/pdf",
    `receipt-${String(r.receipt_no).padStart(6, "0")}.pdf`,
  );
}
