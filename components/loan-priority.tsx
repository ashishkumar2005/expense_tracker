"use client";

import Link from "next/link";
import { useState } from "react";
import type { LoanTip, Strategy } from "@/lib/finance/advisor";
import { formatDate } from "@/lib/finance/dates";
import { inr } from "@/lib/finance/money";
import { Badge } from "./ui/bits";
import { Card, CardHead } from "./ui/card";
import { Segmented } from "./ui/fields";

export function LoanPriority({
  avalanche,
  snowball,
  strategy,
  extra,
}: {
  avalanche: LoanTip[];
  snowball: LoanTip[];
  strategy: Strategy;
  extra: number;
}) {
  const [m, setM] = useState<"avalanche" | "snowball">("avalanche");
  const list = m === "avalanche" ? avalanche : snowball;
  const s = strategy[m];
  const b = strategy.baseline;

  return (
    <Card>
      <CardHead
        title="Which loan to repay first"
        hint={
          m === "avalanche"
            ? "Avalanche: costliest interest first, to pay the least interest overall."
            : "Snowball: smallest balance first, to close loans sooner."
        }
      >
        <Segmented
          label="Method"
          value={m}
          onChange={setM}
          options={[
            ["avalanche", "Avalanche"],
            ["snowball", "Snowball"],
          ]}
        />
      </CardHead>
      <ol className="divide-y border-t">
        {list.map((l) => (
          <li key={l.id} className="flex gap-4 px-5 py-4">
            <span
              className={
                "num grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold " +
                (l.rank === 1 ? "bg-primary text-primary-foreground" : "bg-muted")
              }
            >
              {l.rank}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link href={`/loans/${l.id}`} className="font-medium hover:underline">
                  {l.title}
                </Link>
                {l.overdue > 0 && <Badge tone="bad">Overdue {inr(l.overdue)}</Badge>}
              </div>
              <p className="mt-1 text-sm">{l.why}</p>
              <dl className="num mt-2 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
                {(
                  [
                    ["Outstanding", inr(l.outstanding)],
                    [
                      "Interest",
                      l.statedRate +
                        (l.ratePct && !l.statedRate.startsWith(String(l.ratePct))
                          ? ` (about ${l.ratePct}% a year in real terms)`
                          : ""),
                    ],
                    ["Monthly instalment", l.emi ? inr(l.emi) : "None fixed"],
                    ...(l.nextDue ? [["Next due", formatDate(l.nextDue)]] : []),
                    ...(l.extra ? [["Suggested extra", `${inr(l.extra)} a month`]] : []),
                    ...(l.interestSaved != null
                      ? [
                          ["Estimated interest saved", inr(l.interestSaved)],
                          ["Closes sooner by", `${l.monthsSaved} months`],
                        ]
                      : []),
                  ] as [string, string][]
                ).map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-muted-foreground">{k}</dt>
                    <dd className="font-medium">{v}</dd>
                  </div>
                ))}
              </dl>
              {l.extra > 0 && (
                <p className="num mt-2 text-[13px] text-muted-foreground">
                  Cash flow: {inr(l.extra)} less in hand each month until it closes, then{" "}
                  {inr(l.emi + l.extra)} more.
                </p>
              )}
              {l.caution && <p className="mt-2 text-[13px] text-warning">{l.caution}</p>}
            </div>
          </li>
        ))}
      </ol>
      {b && s && (
        <p className="num border-t px-5 py-3.5 text-sm text-muted-foreground">
          Paying only EMIs clears these loans in {b.months} months with {inr(b.interest)} of
          interest.{" "}
          {extra > 0
            ? `Adding ${inr(extra)} a month and rolling each closed EMI into the next loan`
            : "Rolling each closed EMI into the next loan"}{" "}
          takes an estimated {s.months} months and {inr(s.interest)}.
        </p>
      )}
      <p className="border-t px-5 py-3 text-[13px] text-muted-foreground">
        Pay every EMI on every loan first. Extra repayments come only after that. Prepayment charges
        are not included in the combined estimate above.
      </p>
    </Card>
  );
}
