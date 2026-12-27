"use client";

import { useState } from "react";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import {
  closeGoal,
  deleteCategory,
  deleteLoan,
  deleteLoanDocument,
  deleteRecord,
  deleteRepayment,
  postScheduled,
} from "@/lib/actions/money";
import { useRouter } from "next/navigation";
import { Button } from "./ui/button";
import { Confirm, Dialog, Menu } from "./ui/dialog";
import { Field, Input, MoneyInput, Select } from "./ui/fields";
import { FormFoot, useAct, useApp, useForm, useSave, type DialogReq } from "./forms/kit";
import type { Category, Scheduled } from "@/lib/finance/types";

type Del =
  | {
      t: "record";
      table: "family_members" | "assets" | "liabilities" | "scheduled_transactions" | "budgets";
      id: string;
    }
  | { t: "loan"; id: string }
  | { t: "repayment"; loan: string; id: string }
  | { t: "goal"; id: string }
  | { t: "doc"; id: string };

export function RecordMenu({
  name,
  edit,
  del,
  title,
  body,
  action = "Delete",
  extra = [],
}: {
  name: string;
  edit?: DialogReq;
  del?: Del;
  title?: string;
  body?: string;
  action?: string;
  extra?: { label: string; req: DialogReq }[];
}) {
  const { open } = useApp();
  const { act, pending } = useAct();
  const [ask, setAsk] = useState(false);
  const router = useRouter();
  const run = () =>
    del &&
    act(
      () =>
        del.t === "record"
          ? deleteRecord(del.table, del.id)
          : del.t === "loan"
            ? deleteLoan(del.id)
            : del.t === "repayment"
              ? deleteRepayment(del.loan, del.id)
              : del.t === "goal"
                ? closeGoal(del.id)
                : deleteLoanDocument(del.id),
      () => {
        if (del.t === "loan") router.push("/loans");
      },
    );

  return (
    <>
      <Menu
        trigger={
          <Button variant="ghost" size="icon" disabled={pending} aria-label={`Actions for ${name}`}>
            <MoreHorizontal />
          </Button>
        }
        items={[
          ...extra.map((x) => ({ label: x.label, onSelect: () => open(x.req) })),
          ...(edit ? [{ label: "Edit", icon: <Pencil />, onSelect: () => open(edit) }] : []),
          ...(del
            ? [{ label: action, icon: <Trash2 />, danger: true, onSelect: () => setAsk(true) }]
            : []),
        ]}
      />
      <Confirm
        open={ask}
        onOpenChange={setAsk}
        title={title ?? `Delete ${name}?`}
        body={body ?? "This cannot be undone."}
        action={action}
        onConfirm={run}
      />
    </>
  );
}

export function PayScheduled({ s }: { s: Scheduled }) {
  const { shared } = useApp();
  const [open, setOpen] = useState(false);
  const save = useSave(() => setOpen(false));
  const { v, bind } = useForm({
    amount: String(s.amount),
    date: s.next_date > shared.today ? shared.today : s.next_date,
  });

  return (
    <>
      <Button size="sm" variant="soft" onClick={() => setOpen(true)}>
        {s.type === "income" ? "Mark received" : "Mark paid"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen} title={s.title}>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => postScheduled(s.id, s.next_date, v));
          }}
        >
          <Field label="Actual amount" error={save.err("amount")}>
            {(p) => <MoneyInput big {...p} {...bind("amount")} />}
          </Field>
          <Field label="Date" error={save.err("date")}>
            {(p) => <Input type="date" max={shared.today} {...p} {...bind("date")} />}
          </Field>
          <FormFoot save={save} label="Record it" onCancel={() => setOpen(false)} />
        </form>
      </Dialog>
    </>
  );
}

export function CategoryMenu({ c, all }: { c: Category; all: Category[] }) {
  const { open } = useApp();
  const [ask, setAsk] = useState(false);
  const [to, setTo] = useState("");
  const save = useSave(() => setAsk(false));

  return (
    <>
      <Menu
        trigger={
          <Button variant="ghost" size="icon" aria-label={`Actions for ${c.name}`}>
            <MoreHorizontal />
          </Button>
        }
        items={[
          { label: "Edit", icon: <Pencil />, onSelect: () => open({ kind: "category", edit: c }) },
          ...(c.kind === "expense"
            ? [
                {
                  label: "Set budget",
                  onSelect: () => open({ kind: "budget", edit: { category_id: c.id } }),
                },
              ]
            : []),
          ...(c.system_key
            ? []
            : [{ label: "Delete", icon: <Trash2 />, danger: true, onSelect: () => setAsk(true) }]),
        ]}
      />
      <Dialog open={ask} onOpenChange={setAsk} title={`Delete ${c.name}?`}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save.run(() => deleteCategory(c.id, to || null));
          }}
        >
          <Field label="Move its transactions to" hint="Its budgets are deleted.">
            {(p) => (
              <Select {...p} value={to} onChange={(e) => setTo(e.target.value)}>
                <option value="">No category</option>
                {all
                  .filter((x) => x.kind === c.kind && x.id !== c.id)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </Select>
            )}
          </Field>
          <FormFoot save={save} label="Delete category" onCancel={() => setAsk(false)} />
        </form>
      </Dialog>
    </>
  );
}
