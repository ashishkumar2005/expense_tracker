"use client";

import { useState } from "react";
import { dismissSuggestion, saveBudget } from "@/lib/actions/money";
import { inr } from "@/lib/finance/money";
import type { BudgetTip } from "@/lib/finance/advisor";
import { Button } from "./ui/button";
import { MoneyInput } from "./ui/fields";
import { useAct } from "./forms/kit";

export function BudgetSuggestion({ tip, month }: { tip: BudgetTip; month: string }) {
  const { act, pending } = useAct();
  const [amount, setAmount] = useState(String(tip.suggested));
  const [edit, setEdit] = useState(false);

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
      <div className="min-w-48 flex-1">
        <p className="text-sm font-medium">{tip.category}</p>
        <p className="num text-[13px] text-muted-foreground">
          Average {inr(tip.average)}
          {tip.current ? `, budget now ${inr(tip.current)}` : ""}. {tip.reason}
        </p>
      </div>
      {edit ? (
        <div className="w-32">
          <MoneyInput
            aria-label={`Budget for ${tip.category}`}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-9"
          />
        </div>
      ) : (
        <span className="num text-base font-semibold">{inr(tip.suggested)}</span>
      )}
      <div className="flex gap-1.5">
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            act(() =>
              saveBudget({
                month,
                scope: "all",
                category_id: tip.category_id,
                amount,
                repeats: true,
              }),
            )
          }
        >
          {edit ? "Save" : "Accept"}
        </Button>
        {!edit && (
          <Button size="sm" variant="outline" onClick={() => setEdit(true)}>
            Change
          </Button>
        )}
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => act(() => dismissSuggestion(tip.key))}
        >
          Reject
        </Button>
      </div>
    </li>
  );
}
