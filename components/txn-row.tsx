"use client";

import Link from "next/link";
import { useState } from "react";
import { Lock, MoreHorizontal, Paperclip, Pencil, Trash2, Copy } from "lucide-react";
import type { TxnRow } from "@/lib/data";
import { formatDate } from "@/lib/finance/dates";
import { inr } from "@/lib/finance/money";
import { formatTime } from "@/lib/people";
import { deleteTransaction } from "@/lib/actions/money";
import { CatIcon } from "./icon";
import { Badge, Flow } from "./ui/bits";
import { Button } from "./ui/button";
import { Confirm, Menu } from "./ui/dialog";
import { useAct, useApp } from "./forms/kit";

export const TYPE_LABEL: Record<string, string> = {
  income: "Income",
  expense: "Expense",
  lend: "Money lent",
  borrow: "Money borrowed",
  principal_in: "Principal received",
  principal_out: "Principal repaid",
  saving_in: "To savings",
  saving_out: "From savings",
  asset_buy: "To asset",
  asset_sell: "From asset",
  liability_pay: "Debt payment",
  khata_in: "Got from person",
  khata_out: "Gave to person",
};

export function TxnItem({ t, actions = true }: { t: TxnRow; actions?: boolean }) {
  const { open } = useApp();
  const { act, pending } = useAct();
  const [ask, setAsk] = useState(false);
  const moves = ["saving_in", "saving_out", "asset_buy", "asset_sell"].includes(t.type);
  const real = t.type === "income" || t.type === "expense";
  const meta = [
    formatDate(t.txn_date) + (t.txn_time ? `, ${formatTime(t.txn_time)}` : ""),
    t.category_name ?? (real ? "No category" : TYPE_LABEL[t.type]),
    t.payment_method,
    t.member_name ?? (t.scope === "family" ? "Family" : null),
    t.person && !t.title.endsWith(t.person) ? t.person : null,
    t.fund_name ? `Fund: ${t.fund_name}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={"flex items-center gap-3 px-5 py-3 " + (pending ? "opacity-50" : "")}>
      <CatIcon name={t.category_icon} type={t.type} />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <span className="truncate">{t.title}</span>
          {t.is_private && real && !t.loan_id && t.scope === "family" && (
            <Lock className="size-3 shrink-0 text-muted-foreground" aria-label="Private" />
          )}
          {t.attachment_path && (
            <a
              href={`/api/file?path=${encodeURIComponent(t.attachment_path)}`}
              target="_blank"
              rel="noreferrer"
              aria-label={`Open receipt for ${t.title}`}
            >
              <Paperclip className="size-3.5 text-muted-foreground" />
            </a>
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">{meta}</p>
      </div>
      <div className="text-right">
        <Flow v={t.cash_effect} neutral={moves} className="text-sm" />
        {!real && (
          <p className="mt-1">
            <Badge>Not {t.cash_effect > 0 ? "income" : "spending"}</Badge>
          </p>
        )}
      </div>
      {actions && (
        <div className="w-12 text-right">
          {t.khata_id ? (
            <Button asChild variant="ghost" size="sm" className="px-1.5">
              <Link href={`/khata/${t.party_id}`}>Khata</Link>
            </Button>
          ) : t.loan_id ? (
            <Button asChild variant="ghost" size="sm" className="px-1.5">
              <Link href={`/loans/${t.loan_id}`}>Loan</Link>
            </Button>
          ) : (
            <Menu
              trigger={
                <Button variant="ghost" size="icon" aria-label={`Actions for ${t.title}`}>
                  <MoreHorizontal />
                </Button>
              }
              items={[
                ...(real
                  ? [
                      {
                        label: "Edit",
                        icon: <Pencil />,
                        onSelect: () => open({ kind: "txn", edit: t }),
                      },
                      ...(t.attachment_path
                        ? []
                        : [
                            {
                              label: "Attach receipt",
                              icon: <Paperclip />,
                              onSelect: () => open({ kind: "txn", edit: t }),
                            },
                          ]),
                      {
                        label: "Duplicate",
                        icon: <Copy />,
                        onSelect: () =>
                          open({
                            kind: "txn",
                            edit: {
                              ...t,
                              id: "",
                              attachment_path: null,
                              attachment_name: null,
                              txn_time: null,
                            } as TxnRow,
                          }),
                      },
                    ]
                  : []),
                { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => setAsk(true) },
              ]}
            />
          )}
        </div>
      )}
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title="Delete this transaction?"
        body={`${t.title}, ${inr(t.amount)} on ${formatDate(t.txn_date)}. Your balances will update.`}
        action="Delete"
        onConfirm={() => act(() => deleteTransaction(t.id))}
      />
    </li>
  );
}
