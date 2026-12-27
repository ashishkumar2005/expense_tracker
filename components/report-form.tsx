"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { PAYMENT_METHODS, type Category, type Member } from "@/lib/finance/types";
import { Button } from "./ui/button";
import { Card } from "./ui/card";
import { Field, Input, Segmented, Select } from "./ui/fields";

export function ReportForm({
  initial,
  categories,
  members,
}: {
  initial: Record<string, string>;
  categories: Category[];
  members: Member[];
}) {
  const router = useRouter();
  const [v, setV] = useState(initial);
  const b = (k: string) => ({
    value: v[k] ?? "",
    onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }),
  });
  const type = (v.type || "monthly") as "weekly" | "monthly" | "yearly" | "custom";
  const go = (x: Record<string, string>) =>
    router.push(`/reports?${new URLSearchParams(Object.entries(x).filter(([, y]) => y))}`, {
      scroll: false,
    });

  return (
    <Card className="no-print p-5">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          go(v);
        }}
      >
        <Segmented
          label="Report type"
          value={type}
          onChange={(t) => {
            const x = { ...v, type: t };
            setV(x);
            go(x);
          }}
          options={[
            ["weekly", "Weekly"],
            ["monthly", "Monthly"],
            ["yearly", "Yearly"],
            ["custom", "Custom"],
          ]}
        />
        <div className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
          {type === "custom" ? (
            <>
              <Field label="Start date">{(p) => <Input type="date" {...p} {...b("from")} />}</Field>
              <Field label="End date">{(p) => <Input type="date" {...p} {...b("to")} />}</Field>
            </>
          ) : (
            <Field
              label={
                type === "weekly"
                  ? "Any day in the week"
                  : type === "monthly"
                    ? "Any day in the month"
                    : "Any day in the financial year"
              }
            >
              {(p) => <Input type="date" {...p} {...b("date")} />}
            </Field>
          )}
          <Field label="Group">
            {(p) => (
              <Select {...p} {...b("scope")}>
                <option value="">Personal and family</option>
                <option value="personal">Personal</option>
                <option value="family">Family</option>
              </Select>
            )}
          </Field>
          <Field label="Family member">
            {(p) => (
              <Select {...p} {...b("member")}>
                <option value="">Everyone</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Income or expense">
            {(p) => (
              <Select {...p} {...b("flow")}>
                <option value="">Both</option>
                <option value="income">Income</option>
                <option value="expense">Expenses</option>
              </Select>
            )}
          </Field>
          <Field label="Category">
            {(p) => (
              <Select {...p} {...b("category")}>
                <option value="">All</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Payment method">
            {(p) => (
              <Select {...p} {...b("method")}>
                <option value="">All</option>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m}>{m}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Loan records">
            {(p) => (
              <Select {...p} {...b("loans")}>
                <option value="">Include</option>
                <option value="0">Leave out</option>
              </Select>
            )}
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={v.insights === "1"}
              onChange={(e) => setV({ ...v, insights: e.target.checked ? "1" : "" })}
            />
            Include advisor insights
          </label>
          <Button type="submit">Show report</Button>
        </div>
      </form>
    </Card>
  );
}
