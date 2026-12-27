import { LoanCalculator } from "@/components/calculator";
import { PageHead } from "@/components/ui/bits";
import { getFinance } from "@/lib/data";
import { monthlyPlan } from "@/lib/finance/advisor";
import { annualRate, isPeriodic, rateUnknown } from "@/lib/finance/loan";
import { withStates } from "@/lib/finance/position";

export const metadata = { title: "Loan Calculator" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const f = await getFinance();
  const sp = await searchParams;
  const plan = monthlyPlan(f);
  const loans = withStates(f)
    .filter((l) => l.direction === "taken" && l.st.outstanding > 0)
    .map((l) => ({
      id: l.id,
      title: l.title,
      original: l.principal,
      balance: l.st.outstanding,
      rate: rateUnknown(l) ? null : +(annualRate(l) * 100).toFixed(4),
      flat: l.interest_method === "flat" && l.interest_type !== "none",
      compound: l.interest_type === "compound",
      emi: l.st.emi,
      frequency: isPeriodic(l.repayment_frequency) ? l.repayment_frequency : ("monthly" as const),
      left: l.st.rows.filter((r) => r.status !== "paid").length || 12,
      prepay: l.prepayment_charge_pct,
      next: l.st.next?.date ?? null,
    }));

  return (
    <>
      <PageHead
        title="Loan Calculator"
        sub="See what paying extra would change before you do it. Your loan records stay as they are."
      />
      <LoanCalculator
        loans={loans}
        initial={loans.some((l) => l.id === sp.loan) ? sp.loan : (loans[0]?.id ?? "")}
        surplus={plan.income ? plan.surplus : null}
      />
    </>
  );
}
