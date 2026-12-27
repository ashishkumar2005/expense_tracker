"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { addMonths, formatDate, formatMonth, formatMonthShort } from "@/lib/finance/dates";
import { emiFor, perYear } from "@/lib/finance/loan";
import { inr, round2 } from "@/lib/finance/money";
import { simulate, type SimResult } from "@/lib/finance/simulate";
import type { RepaymentFrequency } from "@/lib/finance/types";
import { Chart } from "./charts";
import { Badge, Note } from "./ui/bits";
import { Button } from "./ui/button";
import { Card, CardHead } from "./ui/card";
import { Field, Input, MoneyInput, Range, Segmented, Select } from "./ui/fields";
import { useApp, useForm } from "./forms/kit";

export interface CalcLoan {
  id: string;
  title: string;
  original: number;
  balance: number;
  rate: number | null;
  flat: boolean;
  compound: boolean;
  emi: number | null;
  frequency: RepaymentFrequency;
  left: number;
  prepay: number | null;
  next: string | null;
}

const QUICK = [500, 1000, 2000, 3000, 5000];
const n = (s: string) => Number(s) || 0;

const span = (m: number) => {
  const y = Math.floor(m / 12);
  const r = m % 12;

  return [
    y ? `${y} ${y === 1 ? "year" : "years"}` : "",
    r || !y ? `${r} ${r === 1 ? "month" : "months"}` : "",
  ]
    .filter(Boolean)
    .join(" ");
};

