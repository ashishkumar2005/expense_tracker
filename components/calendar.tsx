"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDate, weekday } from "@/lib/finance/dates";
import { inr, inrShort } from "@/lib/finance/money";
import { cn } from "@/lib/utils";
import { Badge, Flow } from "./ui/bits";
import { Card, CardHead } from "./ui/card";

export interface DayEvent {
  title: string;
  note: string;
  amount: number;
  kind: "income" | "expense" | "move" | "due" | "overdue";
  href: string;
}

export interface Day {
  date: string;
  income: number;
  expense: number;
  events: DayEvent[];
}

export function CalendarGrid({ days, today }: { days: Day[]; today: string }) {
  const [sel, setSel] = useState(days.some((d) => d.date === today) ? today : days[0].date);
  const d = days.find((x) => x.date === sel)!;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.8fr_1fr]">
      <Card className="p-3 sm:p-4">
        <div className="grid grid-cols-7 text-center text-xs font-medium text-muted-foreground">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => (
            <span key={x} className="pb-2">
              {x}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((x, i) => {
            const due = x.events.some((e) => e.kind === "due");
            const late = x.events.some((e) => e.kind === "overdue");

            return (
              <button
                key={x.date}
                style={i === 0 ? { gridColumnStart: weekday(x.date) + 1 } : undefined}
                aria-pressed={sel === x.date}
                aria-label={`${formatDate(x.date)}, ${x.events.length} ${x.events.length === 1 ? "activity" : "activities"}`}
                onClick={() => setSel(x.date)}
                className={cn(
                  "flex min-h-16 min-w-0 flex-col items-start rounded-md border border-transparent p-0.5 text-left hover:bg-muted sm:min-h-[86px] sm:p-2",
                  sel === x.date && "border-primary bg-soft/60",
                )}
              >
                <span className="flex w-full items-center gap-1">
                  <span
                    className={cn(
                      "num grid size-6 place-items-center rounded-full text-[13px]",
                      x.date === today && "bg-primary font-semibold text-primary-foreground",
                    )}
                  >
                    {+x.date.slice(8)}
                  </span>
                  {(due || late) && (
                    <span
                      title={late ? "Overdue" : "Payment due"}
                      className={cn(
                        "ml-auto size-2 rounded-full",
                        late ? "bg-overdue" : "bg-[#e0a021]",
                      )}
                    />
                  )}
                </span>
                <span className="num mt-auto w-full truncate text-[10px] leading-tight sm:text-xs">
                  {x.income > 0 && (
                    <span className="block truncate rounded bg-credit text-center sm:px-1 sm:text-left text-credit-foreground">
                      +{inrShort(x.income).replace("₹", "")}
                    </span>
                  )}
                  {x.expense > 0 && (
                    <span className="mt-0.5 block truncate rounded bg-debit text-center sm:px-1 sm:text-left text-debit-foreground">
                      −{inrShort(x.expense).replace("₹", "")}
                    </span>
                  )}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap gap-4 px-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-[#e0a021]" />
            Payment due
          </span>
          <span className="flex items-center gap-1.5">
            <span className="size-2 rounded-full bg-overdue" />
            Overdue
          </span>
        </p>
      </Card>
      <Card className="h-fit" aria-live="polite">
        <CardHead
          title={formatDate(d.date)}
          hint={
            d.income || d.expense
              ? `Income ${inr(d.income)}, expenses ${inr(d.expense)}`
              : undefined
          }
        />
        {d.events.length ? (
          <ul className="divide-y border-t">
            {d.events.map((e, i) => (
              <li key={i} className="flex items-center gap-3 px-5 py-3 text-sm">
                <div className="min-w-0 flex-1">
                  <Link href={e.href} className="block truncate font-medium hover:underline">
                    {e.title}
                  </Link>
                  <p className="text-xs text-muted-foreground">{e.note}</p>
                </div>
                {(e.kind === "due" || e.kind === "overdue") && (
                  <Badge tone={e.kind === "due" ? "due" : "overdue"}>
                    {e.kind === "due" ? "Due" : "Overdue"}
                  </Badge>
                )}
                <Flow v={e.amount} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 pb-5 text-sm text-muted-foreground">Nothing on this day.</p>
        )}
      </Card>
    </div>
  );
}
