"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  Input,
  MoneyInput,
  Segmented,
  Select,
  Textarea,
  Toggle,
} from "@/components/ui/fields";
import { saveLoan } from "@/lib/actions/money";
import { formatDate } from "@/lib/finance/dates";
import { buildSchedule } from "@/lib/finance/loan";
import { inr, sum } from "@/lib/finance/money";
import { PAYMENT_METHODS, type Loan } from "@/lib/finance/types";
import { loanSchema } from "@/lib/schemas";
import { PartyPicker } from "./party";
import { FormFoot, useApp, useForm, useSave, type DialogReq } from "./kit";

const str = (n: number | null | undefined) => (n == null || n === 0 ? "" : String(n));

export function LoanForm({
  req,
  close,
}: {
  req: Extract<DialogReq, { kind: "loan" }>;
  close: () => void;
}) {
  const { shared } = useApp();
  const router = useRouter();
  const save = useSave(close);
  const e = req.edit;
  const dir = e?.direction ?? req.direction ?? "taken";
  const { v, set, bind } = useForm({
    direction: dir as Loan["direction"],
    title: e?.title ?? "",
    counterparty: e?.counterparty ?? "",
    party_type: (e?.party_type ?? (dir === "given" ? "person" : "bank")) as Loan["party_type"],
    principal: str(e?.principal),
    prior_principal_paid: str(e?.prior_principal_paid),
    affects_cash: e?.affects_cash ?? true,
    interest_rate: e?.interest_rate == null ? "" : String(e.interest_rate),
    rate_period: e?.rate_period ?? "yearly",
    interest_type: e?.interest_type ?? (dir === "given" ? "none" : "simple"),
    interest_method: e?.interest_method ?? "reducing",
    interest_frequency: e?.interest_frequency ?? "monthly",
    interest_custom_days: str(e?.interest_custom_days),
    repayment_frequency: e?.repayment_frequency ?? (dir === "given" ? "flexible" : "monthly"),
    emi_amount: str(e?.emi_amount),
    start_date: e?.start_date ?? shared.today,
    first_due_date: e?.first_due_date ?? "",
    end_date: e?.end_date ?? "",
    custom_schedule: (e?.custom_schedule ?? []).map((x) => ({
      date: x.date,
      amount: String(x.amount),
    })),
    processing_fee: str(e?.processing_fee),
    additional_charges: str(e?.additional_charges),
    prepayment_charge_pct: e?.prepayment_charge_pct == null ? "" : String(e.prepayment_charge_pct),
    late_fee: str(e?.late_fee),
    purpose: e?.purpose ?? "",
    payment_method: e?.payment_method ?? "Bank Transfer",
    scope: e?.scope ?? "personal",
    family_member_id: e?.family_member_id ?? "",
    notes: e?.notes ?? "",
  });
  const given = v.direction === "given";
  const periodic = !["flexible", "one_time", "custom"].includes(v.repayment_frequency);
  const preview = useMemo(() => {
    const r = loanSchema.safeParse({
      ...v,
      title: v.title || "x",
      counterparty: v.counterparty || "x",
    });
    if (!r.success || v.repayment_frequency === "flexible") return null;
    const reps = e ? shared.repayments.filter((x) => x.loan_id === e.id) : [];

    return buildSchedule(
      { ...r.data, created_at: e?.created_at ?? new Date().toISOString() },
      reps,
    );
  }, [v, e, shared.repayments]);

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(
          (o) => saveLoan(e?.id ?? null, v, o.requestId),
          (d) => {
            if (!e) router.push(`/loans/${d.id}`);
          },
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Segmented
          className="sm:col-span-2"
          label="Direction"
          value={v.direction}
          onChange={(direction) =>
            set({ direction, party_type: direction === "given" ? "person" : v.party_type })
          }
          options={[
            ["given", "I am lending"],
            ["taken", "I am borrowing"],
          ]}
        />
        <Field
          label={given ? "Borrower's name" : "Lender or bank"}
          error={save.err("counterparty")}
        >
          {(p) => (
            <PartyPicker
              {...p}
              value={v.counterparty}
              onChange={(counterparty) => set({ counterparty })}
            />
          )}
        </Field>
        <Field label="Loan name" error={save.err("title")}>
          {(p) => (
            <Input
              maxLength={80}
              placeholder={given ? "Loan to Amit" : "Home loan"}
              {...p}
              {...bind("title")}
            />
          )}
        </Field>
        <Field
          label={given ? "Amount given" : "Original loan amount"}
          error={save.err("principal")}
        >
          {(p) => <MoneyInput {...p} {...bind("principal")} />}
        </Field>
        <Field label={given ? "Date given" : "Start date"} error={save.err("start_date")}>
          {(p) => <Input type="date" max={shared.today} {...p} {...bind("start_date")} />}
        </Field>
        <Field label="Interest">
          {(p) => (
            <Select {...p} {...bind("interest_type")}>
              <option value="none">No interest</option>
              <option value="simple">Simple interest or standard EMI</option>
              <option value="compound">Compound interest</option>
            </Select>
          )}
        </Field>
        {v.interest_type !== "none" ? (
          <Field
            label="Interest rate"
            hint="Leave empty if you do not know it yet."
            error={save.err("interest_rate")}
          >
            {(p) => (
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    inputMode="decimal"
                    className="num pr-7"
                    {...p}
                    {...bind("interest_rate")}
                  />
                  <span className="absolute right-3 top-2.5 text-sm text-muted-foreground">%</span>
                </div>
                <Select aria-label="Rate period" className="w-32" {...bind("rate_period")}>
                  <option value="yearly">a year</option>
                  <option value="monthly">a month</option>
                </Select>
              </div>
            )}
          </Field>
        ) : (
          <div className="hidden sm:block" />
        )}
        {v.interest_type === "simple" && (
          <Field
            label="Interest is charged on"
            hint={
              v.interest_method === "flat"
                ? "Flat rates cost much more than they look."
                : "Most bank loans work this way."
            }
          >
            {(p) => (
              <Select {...p} {...bind("interest_method")}>
                <option value="reducing">The balance left (reducing)</option>
                <option value="flat">The full original amount (flat)</option>
              </Select>
            )}
          </Field>
        )}
        {v.interest_type === "compound" && (
          <Field label="Interest compounds">
            {(p) => (
              <Select {...p} {...bind("interest_frequency")}>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="yearly">Yearly</option>
                <option value="custom">Every few days</option>
              </Select>
            )}
          </Field>
        )}
        {v.interest_type === "compound" && v.interest_frequency === "custom" && (
          <Field label="Days between compounding" error={save.err("interest_custom_days")}>
            {(p) => <Input inputMode="numeric" {...p} {...bind("interest_custom_days")} />}
          </Field>
        )}
        <Field label="Repayment">
          {(p) => (
            <Select {...p} {...bind("repayment_frequency")}>
              <option value="flexible">Any time, any amount</option>
              <option value="one_time">Once, on a fixed date</option>
              <option value="monthly">Monthly instalments (EMI)</option>
              <option value="weekly">Weekly</option>
              <option value="fortnightly">Every two weeks</option>
              <option value="quarterly">Quarterly</option>
              <option value="half_yearly">Half-yearly</option>
              <option value="yearly">Yearly</option>
              <option value="custom">Custom dates and amounts</option>
            </Select>
          )}
        </Field>
        {periodic && (
          <Field
            label={v.repayment_frequency === "monthly" ? "EMI amount" : "Instalment amount"}
            hint={
              v.end_date
                ? "Leave empty to calculate it from the final date."
                : "Enter this, a final date, or both."
            }
            error={save.err("emi_amount")}
          >
            {(p) => <MoneyInput {...p} {...bind("emi_amount")} />}
          </Field>
        )}
        {v.repayment_frequency !== "custom" && (
          <Field
            label={given ? "Expected repayment date" : "Final repayment date"}
            error={save.err("end_date")}
          >
            {(p) => <Input type="date" min={v.start_date} {...p} {...bind("end_date")} />}
          </Field>
        )}
        {periodic && (
          <Field
            label="Next or first instalment date"
            hint="Empty means one period after the start."
            error={save.err("first_due_date")}
          >
            {(p) => <Input type="date" min={v.start_date} {...p} {...bind("first_due_date")} />}
          </Field>
        )}
        {v.repayment_frequency === "custom" && (
          <div className="space-y-2 sm:col-span-2">
            <p className="text-[13px] font-medium">Instalments</p>
            {v.custom_schedule.map((r, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  type="date"
                  aria-label={`Instalment ${i + 1} date`}
                  value={r.date}
                  min={v.start_date}
                  onChange={(ev) =>
                    set({
                      custom_schedule: v.custom_schedule.map((x, j) =>
                        j === i ? { ...x, date: ev.target.value } : x,
                      ),
                    })
                  }
                />
                <div className="w-full">
                  <MoneyInput
                    aria-label={`Instalment ${i + 1} amount`}
                    value={r.amount}
                    onChange={(ev) =>
                      set({
                        custom_schedule: v.custom_schedule.map((x, j) =>
                          j === i ? { ...x, amount: ev.target.value } : x,
                        ),
                      })
                    }
                  />
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove instalment ${i + 1}`}
                  onClick={() =>
                    set({ custom_schedule: v.custom_schedule.filter((_, j) => j !== i) })
                  }
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                set({ custom_schedule: [...v.custom_schedule, { date: "", amount: "" }] })
              }
            >
              <Plus />
              Add instalment
            </Button>
          </div>
        )}
      </div>
      {preview && (
        <div
          className="mt-4 rounded-lg bg-soft px-4 py-3 text-sm text-soft-foreground"
          aria-live="polite"
        >
          {preview.error ? (
            preview.error
          ) : preview.rows.length ? (
            <>
              <b className="num font-semibold">
                {preview.rows.length} {preview.rows.length === 1 ? "payment" : "payments"}
              </b>
              {preview.emi ? (
                <>
                  {" "}
                  of <b className="num font-semibold">{inr(preview.emi)}</b>
                </>
              ) : null}
              , ending {formatDate(preview.rows.at(-1)!.date)}. Total interest{" "}
              <span className="num">{inr(sum(preview.rows.map((r) => r.interest)))}</span>.
              {preview.emi &&
              Math.abs(preview.rows.at(-1)!.amount - preview.emi) > preview.emi * 0.5 &&
              preview.rows.length > 1 ? (
                <>
                  {" "}
                  The last payment is{" "}
                  <span className="num">{inr(preview.rows.at(-1)!.amount)}</span>.
                </>
              ) : null}
            </>
          ) : (
            "Nothing is left to repay."
          )}
        </div>
      )}
      <details className="mt-4 rounded-lg border" open={!!e}>
        <summary className="px-4 py-3 text-sm font-medium">
          Existing loan, fees, notes and other details
        </summary>
        <div className="grid gap-4 border-t p-4 sm:grid-cols-2">
          <Field
            label={given ? "Principal already returned" : "Principal already repaid"}
            hint="For a loan that began before you started using this app."
            error={save.err("prior_principal_paid")}
          >
            {(p) => <MoneyInput {...p} {...bind("prior_principal_paid")} />}
          </Field>
          <Toggle
            label={given ? "Take this money out of my cash" : "Add this money to my cash"}
            hint="Turn off if your cash balance already reflects this loan."
            checked={v.affects_cash}
            onChange={(affects_cash) => set({ affects_cash })}
          />
          {!given && (
            <Field label="Lender type">
              {(p) => (
                <Select {...p} {...bind("party_type")}>
                  <option value="bank">Bank</option>
                  <option value="institution">Finance company or institution</option>
                  <option value="person">Person</option>
                </Select>
              )}
            </Field>
          )}
          {!given && (
            <Field label="Processing fee">
              {(p) => <MoneyInput {...p} {...bind("processing_fee")} />}
            </Field>
          )}
          {!given && (
            <Field label="Other upfront charges">
              {(p) => <MoneyInput {...p} {...bind("additional_charges")} />}
            </Field>
          )}
          {!given && (
            <Field
              label="Prepayment charge (%)"
              hint="Leave empty if you have not checked."
              error={save.err("prepayment_charge_pct")}
            >
              {(p) => <Input inputMode="decimal" {...p} {...bind("prepayment_charge_pct")} />}
            </Field>
          )}
          <Field label="Late payment penalty">
            {(p) => <MoneyInput {...p} {...bind("late_fee")} />}
          </Field>
          <Field label="Purpose">
            {(p) => <Input maxLength={120} {...p} {...bind("purpose")} />}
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
          <Field label="Group">
            {(p) => (
              <Select {...p} {...bind("scope")}>
                <option value="personal">Personal</option>
                <option value="family">Family</option>
              </Select>
            )}
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            {(p) => <Textarea maxLength={1000} {...p} {...bind("notes")} />}
          </Field>
          <p className="text-xs text-muted-foreground sm:col-span-2">
            You can attach documents from the loan's page after saving. Loans stay private to you,
            even when the group is Family.
          </p>
        </div>
      </details>
      <FormFoot save={save} label={e ? "Save changes" : "Add loan"} onCancel={close} />
    </form>
  );
}
