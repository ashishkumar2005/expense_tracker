"use client";

import { useState } from "react";
import { MoreHorizontal } from "lucide-react";
import { deleteTransaction } from "@/lib/actions/money";
import { formatDate } from "@/lib/finance/dates";
import type { Category, Member, Txn } from "@/lib/finance/types";
import { CatIcon } from "./icon";
import { Flow } from "./ui/bits";
import { Button } from "./ui/button";
import { Confirm, Menu } from "./ui/dialog";
import { useAct, useApp } from "./forms/kit";

export function SharedRow({
  t,
  owner,
  mine,
}: {
  t: Txn;
  owner: { id: string; name: string; categories: Category[]; members: Member[] };
  mine: boolean;
}) {
  const { open } = useApp();
  const { act } = useAct();
  const [ask, setAsk] = useState(false);
  const c = owner.categories.find((x) => x.id === t.category_id);
  const m = owner.members.find((x) => x.id === t.family_member_id);

  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <CatIcon name={c?.icon} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{t.title}</p>
        <p className="truncate text-xs text-muted-foreground">
          {formatDate(t.txn_date)} · {c?.name ?? "No category"} · {m?.name ?? "Whole family"}
          {mine ? " · Added by you" : ""}
        </p>
      </div>
      <Flow v={t.cash_effect} className="text-sm" />
      {mine && (
        <Menu
          trigger={
            <Button variant="ghost" size="icon" aria-label={`Actions for ${t.title}`}>
              <MoreHorizontal />
            </Button>
          }
          items={[
            { label: "Edit", onSelect: () => open({ kind: "txn", edit: t, owner }) },
            { label: "Delete", danger: true, onSelect: () => setAsk(true) },
          ]}
        />
      )}
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title="Delete this entry?"
        body={t.title}
        action="Delete"
        onConfirm={() => act(() => deleteTransaction(t.id))}
      />
    </li>
  );
}
