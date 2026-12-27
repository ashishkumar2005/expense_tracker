"use client";

import { useMemo, useState } from "react";
import { Field, Input, MoneyInput, Segmented, Select } from "@/components/ui/fields";
import { saveRepayment } from "@/lib/actions/money";
import { isDate } from "@/lib/finance/dates";
import { loanState, splitRepayment } from "@/lib/finance/loan";
import { inr, round2 } from "@/lib/finance/money";
import { PAYMENT_METHODS } from "@/lib/finance/types";
import { FormFoot, useApp, useForm, useSave, type DialogReq } from "./kit";

export function RepayForm({
  req,
  close,
}: {
  req: Extract<DialogReq, { kind: "repay" }>;
  close: () => void;
}) {
  const { shared } = useApp();
  const save = useSave(close);
  const e = req.edit;
  const open = shared.loans.filter(
    (l) => l.status !== "fully_repaid" || l.id === (e?.loan_id ?? req.loanId),
  );
  const [loanId, setLoan] = useState(e?.loan_id ?? req.loanId ?? open[0]?.id ?? "");
  const loan = shared.loans.find((l) => l.id === loanId);
  const reps = useMemo(
    () => shared.repayments.filter((r) => r.loan_id === loanId && r.id !== e?.id),
    [shared.repayments, loanId, e?.id],
  );
  const st = useMemo(
    () => (loan ? loanState(loan, reps, shared.today) : null),
    [loan, reps, shared.today],
  );
  const suggested = st
    ? st.overdueAmount ||
      (st.next ? round2(st.next.amount - st.next.paid) : round2(st.outstanding + st.interestDue))
    : 0;
  const { v, set, bind } = useForm({
    kind: (e?.kind ?? (req.prepay ? "prepayment" : "regular")) as "regular" | "prepayment",
    amount: e
      ? String(e.amount)
      : req.amount
        ? String(req.amount)
        : req.prepay
          ? ""
          : suggested
            ? String(suggested)
            : "",
    paid_on: e?.paid_on ?? shared.today,
    payment_method: e?.payment_method ?? shared.settings.default_payment_method,
    notes: e?.notes ?? "",
  });
  const [manual, setManual] = useState<{ interest: string; charges: string } | null>(
    e ? { interest: String(e.interest_component), charges: String(e.charges_component) } : null,
  );
  if (!loan || !st)
    return (
      <p className="text-sm text-muted-foreground">
        You have no open loans. Add a loan first, then record repayments here.
      </p>
    );

  const amount = Number(v.amount) || 0;
  const auto =
    amount > 0 && isDate(v.paid_on) ? splitRepayment(loan, reps, amount, v.paid_on, v.kind) : null;
  const interest = manual ? Number(manual.interest) || 0 : (auto?.interest ?? 0);
  const charges = manual ? Number(manual.charges) || 0 : (auto?.charges ?? 0);
  const principal = round2(amount - interest - charges);
  const over = round2(principal - st.outstanding);
  const given = loan.direction === "given";

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run((o) =>
          saveRepayment(
            loanId,
            e?.id ?? null,
            {
              kind: v.kind,
              principal_component: principal,
              interest_component: interest,
              charges_component: charges,
              paid_on: v.paid_on,
              payment_method: v.payment_method,
              notes: v.notes,
            },
            o,
          ),
        );
      }}
    >
      {!e && !req.loanId && (
        <Field label="Loan">
          {(p) => (
            <Select
              {...p}
              value={loanId}
              onChange={(x) => {
                setLoan(x.target.value);
                set({ amount: "" });
                setManual(null);
              }}
            >
              {open.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.title} ({l.direction === "given" ? "they owe you" : "you owe"})
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <p className="num text-sm text-muted-foreground">
        {loan.title}: {inr(st.outstanding)} principal outstanding
        {st.interestDue ? `, ${inr(st.interestDue)} interest due` : ""}
      </p>
      <Segmented
        label="Kind"
        value={v.kind}
        onChange={(kind) => {
          set({ kind });
          setManual(null);
        }}
        options={[
          ["regular", "Regular repayment"],
          ["prepayment", "Extra principal"],
        ]}
      />
      <Field label={given ? "Amount received" : "Amount paid"} error={save.err("amount")}>
        {(p) => <MoneyInput big {...p} {...bind("amount")} />}
      </Field>
      {amount > 0 && (
        <div className="rounded-lg border">
          <dl className="num grid grid-cols-3 divide-x text-center text-sm">
            <div className="p-2.5">
              <dt className="text-xs text-muted-foreground">Principal</dt>
              <dd className="font-semibold">{inr(Math.max(0, principal))}</dd>
            </div>
            <div className="p-2.5">
              <dt className="text-xs text-muted-foreground">Interest</dt>
              <dd className="font-semibold">{inr(interest)}</dd>
            </div>
            <div className="p-2.5">
              <dt className="text-xs text-muted-foreground">Charges</dt>
              <dd className="font-semibold">{inr(charges)}</dd>
            </div>
          </dl>
          {manual ? (
            <div className="grid grid-cols-2 gap-3 border-t p-3">
              <Field label="Interest part">
                {(p) => (
                  <MoneyInput
                    {...p}
                    value={manual.interest}
                    onChange={(x) => setManual({ ...manual, interest: x.target.value })}
                  />
                )}
              </Field>
              <Field label="Late fees or charges">
                {(p) => (
                  <MoneyInput
                    {...p}
                    value={manual.charges}
                    onChange={(x) => setManual({ ...manual, charges: x.target.value })}
                  />
                )}
              </Field>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setManual({ interest: String(interest), charges: String(charges) })}
              className="w-full border-t px-3 py-2 text-[13px] font-medium text-primary hover:bg-muted"
            >
              Change the split to match a statement
            </button>
          )}
        </div>
      )}
      {amount > 0 && over > 0 && (
        <p className="text-sm text-negative">
          This is {inr(over)} more than is owed. Reduce the amount, or move the difference to
          interest or charges.
        </p>
      )}
      {principal < 0 && (
        <p className="text-sm text-negative">Interest and charges are more than the amount.</p>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={save.err("paid_on")}>
          {(p) => (
            <Input
              type="date"
              min={loan.start_date}
              max={shared.today}
              {...p}
              {...bind("paid_on")}
            />
          )}
        </Field>
        <Field label="Payment method">
          {(p) => (
            <Select {...p} {...bind("payment_method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label="Notes">
        {(p) => (
          <Input
            maxLength={500}
            placeholder="Reference number, optional"
            {...p}
            {...bind("notes")}
          />
        )}
      </Field>
      <FormFoot save={save} label={e ? "Save changes" : "Record repayment"} onCancel={close} />
    </form>
  );
}
