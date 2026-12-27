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
import { moveMoney, saveBudget, saveRecord } from "@/lib/actions/money";
import { formatMonth, monthStart } from "@/lib/finance/dates";
import { inr } from "@/lib/finance/money";
import { ASSET_KINDS, LIABILITY_KINDS } from "@/lib/finance/position";
import { PAYMENT_METHODS } from "@/lib/finance/types";
import { FormFoot, useApp, useForm, useSave, type DialogReq } from "./kit";

type P<K extends DialogReq["kind"]> = { req: Extract<DialogReq, { kind: K }>; close: () => void };
const n = (x?: number | null) => (x ? String(x) : "");

export const GOAL_KINDS: Record<string, string> = {
  emergency_fund: "Emergency fund",
  laptop: "New laptop",
  vehicle: "Vehicle",
  home: "Home",
  education: "Education",
  loan_closure: "Loan closure",
  personal: "Personal savings",
  custom: "Something else",
};

export function MemberForm({ req, close }: P<"member">) {
  const save = useSave(close);
  const { v, bind } = useForm({
    name: req.edit?.name ?? "",
    relation: req.edit?.relation ?? "Spouse",
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(() => saveRecord("family_members", req.edit?.id ?? null, v));
      }}
    >
      <Field label="Name" error={save.err("name")}>
        {(p) => <Input autoFocus maxLength={60} {...p} {...bind("name")} />}
      </Field>
      <Field label="Relation">
        {(p) => (
          <Select {...p} {...bind("relation")}>
            {[
              "Spouse",
              "Father",
              "Mother",
              "Son",
              "Daughter",
              "Brother",
              "Sister",
              "Grandparent",
              "Other",
            ].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        )}
      </Field>
      <FormFoot save={save} label={req.edit ? "Save changes" : "Add member"} onCancel={close} />
    </form>
  );
}

export function CategoryForm({ req, close }: P<"category">) {
  const e = req.edit;
  const save = useSave(close);
  const { v, set, bind } = useForm({
    name: e?.name ?? "",
    kind: e?.kind ?? req.type ?? "expense",
    icon: e?.icon ?? "circle",
    is_essential: e?.is_essential ?? false,
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(() => saveRecord("categories", e?.id ?? null, v));
      }}
    >
      {!e && (
        <Segmented
          label="Kind"
          value={v.kind}
          onChange={(kind) => set({ kind })}
          options={[
            ["expense", "Expense"],
            ["income", "Income"],
          ]}
        />
      )}
      <Field label="Name" error={save.err("name")}>
        {(p) => <Input autoFocus maxLength={40} {...p} {...bind("name")} />}
      </Field>
      <fieldset>
        <legend className="mb-1.5 text-[13px] font-medium">Icon</legend>
        <div className="grid grid-cols-8 gap-1.5 sm:grid-cols-10">
          {Object.entries(ICONS).map(([k, I]) => (
            <button
              key={k}
              type="button"
              aria-label={k.replace(/-/g, " ")}
              aria-pressed={v.icon === k}
              onClick={() => set({ icon: k })}
              className={cn(
                "grid aspect-square place-items-center rounded-md hover:bg-muted",
                v.icon === k && "bg-soft text-soft-foreground ring-2 ring-primary",
              )}
            >
              <I className="size-4" />
            </button>
          ))}
        </div>
      </fieldset>
      {v.kind === "expense" && (
        <Toggle
          label="Essential spending"
          hint="Essentials are protected when the advisor looks for savings, and they size your emergency fund."
          checked={v.is_essential}
          onChange={(is_essential) => set({ is_essential })}
        />
      )}
      <FormFoot save={save} label={e ? "Save changes" : "Add category"} onCancel={close} />
    </form>
  );
}

export function BudgetForm({ req, close }: P<"budget">) {
  const { shared } = useApp();
  const e = req.edit;
  const save = useSave(close);
  const month = req.month ?? e?.month ?? monthStart(shared.today);
  const { v, set, bind } = useForm({
    scope: e?.scope ?? "all",
    category_id: e?.category_id ?? "",
    amount: n(e?.amount),
    repeats: e?.repeats ?? true,
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(() => saveBudget({ ...v, month }));
      }}
    >
      <p className="text-sm text-muted-foreground">
        For {formatMonth(month)}
        {v.repeats ? " and every month after" : " only"}.
      </p>
      <Field label="What it covers">
        {(p) => (
          <Select {...p} disabled={!!e?.id} {...bind("category_id")}>
            <option value="">All spending</option>
            {shared.categories
              .filter((c) => c.kind === "expense")
              .map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
          </Select>
        )}
      </Field>
      {e?.id ? null : (
        <Segmented
          label="Group"
          value={v.scope}
          onChange={(scope) => set({ scope })}
          options={[
            ["all", "Everyone"],
            ["personal", "Personal"],
            ["family", "Family"],
          ]}
        />
      )}
      <Field label="Monthly limit" error={save.err("amount")}>
        {(p) => <MoneyInput big autoFocus {...p} {...bind("amount")} />}
      </Field>
      <Toggle
        label="Repeat every month"
        checked={v.repeats}
        onChange={(repeats) => set({ repeats })}
      />
      <FormFoot save={save} label={e?.id ? "Save changes" : "Set budget"} onCancel={close} />
    </form>
  );
}