export function LoanCalculator({
  loans,
  initial,
  surplus,
}: {
  loans: CalcLoan[];
  initial: string;
  surplus: number | null;
}) {
  const { shared, open } = useApp();
  const router = useRouter();
  const [id, setId] = useState(initial);
  const pick = loans.find((l) => l.id === id);
  const from = (l?: CalcLoan) => ({
    original: String(l?.original ?? 500000),
    balance: String(l?.balance ?? 500000),
    rate: l ? (l.rate == null ? "" : String(l.rate)) : "11",
    method: l?.flat ? "flat" : l?.compound ? "compound" : "reducing",
    emi: String(l?.emi ?? (l ? "" : 10871.21)),
    tenure: String(l?.left ?? 60),
    frequency: (l && perYear(l.frequency) ? l.frequency : "monthly") as RepaymentFrequency,
    prepay: l?.prepay == null ? "" : String(l.prepay),
    lump: "",
    customEmi: "",
    customFreq: "monthly" as RepaymentFrequency,
    customExtra: "",
  });
  const { v, set, bind } = useForm(from(pick));
  const [extra, setExtra] = useState(1000);
  const [mode, setMode] = useState<"extra" | "lump" | "custom">("extra");
  const choose = (x: string) => {
    setId(x);
    set(from(loans.find((l) => l.id === x)));
  };
  const rate = n(v.rate);
  const missing = !!pick && v.rate === "";
  const flat = v.method === "flat";
  const p = perYear(v.frequency) || 12;
  const base = {
    balance: n(v.balance),
    original: Math.max(n(v.original), n(v.balance)),
    ratePct: rate,
    flat,
    compound: v.method === "compound",
    emi: n(v.emi),
    frequency: v.frequency,
    from: pick?.next && perYear(v.frequency) === 12 ? addMonths(pick.next, -1) : shared.today,
    prepayPct: n(v.prepay),
  };
  const deps = JSON.stringify([
    base,
    extra,
    mode,
    v.lump,
    v.customEmi,
    v.customFreq,
    v.customExtra,
  ]);
  const { a, b, steps } = useMemo(() => {
    const a = simulate(base);
    const over =
      mode === "extra"
        ? { extra }
        : mode === "lump"
          ? { oneTime: n(v.lump) }
          : { emi: n(v.customEmi) || n(v.emi), frequency: v.customFreq, extra: n(v.customExtra) };

    return {
      a,
      b: simulate({ ...base, ...over }),
      steps: QUICK.map((x) => ({ x, r: simulate({ ...base, extra: x }) })),
    };
  }, [deps]);
  const per = (r: SimResult, f: RepaymentFrequency) =>
    f === "monthly"
      ? inr(r.payment)
      : `${inr(r.payment)} (${inr(round2((r.payment * (perYear(f) || 12)) / 12))} a month)`;
  const ok = a.ok && b.ok && base.balance > 0;
  const saved = ok ? round2(a.interest - b.interest) : 0;
  const net = round2(saved - b.charges);
  const months = a.months - b.months;
  const bf = mode === "custom" ? v.customFreq : v.frequency;
  const chart = useMemo(() => {
    if (!ok) return [];
    const last = Math.max(a.months, b.months);
    const step = Math.max(1, Math.ceil(last / 40));
    const at = (r: SimResult, m: number) => {
      let x = r.points[0]?.balance ?? 0;
      for (const q of r.points) if (q.month <= m) x = q.balance;
      return x;
    };

    return Array.from({ length: Math.ceil(last / step) + 1 }, (_, i) => ({
      label: formatMonthShort(addMonths(shared.today, i * step)),
      now: at(a, i * step),
      plan: at(b, i * step),
    }));
  }, [a, b, ok, shared.today]);
  const rows: [string, string, string][] = ok
    ? [
        ["Payment", per(a, v.frequency), per(b, bf)],
        ["Balance after today", inr(a.startBalance), inr(b.startBalance)],
        ["Remaining interest", inr(a.interest), inr(b.interest)],
        ["Prepayment charges", inr(a.charges), inr(b.charges)],
        ["Remaining time", span(a.months), span(b.months)],
        ["Loan closes", formatMonth(a.closesOn!), formatMonth(b.closesOn!)],
        ["Total still to pay", inr(a.total), inr(b.total)],
      ]
    : [];

  return (
    <div className="grid gap-5 lg:grid-cols-[1fr_1.45fr]">
      <Card className="h-fit">
        <CardHead title="Loan details" hint="Changing these never touches your real loan." />
        <div className="grid grid-cols-2 gap-4 px-5 pb-5">
          <Field label="Start from" className="col-span-2">
            {(q) => (
              <Select {...q} value={id} onChange={(e) => choose(e.target.value)}>
                <option value="">A hypothetical loan</option>
                {loans.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.title}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Original amount">
            {(q) => <MoneyInput {...q} {...bind("original")} />}
          </Field>
          <Field label="Outstanding principal">
            {(q) => <MoneyInput {...q} {...bind("balance")} />}
          </Field>
          <Field
            label="Interest rate (% a year)"
            error={missing ? "This loan has no recorded rate." : null}
          >
            {(q) => <Input inputMode="decimal" className="num" {...q} {...bind("rate")} />}
          </Field>
          <Field label="Interest method">
            {(q) => (
              <Select {...q} {...bind("method")}>
                <option value="reducing">Reducing balance</option>
                <option value="compound">Compound monthly</option>
                <option value="flat">Flat rate</option>
              </Select>
            )}
          </Field>
          <Field label="Current instalment">{(q) => <MoneyInput {...q} {...bind("emi")} />}</Field>
          <Field label="Paid">
            {(q) => (
              <Select {...q} {...bind("frequency")}>
                <option value="weekly">Weekly</option>
                <option value="fortnightly">Every two weeks</option>
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="half_yearly">Half-yearly</option>
                <option value="yearly">Yearly</option>
              </Select>
            )}
          </Field>
          <Field label="Instalments left" hint="Used only to work out the instalment">
            {(q) => <Input inputMode="numeric" className="num" {...q} {...bind("tenure")} />}
          </Field>
          <div className="pt-6">
            <Button
              variant="outline"
              className="w-full"
              disabled={!n(v.tenure) || !base.balance}
              onClick={() =>
                set({
                  emi: String(
                    emiFor(
                      base.balance,
                      base.compound ? Math.pow(1 + rate / 1200, 12 / p) - 1 : rate / 100 / p,
                      Math.floor(n(v.tenure)),
                      flat,
                    ),
                  ),
                })
              }
            >
              Work out EMI
            </Button>
          </div>
          <Field
            label="Prepayment charge (%)"
            className="col-span-2"
            hint={
              pick && pick.prepay == null
                ? "Not recorded for this loan. Check with the lender."
                : "Applied to money paid early"
            }
          >
            {(q) => <Input inputMode="decimal" className="num" {...q} {...bind("prepay")} />}
          </Field>
        </div>
      </Card>
      <div className="grid content-start gap-5">
        <Card>
          <CardHead title="What if" />
          <div className="px-5 pb-5">
            <Segmented
              label="Scenario"
              value={mode}
              onChange={setMode}
              options={[
                ["extra", "Pay extra monthly"],
                ["lump", "One-time payment"],
                ["custom", "Custom plan"],
              ]}
            />
            <div className="mt-4">
              {mode === "extra" ? (
                <>
                  <p className="num text-2xl font-semibold">
                    {inr(extra)}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      extra with every instalment
                    </span>
                  </p>
                  <Range
                    label="Extra payment"
                    min={0}
                    max={Math.max(20000, Math.ceil(n(v.emi) / 1000) * 1000)}
                    step={100}
                    value={extra}
                    onChange={setExtra}
                  />
                  <div className="mt-2 flex flex-wrap gap-2">
                    {QUICK.map((x) => (
                      <Button
                        key={x}
                        size="sm"
                        variant={extra === x ? "soft" : "outline"}
                        aria-pressed={extra === x}
                        onClick={() => setExtra(x)}
                      >
                        {inr(x)}
                      </Button>
                    ))}
                  </div>
                </>
              ) : mode === "lump" ? (
                <Field label="Amount paid today">
                  {(q) => <MoneyInput big {...q} {...bind("lump")} />}
                </Field>
              ) : (
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  <Field label="New instalment">
                    {(q) => <MoneyInput {...q} placeholder={v.emi} {...bind("customEmi")} />}
                  </Field>
                  <Field label="Paid">
                    {(q) => (
                      <Select {...q} {...bind("customFreq")}>
                        <option value="weekly">Weekly</option>
                        <option value="fortnightly">Every two weeks</option>
                        <option value="monthly">Monthly</option>
                        <option value="quarterly">Quarterly</option>
                      </Select>
                    )}
                  </Field>
                  <Field label="Extra each time">
                    {(q) => <MoneyInput {...q} {...bind("customExtra")} />}
                  </Field>
                </div>
              )}
            </div>
          </div>
          {!ok ? (
            <Note tone="warn" className="mx-5 mb-5">
              {base.balance <= 0
                ? "Enter the outstanding principal."
                : n(v.emi) <= 0
                  ? "Enter the current instalment, or work it out from the instalments left."
                  : !a.ok
                    ? a.reason
                    : b.reason}
            </Note>
          ) : (
            <>
              <div className="num grid grid-cols-2 gap-px border-y bg-border [&>div]:bg-card">
                <div className="px-5 py-4">
                  <p className="text-[13px] text-muted-foreground">
                    Estimated interest saved{b.charges ? ", after charges" : ""}
                  </p>
                  <p
                    data-testid="saved"
                    className={
                      "text-2xl font-semibold " +
                      (net > 0 ? "text-positive" : net < 0 ? "text-negative" : "")
                    }
                  >
                    {inr(net)}
                  </p>
                </div>
                <div className="px-5 py-4">
                  <p className="text-[13px] text-muted-foreground">Estimated time saved</p>
                  <p className="text-2xl font-semibold">
                    {months > 0 ? span(months) : months < 0 ? `${span(-months)} longer` : "None"}
                  </p>
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="num w-full text-sm">
                  <thead>
                    <tr className="text-right text-[13px] text-muted-foreground">
                      <th className="px-5 py-2.5 text-left font-medium">
                        <span className="sr-only">Measure</span>
                      </th>
                      <th className="px-3 py-2.5 font-medium">Existing plan</th>
                      <th className="px-5 py-2.5 font-medium">New plan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([k, x, y]) => (
                      <tr key={k} className="border-t text-right">
                        <th
                          scope="row"
                          className="px-5 py-2.5 text-left font-normal text-muted-foreground"
                        >
                          {k}
                        </th>
                        <td className="px-3">{x}</td>
                        <td className={"px-5 " + (x !== y ? "font-semibold" : "")}>{y}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {flat && (
                <Note tone="warn" className="m-5 mb-0">
                  Flat-rate lenders often charge the full interest even if you pay early. Ask for a
                  foreclosure statement before relying on this saving.
                </Note>
              )}
              {mode !== "lump" &&
                surplus != null &&
                b.payment - a.payment > Math.max(0, surplus) && (
                  <Note tone="warn" className="m-5 mb-0">
                    Your records show about {inr(Math.max(0, surplus))} left each month after
                    spending and EMIs, so this extra payment may not be affordable.
                  </Note>
                )}
              <p className="p-5 text-[13px] text-muted-foreground">
                These are estimates. Lenders may round, date or apply payments differently.
                {pick && mode !== "custom" && (mode === "lump" ? n(v.lump) > 0 : extra > 0) && (
                  <>
                    {" "}
                    If you have really made this payment,{" "}
                    <button
                      className="font-medium text-primary hover:underline"
                      onClick={() =>
                        open({
                          kind: "repay",
                          loanId: pick.id,
                          prepay: true,
                          amount: mode === "lump" ? n(v.lump) : extra,
                        })
                      }
                    >
                      record it on the loan
                    </button>
                    .
                  </>
                )}
              </p>
            </>
          )}
        </Card>
        {ok && (
          <Card className="p-5">
            <h2 className="mb-3 text-[15px] font-semibold">Balance over time</h2>
            <Chart
              ariaLabel="Loan balance under both plans"
              type="line"
              data={chart}
              series={[
                { key: "now", name: "Existing plan", color: "c2" },
                { key: "plan", name: "New plan", color: "c1" },
              ]}
            />
          </Card>
        )}
        {ok && (
          <Card>
            <CardHead title="Compare extra payments" />
            <div className="overflow-x-auto border-t">
              <table className="num w-full text-right text-sm">
                <thead>
                  <tr className="text-[13px] text-muted-foreground">
                    <th className="px-5 py-2.5 text-left font-medium">Extra</th>
                    <th className="px-3 font-medium">Interest saved</th>
                    <th className="px-3 font-medium">Time saved</th>
                    <th className="px-5 font-medium">Closes</th>
                  </tr>
                </thead>
                <tbody>
                  {steps
                    .filter((s) => s.r.ok)
                    .map(({ x, r }) => (
                      <tr key={x} className="border-t">
                        <td className="px-5 py-2.5 text-left">{inr(x)}</td>
                        <td className="px-3 font-medium">
                          {inr(round2(a.interest - r.interest - r.charges))}
                        </td>
                        <td className="px-3">{span(Math.max(0, a.months - r.months))}</td>
                        <td className="whitespace-nowrap px-5">{formatDate(r.closesOn!)}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
        <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
          <p className="text-sm">
            Not sure which loan to prepay, or whether you can afford it?{" "}
            <Badge tone="violet">Uses your records</Badge>
          </p>
          <Button
            variant="outline"
            onClick={() =>
              router.push(
                `/advisor?ask=${encodeURIComponent(mode === "lump" ? "Should I make a lump-sum repayment?" : `What if I pay ${inr(extra)} extra monthly?`)}`,
              )
            }
          >
            Ask the advisor
          </Button>
        </Card>
      </div>
    </div>
  );
}
