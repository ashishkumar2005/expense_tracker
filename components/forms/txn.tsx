"use client";
import { useState } from "react";
import { Field, Input, MoneyInput, Segmented, Select, Textarea, Toggle } from "@/components/ui/fields";
import { ICONS } from "@/components/icon";
import { cn } from "@/lib/utils";
import { saveTransaction } from "@/lib/actions/money";
import { PAYMENT_METHODS, type Scope } from "@/lib/finance/types";
import { FormFoot, useApp, useForm, useSave, type DialogReq } from "./kit";
import { FileChip, Upload } from "./upload";

export function TxnForm({ req, close }: { req: Extract<DialogReq, { kind: "txn" }>; close: () => void }) {
  const { shared } = useApp(), e = req.edit, owner = req.owner, cats = owner?.categories ?? shared.categories, members = owner?.members ?? shared.members, s = shared.settings;
  const save = useSave(close), [more, setMore] = useState(!!e);
  const f = useForm({
    type: (e?.type ?? req.type ?? "expense") as "income" | "expense", amount: e ? String(e.amount) : "", title: e?.title ?? "", category_id: e?.category_id ?? "", txn_date: e?.txn_date ?? shared.today,
    payment_method: e?.payment_method ?? s.default_payment_method, scope: (owner ? "family" : (e?.scope ?? s.default_scope)) as Scope, family_member_id: e?.family_member_id ?? "", person: e?.person ?? "", notes: e?.notes ?? "",
    is_private: e?.is_private ?? false, attachment_path: e?.attachment_path ?? "", attachment_name: e?.attachment_name ?? "",
  });
  const { v, set, bind } = f, list = cats.filter((c) => c.kind === v.type && c.system_key !== "emi_loans");
  return <form onSubmit={(ev) => { ev.preventDefault(); save.run((o) => saveTransaction(e?.id || null, v, { ...o, ownerId: owner?.id })); }} className="space-y-4">
    <Segmented label="Type" value={v.type} onChange={(type) => { set({ type, category_id: "" }); save.clear(); }} options={[["expense", "Expense"], ["income", "Income"]]} />
    <Field label="Amount" error={save.err("amount")}>{(p) => <MoneyInput big autoFocus {...p} {...bind("amount")} />}</Field>
    <fieldset><legend className="mb-1.5 text-[13px] font-medium">Category</legend>
      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">{list.map((c) => { const I = ICONS[c.icon] ?? ICONS.circle, on = v.category_id === c.id;
        return <button key={c.id} type="button" aria-pressed={on} onClick={() => set({ category_id: on ? "" : c.id })} className={cn("inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors hover:bg-muted", on && "border-primary bg-soft font-medium text-soft-foreground hover:bg-soft")}><I className="size-3.5" />{c.name}</button>; })}</div></fieldset>
    <div className="grid grid-cols-2 gap-3">
      <Field label="Date" error={save.err("txn_date")}>{(p) => <Input type="date" max={shared.today} {...p} {...bind("txn_date")} />}</Field>
      <Field label="Paid with">{(p) => <Select {...p} {...bind("payment_method")}>{PAYMENT_METHODS.map((m) => <option key={m}>{m}</option>)}</Select>}</Field>
    </div>
    <Field label="Title" hint={v.title ? undefined : "Optional. The category name is used if this is empty."} error={save.err("title")}>{(p) => <Input maxLength={120} placeholder={v.type === "income" ? "December salary" : "Weekly vegetables"} {...p} {...bind("title")} />}</Field>
    {!owner && <Segmented label="Group" value={v.scope} onChange={(scope) => set({ scope, family_member_id: "" })} options={[["personal", "Personal"], ["family", "Family"]]} />}
    {v.scope === "family" && <Field label="Family member" hint={members.length ? undefined : "Add people on the Family page to track them one by one."}>{(p) => <Select {...p} {...bind("family_member_id")}><option value="">Whole family</option>{members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}</Select>}</Field>}
    {!more ? <button type="button" onClick={() => setMore(true)} className="text-sm font-medium text-primary hover:underline">Add notes, person or receipt</button> : <>
      <Field label={v.type === "income" ? "Received from" : "Paid to"}>{(p) => <Input maxLength={80} {...p} {...bind("person")} />}</Field>
      <Field label="Notes">{(p) => <Textarea maxLength={1000} {...p} {...bind("notes")} />}</Field>
      {!owner && <>{v.attachment_path ? <FileChip path={v.attachment_path} name={v.attachment_name} onRemove={() => set({ attachment_path: "", attachment_name: "" })} /> : <Upload label="Attach a receipt" onDone={(u) => set({ attachment_path: u.path, attachment_name: u.name })} />}
        {v.scope === "family" && <Toggle label="Keep private" hint="Hide this from people you gave family access." checked={v.is_private} onChange={(is_private) => set({ is_private })} />}</>}
    </>}
    <FormFoot save={save} label={e?.id ? "Save changes" : v.type === "income" ? "Add income" : "Add expense"} onCancel={close} />
  </form>;
}
