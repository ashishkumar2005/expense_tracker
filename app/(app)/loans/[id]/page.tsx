import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ReceiptText } from "lucide-react";
import { ChartCard } from "@/components/charts";
import { OpenButton } from "@/components/forms/host";
import { LoanDocs } from "@/components/loan-docs";
import { RecordMenu } from "@/components/record-menu";
import { Badge, Empty, Flow, Note, PageHead, Progress, Stat, Stats } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { formatDate } from "@/lib/finance/dates";
import { rateUnknown } from "@/lib/finance/loan";
import { inr, pct } from "@/lib/finance/money";
import { withStates } from "@/lib/finance/position";
import { dueBadge, FREQ, rateLabel, ROW_STATUS, STATUS } from "@/lib/labels";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Loan" };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const f = await getFinance();
  const { db, uid } = await requireUser();
  const l = withStates(f).find((x) => x.id === id);
  if (!l) notFound();
  const { data: docs } = await db
    .from("loan_documents")
    .select("id,path,name")
    .eq("loan_id", id)
    .eq("user_id", uid)
    .order("created_at");
  const reps = f.repayments.filter((r) => r.loan_id === id);
  const st = l.st;
  const given = l.direction === "given";
  const member = f.members.find((m) => m.id === l.family_member_id);
  const facts: [string, React.ReactNode][] = [
    [given ? "Given on" : "Started on", formatDate(l.start_date)],
    ["Interest", rateLabel(l)],
    ["Repayment", FREQ[l.repayment_frequency]],
    [
      "Final date",
      st.closesOn ? formatDate(st.closesOn) : l.end_date ? formatDate(l.end_date) : "Not set",
    ],
    ["Payment method", l.payment_method],
    ["Group", l.scope === "family" ? `Family${member ? `, ${member.name}` : ""}` : "Personal"],
    ...(l.prior_principal_paid
      ? [["Repaid before tracking", inr(l.prior_principal_paid)] as [string, string]]
      : []),
    ...(!given
      ? [
          ["Processing fee and charges", inr(l.processing_fee + l.additional_charges)] as [
            string,
            string,
          ],
          [
            "Prepayment charge",
            l.prepayment_charge_pct == null ? "Not recorded" : `${l.prepayment_charge_pct}%`,
          ] as [string, string],
        ]
      : []),
    ...(l.late_fee ? [["Late payment penalty", inr(l.late_fee)] as [string, string]] : []),
    ...(l.purpose ? [["Purpose", l.purpose] as [string, string]] : []),
  ];

  return (
    <>
      <Link
        href="/loans"
        className="mb-3 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" />
        Loans
      </Link>
      <PageHead
        title={l.title}
        sub={
          <>
            <Badge tone={STATUS[st.status][1]} className="mr-2">
              {st.overdueCount
                ? dueBadge(st.oldestOverdue!, f.today)[0]
                : st.outstanding
                  ? STATUS[st.status][0]
                  : "Settled / All clear"}
            </Badge>
            {given ? "Lent to" : "Borrowed from"} {l.counterparty}
          </>
        }
      >
        {st.outstanding > 0 && (
          <>
            <OpenButton variant="outline" req={{ kind: "repay", loanId: id, prepay: true }}>
              {given ? "Extra principal" : "Prepay"}
            </OpenButton>
            <OpenButton req={{ kind: "repay", loanId: id }}>Record repayment</OpenButton>
          </>
        )}
        {!given && st.outstanding > 0 && (
          <Button asChild variant="outline">
            <Link href={`/calculator?loan=${id}`}>What if I pay more?</Link>
          </Button>
        )}
        <RecordMenu
          name={l.title}
          edit={{ kind: "loan", edit: l }}
          del={{ t: "loan", id }}
          body={`This deletes the loan, its ${reps.length} ${reps.length === 1 ? "repayment" : "repayments"}, documents and cash entries. Your balances will change.`}
        />
      </PageHead>
      {st.overdueCount > 0 && (
        <Note tone="bad" className="mb-5">
          {inr(st.overdueAmount)} {given ? "has not been returned" : "is overdue"} since{" "}
          {formatDate(st.oldestOverdue!)}
          {st.overdueCount > 1 ? ` (${st.overdueCount} instalments)` : ""}.
          {l.late_fee && !given ? ` A late penalty of ${inr(l.late_fee)} may apply.` : ""}
        </Note>
      )}
      {rateUnknown(l) && (
        <Note tone="warn" className="mb-5">
          The interest rate is not recorded, so interest is not included in any figure here. Edit
          the loan to add it.
        </Note>
      )}
      <Stats className="sm:grid-cols-3 lg:grid-cols-6">
        <Stat label={given ? "Amount given" : "Amount borrowed"} value={inr(l.principal)} />
        <Stat
          label="Principal outstanding"
          value={<span data-testid="outstanding">{inr(st.outstanding)}</span>}
          tone={!st.outstanding ? "settled" : given ? "credit" : "debit"}
        />
        <Stat label={given ? "Total received" : "Total paid"} value={inr(st.totalPaid)} />
        <Stat label={given ? "Interest earned" : "Interest paid"} value={inr(st.interestPaid)} />
        <Stat
          label="Interest due now"
          value={inr(st.interestDue)}
          tone={st.interestDue ? "warn" : undefined}
        />
        {st.emi ? (
          <Stat label="Instalment" value={inr(st.emi)} note={FREQ[l.repayment_frequency]} />
        ) : (
          <Stat label="Interest still to come" value={inr(st.remainingInterest)} />
        )}
      </Stats>
      <div className="mt-5">
        <div className="mb-1.5 flex justify-between text-[13px] text-muted-foreground">
          <span>Principal repaid</span>
          <span className="num">{pct(st.progress)}</span>
        </div>
        <Progress
          value={st.progress}
          label="Principal repaid"
          tone={st.outstanding ? "info" : "good"}
        />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="grid content-start gap-5">
          <Card>
            <CardHead title="Repayment history" />
            {reps.length ? (
              <ul className="divide-y border-t">
                {reps.map((r) => (
                  <li key={r.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {formatDate(r.paid_on)}
                        {r.kind === "prepayment" && (
                          <Badge tone="violet" className="ml-2">
                            Extra principal
                          </Badge>
                        )}
                      </p>
                      <p className="num text-xs text-muted-foreground">
                        Principal {inr(r.principal_component)} · Interest{" "}
                        {inr(r.interest_component)}
                        {r.charges_component ? ` · Charges ${inr(r.charges_component)}` : ""} ·{" "}
                        {r.payment_method}
                      </p>
                      {r.notes && <p className="text-xs text-muted-foreground">{r.notes}</p>}
                    </div>
                    <Flow v={given ? r.amount : -r.amount} className="text-sm" />
                    <Button asChild variant="ghost" size="icon" className="-mx-2">
                      <a
                        href={`/api/receipt?id=${r.id}`}
                        title="Download receipt"
                        aria-label={`Download receipt for ${formatDate(r.paid_on)}`}
                      >
                        <ReceiptText />
                      </a>
                    </Button>
                    <RecordMenu
                      name={`repayment on ${formatDate(r.paid_on)}`}
                      edit={{ kind: "repay", edit: r }}
                      del={{ t: "repayment", loan: id, id: r.id }}
                      body="The loan balance, status and your cash will be recalculated."
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <Empty
                title="No repayments yet"
                body="Record a full or part payment and the balance updates right away."
              />
            )}
          </Card>
          {st.rows.length > 0 && (
            <Card>
              <CardHead
                title="Schedule"
                hint={`${st.rows.filter((r) => r.status === "paid").length} of ${st.rows.length} settled`}
              />
              <div className="max-h-[420px] overflow-auto border-t">
                <table className="num w-full text-sm">
                  <thead className="sticky top-0 bg-card">
                    <tr className="text-right text-xs text-muted-foreground">
                      <th className="px-5 py-2 text-left font-medium">Due</th>
                      <th className="px-2 font-medium">Amount</th>
                      <th className="hidden px-2 font-medium sm:table-cell">Principal</th>
                      <th className="hidden px-2 font-medium sm:table-cell">Interest</th>
                      <th className="px-2 font-medium">Balance</th>
                      <th className="px-5 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {st.rows.map((r) => (
                      <tr key={r.no} className="border-t text-right">
                        <td className="whitespace-nowrap px-5 py-2 text-left">
                          {formatDate(r.date)}
                        </td>
                        <td className="px-2">{inr(r.amount)}</td>
                        <td className="hidden px-2 sm:table-cell">{inr(r.principal)}</td>
                        <td className="hidden px-2 sm:table-cell">{inr(r.interest)}</td>
                        <td className="px-2">{inr(r.balance)}</td>
                        <td className="px-5">
                          {(() => {
                            const d = r.status === "paid" ? null : dueBadge(r.date, f.today);

                            return d && d[1] !== "neutral" ? (
                              <Badge tone={d[1]}>{d[0]}</Badge>
                            ) : (
                              <Badge tone={ROW_STATUS[r.status][1]}>
                                {ROW_STATUS[r.status][0]}
                              </Badge>
                            );
                          })()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          )}
        </div>
        <div className="grid content-start gap-5">
          <Card>
            <CardHead title="Details" />
            <dl className="divide-y border-t text-sm">
              {facts.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-5 py-2.5">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="num text-right font-medium">{v}</dd>
                </div>
              ))}
            </dl>
            {l.notes && (
              <p className="whitespace-pre-wrap border-t px-5 py-3 text-sm text-muted-foreground">
                {l.notes}
              </p>
            )}
          </Card>
          <Card>
            <CardHead title="Documents" />
            <LoanDocs loanId={id} docs={docs ?? []} />
          </Card>
          {st.rows.length > 2 && (
            <ChartCard
              title="Planned balance"
              type="line"
              height={200}
              data={st.rows.map((r) => ({ label: formatDate(r.date), balance: r.balance }))}
              series={[{ key: "balance", name: "Balance", color: "c1" }]}
            />
          )}
        </div>
      </div>
    </>
  );
}
