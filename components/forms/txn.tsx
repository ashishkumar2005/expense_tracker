"use client";

import {
  Field,
  Input,
  MoneyInput,
  Segmented,
  Select,
  Textarea,
  Toggle,
} from "@/components/ui/fields";
import { ICONS } from "@/components/icon";
import { cn } from "@/lib/utils";
import { saveTransaction } from "@/lib/actions/money";
import { formatMonthShort } from "@/lib/finance/dates";
import { inr, round2 } from "@/lib/finance/money";
import { PAYMENT_METHODS, type Scope } from "@/lib/finance/types";
import { FormFoot, nowTime, useApp, useForm, useSave, type DialogReq } from "./kit";
import { PartyPicker } from "./party";
import { FileChip, Upload } from "./upload";

export function TxnForm({
  req,
  close,
}: {
  req: Extract<DialogReq, { kind: "txn" }>;
  close: () => void;
}) {
  const { shared } = useApp();
  const e = req.edit;
  const owner = req.owner;
  const cats = owner?.categories ?? shared.categories;
  const members = owner?.members ?? shared.members;
  const s = shared.settings;
  const save = useSave(close);
  const { v, set, bind } = useForm({
    type: (e?.type ?? req.type ?? "expense") as "income" | "expense",
    amount: e ? String(e.amount) : "",
    title: e?.title ?? "",
    category_id: e?.category_id ?? "",
    txn_date: e?.txn_date ?? shared.today,
    txn_time: e ? (e.txn_time?.slice(0, 5) ?? "") : nowTime(),
    payment_method: e?.payment_method ?? s.default_payment_method,
    scope: (owner ? "family" : (e?.scope ?? s.default_scope)) as Scope,
    family_member_id: e?.family_member_id ?? "",
    person: e?.person ?? req.person ?? "",
    notes: e?.notes ?? "",
    fund_id: e?.fund_id ?? req.fund ?? "",
    new_fund: "",
    is_private: e?.is_private ?? false,
    attachment_path: e?.attachment_path ?? "",
    attachment_name: e?.attachment_name ?? "",
  });
  const autoFund =
    `${v.person.trim() || "My"} - ${formatMonthShort(v.txn_date).slice(0, 3)} Fund`.slice(-60);
  const income = v.type === "income";
  const list = cats.filter((c) => c.kind === v.type && c.system_key !== "emi_loans");
  // When editing, the amount already taken from the fund is available again
  const left = (f: (typeof shared.funds)[number]) =>
    round2(
      f.received - f.spent + (e?.id && e.fund_id === f.id && e.type === "expense" ? e.amount : 0),
    );
  const funds = shared.funds.filter(
    (f) => f.id === v.fund_id || (!f.is_closed && (income || left(f) > 0)),
  );
  const fund = shared.funds.find((f) => f.id === v.fund_id);
  const short = !income && fund && Number(v.amount) > left(fund);

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run((o) =>
          saveTransaction(
            e?.id || null,
            { ...v, new_fund: v.new_fund.trim() || autoFund },
            { ...o, ownerId: owner?.id },
          ),
        );
      }}
      className="space-y-4"
    >
      <Segmented
        label="Type"
        value={v.type}
        onChange={(type) => {
          set({ type, category_id: "", fund_id: "" });
          save.clear();
        }}
        options={[
          ["expense", "Expense"],
          ["income", "Income"],
        ]}
      />
      <Field label="Amount" error={save.err("amount")}>
        {(p) => <MoneyInput big autoFocus {...p} {...bind("amount")} />}
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Category</legend>
        <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
          {list.map((c) => {
            const I = ICONS[c.icon] ?? ICONS.circle;
            const on = v.category_id === c.id;

            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={on}
                onClick={() => set({ category_id: on ? "" : c.id })}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-colors hover:bg-muted",
                  on && "border-primary bg-soft font-medium text-soft-foreground hover:bg-soft",
                )}
              >
                <I className="size-3.5" />
                {c.name}
              </button>
            );
          })}
        </div>
      </fieldset>
      <Field label={income ? "Received from" : "Paid to"}>
        {(p) => (
          <PartyPicker
            {...p}
            names={owner ? [] : undefined}
            value={v.person}
            onChange={(person) => set({ person })}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={save.err("txn_date")}>
          {(p) => <Input type="date" max={shared.today} {...p} {...bind("txn_date")} />}
        </Field>
        <Field label="Time">{(p) => <Input type="time" {...p} {...bind("txn_time")} />}</Field>
        <Field label="Mode of payment">
          {(p) => (
            <Select {...p} {...bind("payment_method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
        {!owner && (
          <Field
            label={income ? "Keep in a fund" : "Paid From (Fund Source)"}
            error={short ? `Only ${inr(left(fund))} is left in this fund.` : null}
          >
            {(p) => (
              <Select {...p} value={v.fund_id} onChange={(x) => set({ fund_id: x.target.value })}>
                <option value="">{income ? "No, general balance" : "General balance"}</option>
                {funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({inr(left(f))} left)
                  </option>
                ))}
                {income && <option value="new">+ New fund</option>}
              </Select>
            )}
          </Field>
        )}
      </div>
      {v.fund_id === "new" && (
        <Field
          label="Fund name"
          error={save.err("new_fund")}
          hint={`Leave empty to call it ${autoFund}. Expenses can then be paid from it.`}
        >
          {(p) => <Input maxLength={60} placeholder={autoFund} {...p} {...bind("new_fund")} />}
        </Field>
      )}
      <Field label="Note">{(p) => <Textarea maxLength={1000} {...p} {...bind("notes")} />}</Field>
      {!owner &&
        (v.attachment_path ? (
          <FileChip
            path={v.attachment_path}
            name={v.attachment_name}
            onRemove={() => set({ attachment_path: "", attachment_name: "" })}
          />
        ) : (
          <Upload
            label="Attach a receipt"
            onDone={(u) => set({ attachment_path: u.path, attachment_name: u.name })}
          />
        ))}
      <Field
        label="Title"
        hint={v.title ? undefined : "Optional. The category name is used if this is empty."}
        error={save.err("title")}
      >
        {(p) => (
          <Input
            maxLength={120}
            placeholder={income ? "December salary" : "Weekly vegetables"}
            {...p}
            {...bind("title")}
          />
        )}
      </Field>
      {!owner && (
        <Segmented
          label="Group"
          value={v.scope}
          onChange={(scope) => set({ scope, family_member_id: "" })}
          options={[
            ["personal", "Personal"],
            ["family", "Family"],
          ]}
        />
      )}
      {v.scope === "family" && (
        <Field
          label="Family member"
          hint={
            members.length ? undefined : "Add people on the Family page to track them one by one."
          }
        >
          {(p) => (
            <Select {...p} {...bind("family_member_id")}>
              <option value="">Whole family</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      {!owner && v.scope === "family" && (
        <Toggle
          label="Keep private"
          hint="Hide this from people you gave family access."
          checked={v.is_private}
          onChange={(is_private) => set({ is_private })}
        />
      )}
      <FormFoot
        save={save}
        label={e?.id ? "Save changes" : income ? "Add income" : "Add expense"}
        onCancel={close}
      />
    </form>
  );
}
