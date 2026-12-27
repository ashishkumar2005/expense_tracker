"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { MessageCircle, MessageSquareText, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { deleteKhata, deleteParty, deleteFund, closeFund } from "@/lib/actions/khata";
import { formatDate } from "@/lib/finance/dates";
import { reminderText, waNumber, type Line } from "@/lib/finance/khata";
import { inr } from "@/lib/finance/money";
import type { Fund, Party } from "@/lib/finance/types";
import { dueBadge } from "@/lib/labels";
import { formatTime } from "@/lib/people";
import { cn } from "@/lib/utils";
import { Badge } from "./ui/bits";
import { Button } from "./ui/button";
import { Confirm, Menu } from "./ui/dialog";
import { FileChip } from "./forms/upload";
import { useAct, useApp } from "./forms/kit";

export function RemindButtons({
  name,
  phone,
  amount,
  due,
  late,
  from,
  compact,
}: {
  name: string;
  phone: string;
  amount: number;
  due: string | null;
  late: boolean;
  from: string;
  compact?: boolean;
}) {
  const text = encodeURIComponent(
    reminderText(name, inr(amount), due && formatDate(due), late, from),
  );
  const to = waNumber(phone);

  return (
    <div className="flex gap-1.5">
      <Button
        asChild
        size={compact ? "icon" : "default"}
        variant="outline"
        className={compact ? "size-8" : ""}
      >
        <a
          href={`https://wa.me/${to}?text=${text}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`WhatsApp reminder to ${name}`}
          title={phone ? "WhatsApp reminder" : "WhatsApp reminder. Choose the contact there"}
        >
          <MessageCircle className="text-credit-foreground" />
          {!compact && "WhatsApp"}
        </a>
      </Button>
      <Button
        asChild
        size={compact ? "icon" : "default"}
        variant="outline"
        className={compact ? "size-8" : ""}
      >
        <a
          href={`sms:${to ? "+" + to : ""}?body=${text}`}
          aria-label={`SMS reminder to ${name}`}
          title="SMS reminder"
        >
          <MessageSquareText />
          {!compact && "SMS"}
        </a>
      </Button>
    </div>
  );
}

export function PartyMenu({ party, removable }: { party: Party; removable: boolean }) {
  const { open } = useApp();
  const { act } = useAct();
  const [ask, setAsk] = useState(false);
  const router = useRouter();

  return (
    <>
      <Menu
        trigger={
          <Button
            variant="outline"
            size="icon"
            className="size-10"
            aria-label={`Actions for ${party.name}`}
          >
            <MoreHorizontal />
          </Button>
        }
        items={[
          {
            label: "Edit name or number",
            icon: <Pencil />,
            onSelect: () => open({ kind: "party", edit: party }),
          },
          ...(removable
            ? [
                {
                  label: "Delete person",
                  icon: <Trash2 />,
                  danger: true,
                  onSelect: () => setAsk(true),
                },
              ]
            : []),
        ]}
      />
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title={`Delete ${party.name}?`}
        body="They have no entries, so nothing else changes."
        action="Delete"
        onConfirm={() =>
          act(
            () => deleteParty(party.id),
            () => router.push("/khata"),
          )
        }
      />
    </>
  );
}

export function FundMenu({ fund }: { fund: Fund }) {
  const { open } = useApp();
  const { act } = useAct();
  const [ask, setAsk] = useState(false);
  const router = useRouter();

  return (
    <>
      <Menu
        trigger={
          <Button
            variant="outline"
            size="icon"
            className="size-10"
            aria-label={`Actions for ${fund.name}`}
          >
            <MoreHorizontal />
          </Button>
        }
        items={[
          { label: "Edit", icon: <Pencil />, onSelect: () => open({ kind: "fund", edit: fund }) },
          {
            label: fund.is_closed ? "Reopen fund" : "Close fund",
            onSelect: () => act(() => closeFund(fund.id, !fund.is_closed)),
          },
          ...(fund.entries
            ? []
            : [
                {
                  label: "Delete fund",
                  icon: <Trash2 />,
                  danger: true,
                  onSelect: () => setAsk(true),
                },
              ]),
        ]}
      />
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title={`Delete ${fund.name}?`}
        body="It has no entries, so nothing else changes."
        action="Delete"
        onConfirm={() =>
          act(
            () => deleteFund(fund.id),
            () => router.push("/funds"),
          )
        }
      />
    </>
  );
}

export function Bubble({
  l,
  category,
  person,
  open: pending,
}: {
  l: Line;
  category: string | null;
  person: string;
  open: number;
}) {
  const { open } = useApp();
  const { act, pending: busy } = useAct();
  const { shared } = useApp();
  const [ask, setAsk] = useState(false);
  const gave = l.direction === "gave";
  const due = pending > 0 && l.due ? dueBadge(l.due, shared.today) : null;
  const what =
    l.mode === "credit"
      ? "On credit"
      : l.mode === "opening"
        ? "Old balance"
        : l.mode === "loan"
          ? "Loan"
          : l.method;

  return (
    <li className={cn("flex", gave ? "justify-start" : "justify-end", busy && "opacity-50")}>
      <div
        className={cn(
          "w-fit min-w-52 max-w-[85%] rounded-xl px-3.5 py-2.5 sm:max-w-[70%]",
          gave ? "rounded-bl-sm bg-debit" : "rounded-br-sm bg-credit",
        )}
      >
        <div className="flex items-start justify-between gap-3">
          <p
            className={cn(
              "text-xs font-medium",
              gave ? "text-debit-foreground" : "text-credit-foreground",
            )}
          >
            {gave ? "You gave" : "You got"}
          </p>
          {l.entry ? (
            <Menu
              trigger={
                <button
                  aria-label={`Actions for ${inr(l.amount)} on ${formatDate(l.date)}`}
                  className="-mr-1.5 -mt-1 grid size-7 place-items-center rounded-md hover:bg-black/5"
                >
                  <MoreHorizontal className="size-4" />
                </button>
              }
              items={[
                {
                  label: "Edit",
                  icon: <Pencil />,
                  onSelect: () =>
                    open({
                      kind: "khata",
                      direction: l.direction,
                      person,
                      edit: l.entry!,
                      stay: true,
                    }),
                },
                { label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => setAsk(true) },
              ]}
            />
          ) : (
            <Link
              href={`/loans/${l.loan_id}`}
              className="text-xs font-medium underline-offset-2 hover:underline"
            >
              Open loan
            </Link>
          )}
        </div>
        <p
          className={cn(
            "num text-lg font-semibold leading-tight",
            gave ? "text-debit-foreground" : "text-credit-foreground",
          )}
        >
          {inr(l.amount)}
        </p>
        {l.note && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{l.note}</p>}
        {l.entry?.attachment_path && (
          <p className="mt-1.5">
            <FileChip path={l.entry.attachment_path} name={l.entry.attachment_name ?? "Bill"} />
          </p>
        )}
        {due && (
          <p className="mt-1.5">
            <Badge tone={due[1]}>
              {due[0]}
              {pending < l.amount ? `, ${inr(pending)} left` : ""}
            </Badge>
          </p>
        )}
        <p className="num mt-1.5 text-xs opacity-75">
          {[formatTime(l.time), what, category].filter(Boolean).join(" · ")}
        </p>
        <p className="num text-xs opacity-75">
          Balance{" "}
          {l.balance === 0
            ? "settled"
            : `${inr(Math.abs(l.balance))} ${l.balance > 0 ? "to get" : "to give"}`}
        </p>
      </div>
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title="Delete this entry?"
        body={`${gave ? "You gave" : "You got"} ${inr(l.amount)} on ${formatDate(l.date)}. The balance and your cash will update.`}
        action="Delete"
        onConfirm={() => act(() => deleteKhata(l.id))}
      />
    </li>
  );
}

export function LedgerBar({ person, balance }: { person: string; balance: number }) {
  const { open } = useApp();
  const go = (direction: "gave" | "got", amount?: number) =>
    open({ kind: "khata", direction, person, amount, stay: true });

  return (
    <div className="no-print sticky bottom-16 z-20 -mx-1 mt-4 flex flex-wrap gap-2 rounded-xl border bg-card p-2.5 shadow-lg lg:bottom-4">
      <button
        onClick={() => go("gave")}
        className="h-11 flex-1 rounded-md bg-[#b42318] px-3 text-sm font-semibold text-white hover:bg-[#9b1c13]"
      >
        You Gave ₹
      </button>
      <button
        onClick={() => go("got")}
        className="h-11 flex-1 rounded-md bg-[#15803d] px-3 text-sm font-semibold text-white hover:bg-[#126c34]"
      >
        You Got ₹
      </button>
      {balance !== 0 && (
        <Button
          variant="outline"
          className="h-11 w-full sm:w-auto"
          onClick={() => go(balance > 0 ? "got" : "gave", Math.abs(balance))}
        >
          Settle {inr(Math.abs(balance))}
        </Button>
      )}
    </div>
  );
}

export function ScrollEnd() {
  return (
    <div
      ref={(el) => {
        el?.parentElement?.scrollTo({ top: el.parentElement.scrollHeight });
      }}
    />
  );
}