export function GoalForm({ req, close }: P<"goal">) {
  const { shared } = useApp();
  const e = req.edit;
  const save = useSave(close);
  const { v, set, bind } = useForm({
    name: e?.name ?? "",
    kind: e?.kind ?? "emergency_fund",
    target_amount: n(e?.target_amount),
    initial_amount: n(e?.initial_amount),
    target_date: e?.target_date ?? "",
    monthly_contribution: n(e?.monthly_contribution),
    scope: e?.scope ?? "personal",
    description: e?.description ?? "",
  });

  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(() => saveRecord("savings_goals", e?.id ?? null, v));
      }}
    >
      <Field label="Goal type">
        {(p) => (
          <Select
            {...p}
            value={v.kind}
            onChange={(x) =>
              set({
                kind: x.target.value,
                name:
                  !v.name || Object.values(GOAL_KINDS).includes(v.name)
                    ? x.target.value === "custom"
                      ? ""
                      : GOAL_KINDS[x.target.value]
                    : v.name,
              })
            }
          >
            {Object.entries(GOAL_KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Name" error={save.err("name")}>
        {(p) => <Input maxLength={60} placeholder={GOAL_KINDS[v.kind]} {...p} {...bind("name")} />}
      </Field>
      <Field label="Target amount" error={save.err("target_amount")}>
        {(p) => <MoneyInput {...p} {...bind("target_amount")} />}
      </Field>
      <Field
        label="Already saved elsewhere"
        hint="Money that is not part of your cash balance here."
      >
        {(p) => <MoneyInput {...p} {...bind("initial_amount")} />}
      </Field>
      <Field label="Target date" error={save.err("target_date")}>
        {(p) => <Input type="date" min={shared.today} {...p} {...bind("target_date")} />}
      </Field>
      <Field label="Planned monthly saving">
        {(p) => <MoneyInput {...p} {...bind("monthly_contribution")} />}
      </Field>
      <Segmented
        className="sm:col-span-2"
        label="Group"
        value={v.scope}
        onChange={(scope) => set({ scope })}
        options={[
          ["personal", "Personal"],
          ["family", "Family"],
        ]}
      />
      <Field label="Description" className="sm:col-span-2">
        {(p) => <Textarea maxLength={500} {...p} {...bind("description")} />}
      </Field>
      <div className="sm:col-span-2">
        <FormFoot save={save} label={e ? "Save changes" : "Add goal"} onCancel={close} />
      </div>
    </form>
  );
}

export function WorthForm({ req, close }: P<"asset"> | P<"liability">) {
  const { shared } = useApp();
  const a = req.kind === "asset";
  const e = req.edit;
  const save = useSave(close);
  const val = a ? "value" : "amount";
  const { v, bind } = useForm({
    name: e?.name ?? "",
    kind: e?.kind ?? (a ? "bank_savings" : "credit_card"),
    [val]: e ? String((e as unknown as Record<string, number>)[val]) : "",
    as_of: e?.as_of ?? shared.today,
    notes: e?.notes ?? "",
  } as Record<string, string>);

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(() => saveRecord(a ? "assets" : "liabilities", e?.id ?? null, v));
      }}
    >
      <p className="rounded-md bg-muted px-3 py-2 text-[13px] text-muted-foreground">
        {a
          ? "Do not add your cash balance, savings goals or money you lent. Those are counted already."
          : "Do not add loans from the Loans page. Those are counted already."}
      </p>
      <Field label="Name" error={save.err("name")}>
        {(p) => (
          <Input
            autoFocus
            maxLength={80}
            placeholder={a ? "Fixed deposit" : "HDFC credit card"}
            {...p}
            {...bind("name")}
          />
        )}
      </Field>
      <Field label="Type">
        {(p) => (
          <Select {...p} {...bind("kind")}>
            {Object.entries(a ? ASSET_KINDS : LIABILITY_KINDS).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={a ? "Current value" : "Amount owed"} error={save.err(val)}>
          {(p) => <MoneyInput {...p} {...bind(val)} />}
        </Field>
        <Field label={a ? "Owned since" : "Owed since"} error={save.err("as_of")}>
          {(p) => <Input type="date" max={shared.today} {...p} {...bind("as_of")} />}
        </Field>
      </div>
      <Field label="Notes">{(p) => <Input maxLength={500} {...p} {...bind("notes")} />}</Field>
      <FormFoot
        save={save}
        label={e ? "Save changes" : a ? "Add asset" : "Add liability"}
        onCancel={close}
      />
    </form>
  );
}

export function ScheduledForm({ req, close }: P<"scheduled">) {
  const { shared } = useApp();
  const e = req.edit;
  const save = useSave(close);
  const s = shared.settings;
  const { v, set, bind } = useForm({
    title: e?.title ?? "",
    amount: n(e?.amount),
    type: e?.type ?? "expense",
    category_id: e?.category_id ?? "",
    payment_method: e?.payment_method ?? s.default_payment_method,
    scope: e?.scope ?? s.default_scope,
    family_member_id: e?.family_member_id ?? "",
    frequency: e?.frequency ?? "monthly",
    next_date: e?.next_date ?? shared.today,
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(() => saveRecord("scheduled_transactions", e?.id ?? null, v));
      }}
    >
      <Segmented
        label="Type"
        value={v.type}
        onChange={(type) => set({ type, category_id: "" })}
        options={[
          ["expense", "Expense"],
          ["income", "Income"],
        ]}
      />
      <Field label="Title" error={save.err("title")}>
        {(p) => (
          <Input
            autoFocus
            maxLength={80}
            placeholder={v.type === "expense" ? "House rent" : "Salary"}
            {...p}
            {...bind("title")}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount" error={save.err("amount")}>
          {(p) => <MoneyInput {...p} {...bind("amount")} />}
        </Field>
        <Field label="Next date" error={save.err("next_date")}>
          {(p) => <Input type="date" {...p} {...bind("next_date")} />}
        </Field>
        <Field label="Repeats">
          {(p) => (
            <Select {...p} {...bind("frequency")}>
              <option value="once">Once</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="quarterly">Quarterly</option>
              <option value="yearly">Yearly</option>
            </Select>
          )}
        </Field>
        <Field label="Category" error={save.err("category_id")}>
          {(p) => (
            <Select {...p} {...bind("category_id")}>
              <option value="">None</option>
              {shared.categories
                .filter((c) => c.kind === v.type && !(c.system_key === "emi_loans"))
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </Select>
          )}
        </Field>
        <Field label="Paid with">
          {(p) => (
            <Select {...p} {...bind("payment_method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Group">
          {(p) => (
            <Select {...p} {...bind("scope")}>
              <option value="personal">Personal</option>
              <option value="family">Family</option>
            </Select>
          )}
        </Field>
      </div>
      <p className="text-[13px] text-muted-foreground">
        Nothing is recorded until you mark it as paid.
      </p>
      <FormFoot save={save} label={e ? "Save changes" : "Add to schedule"} onCancel={close} />
    </form>
  );
}

const MOVE = {
  saving_in: [
    "Amount to save",
    "Moves money from cash into this goal. Your net worth stays the same.",
    "Move to goal",
  ],
  saving_out: ["Amount to withdraw", "Moves money from this goal back into cash.", "Withdraw"],
  asset_buy: ["Amount to add", "Moves cash into this asset.", "Add to asset"],
  asset_sell: ["Amount received", "Moves value from this asset back into cash.", "Move to cash"],
  liability_pay: ["Amount paid", "Uses cash to reduce this debt.", "Record payment"],
} as const;

export function MoveForm({ req, close }: P<"move">) {
  const { shared } = useApp();
  const save = useSave(close);
  const [label, hint, cta] = MOVE[req.move];
  const { v, bind } = useForm({
    amount: "",
    txn_date: shared.today,
    payment_method: "Bank Transfer",
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.run((o) => moveMoney(req.move, req.id, v, o.requestId));
      }}
    >
      <p className="text-sm text-muted-foreground">{hint}</p>
      <Field
        label={label}
        hint={req.max != null ? `Up to ${inr(req.max)}` : undefined}
        error={save.err("amount")}
      >
        {(p) => <MoneyInput big autoFocus {...p} {...bind("amount")} />}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={save.err("txn_date")}>
          {(p) => <Input type="date" max={shared.today} {...p} {...bind("txn_date")} />}
        </Field>
        <Field label="Method">
          {(p) => (
            <Select {...p} {...bind("payment_method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <FormFoot save={save} label={cta} onCancel={close} />
    </form>
  );
}
