"use client";

import { useRouter } from "next/navigation";
import { Field, Input, MoneyInput, Segmented, Select, Textarea } from "@/components/ui/fields";
import { saveFund, saveKhata, saveParty } from "@/lib/actions/khata";
import { accountOf } from "@/lib/finance/khata";
import { inr, round2 } from "@/lib/finance/money";
import { PAYMENT_METHODS } from "@/lib/finance/types";
import { FormFoot, nowTime, useApp, useForm, useSave, type DialogReq } from "./kit";
import { PartyPicker } from "./party";
import { FileChip, Upload } from "./upload";

type P<K extends DialogReq["kind"]> = { req: Extract<DialogReq, { kind: K }>; close: () => void };

export function KhataForm({ req, close }: P<"khata">) {
  const { shared } = useApp();
  const router = useRouter();
  const e = req.edit;
  const save = useSave(close);
  const s = shared.settings;
  const { v, set, bind } = useForm({
    person: req.person ?? "",
    direction: e?.direction ?? req.direction,
    amount: e ? String(e.amount) : req.amount ? String(req.amount) : "",
    mode: e?.mode ?? "cash",
    category_id: e?.category_id ?? "",
    payment_method: e?.payment_method ?? s.default_payment_method,
    entry_date: e?.entry_date ?? shared.today,
    entry_time: e ? (e.entry_time?.slice(0, 5) ?? "") : nowTime(),
    due_date: e?.due_date ?? "",
    notes: e?.notes ?? "",
    fund_id: e?.fund_id ?? "",
    attachment_path: e?.attachment_path ?? "",
    attachment_name: e?.attachment_name ?? "",
  });
  const gave = v.direction === "gave";
  const party = shared.parties.find((p) => p.name.toLowerCase() === v.person.trim().toLowerCase());
  const now = party ? accountOf(shared, party).balance : 0;
  const was = e ? (e.direction === "gave" ? e.amount : -e.amount) : 0;
  const after = round2(now - was + (gave ? 1 : -1) * (Number(v.amount) || 0));
  const cats = shared.categories.filter(
    (c) =>
      c.system_key !== "emi_loans" &&
      (v.mode !== "credit" || c.kind === (gave ? "income" : "expense")),
  );
  const left = (f: (typeof shared.funds)[number]) =>
    round2(
      f.received - f.spent + (e && e.fund_id === f.id && e.direction === "gave" ? e.amount : 0),
    );
  const funds = shared.funds.filter(
    (f) => f.id === v.fund_id || (!f.is_closed && (!gave || left(f) > 0)),
  );
  const says = (b: number) =>
    b > 0 ? `they owe you ${inr(b)}` : b < 0 ? `you owe them ${inr(-b)}` : "all settled";

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(
          (o) => saveKhata(e?.id ?? null, v, o),
          (d) => {
            if (!req.stay) router.push(`/khata/${d.party}`);
          },
        );
      }}
    >
      <Segmented
        label="Direction"
        value={v.direction}
        onChange={(direction) =>
          set({ direction, category_id: v.mode === "credit" ? "" : v.category_id, fund_id: "" })
        }
        options={[
          ["gave", "You gave"],
          ["got", "You got"],
        ]}
      />
      <Field label="Amount" error={save.err("amount")}>
        {(p) => <MoneyInput big autoFocus {...p} {...bind("amount")} />}
      </Field>
      {!e && !req.stay && (
        <Field label="Person or party" error={save.err("person")}>
          {(p) => <PartyPicker {...p} value={v.person} onChange={(person) => set({ person })} />}
        </Field>
      )}
      {v.person.trim() && Number(v.amount) > 0 && (
        <p aria-live="polite" className="num rounded-md bg-muted px-3 py-2 text-[13px]">
          After this, {says(after)}.
        </p>
      )}
      <Field
        label="What happened"
        hint={
          v.mode === "credit"
            ? `Counted as ${gave ? "income" : "spending"} now. Your cash changes only when it is paid.`
            : v.mode === "opening"
              ? "Changes only what is owed, not your cash."
              : "Changes your cash. Not counted as income or spending."
        }
      >
        {(p) => (
          <Select
            {...p}
            value={v.mode}
            onChange={(x) =>
              set({ mode: x.target.value as typeof v.mode, category_id: "", fund_id: "" })
            }
          >
            <option value="cash">Money changed hands</option>
            <option value="credit">
              {gave ? "I gave goods or work on credit" : "I took goods or a service on credit"}
            </option>
            <option value="opening">Old balance from before this app</option>
          </Select>
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date" error={save.err("entry_date")}>
          {(p) => <Input type="date" max={shared.today} {...p} {...bind("entry_date")} />}
        </Field>
        <Field label="Time">{(p) => <Input type="time" {...p} {...bind("entry_time")} />}</Field>
        {v.mode !== "opening" && (
          <Field label="Category" error={save.err("category_id")}>
            {(p) => (
              <Select {...p} {...bind("category_id")}>
                <option value="">{v.mode === "credit" ? "Choose one" : "None"}</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Mode of payment">
          {(p) => (
            <Select {...p} {...bind("payment_method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={gave ? "They should pay by" : "You should pay by"}
          hint="Optional. Turns on reminders."
          error={save.err("due_date")}
        >
          {(p) => <Input type="date" min={v.entry_date} {...p} {...bind("due_date")} />}
        </Field>
        {v.mode === "cash" && (funds.length > 0 || v.fund_id) && (
          <Field label={gave ? "Paid from fund" : "Keep in fund"}>
            {(p) => (
              <Select {...p} {...bind("fund_id")}>
                <option value="">General balance</option>
                {funds.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({inr(left(f))} left)
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </div>
      <Field label="Note">
        {(p) => (
          <Textarea maxLength={1000} placeholder="What it was for" {...p} {...bind("notes")} />
        )}
      </Field>
      {v.attachment_path ? (
        <FileChip
          path={v.attachment_path}
          name={v.attachment_name}
          onRemove={() => set({ attachment_path: "", attachment_name: "" })}
        />
      ) : (
        <Upload
          label="Attach a bill or receipt"
          onDone={(u) => set({ attachment_path: u.path, attachment_name: u.name })}
        />
      )}
      <FormFoot
        save={save}
        label={e ? "Save changes" : gave ? "Save: you gave" : "Save: you got"}
        onCancel={close}
      />
    </form>
  );
}

export function PartyForm({ req, close }: P<"party">) {
  const e = req.edit;
  const router = useRouter();
  const save = useSave(close);
  const { v, bind } = useForm({
    name: e?.name ?? "",
    phone: e?.phone ?? "",
    notes: e?.notes ?? "",
  });

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(
          () => saveParty(e?.id ?? null, v),
          (d) => {
            if (!e) router.push(`/khata/${d.id}`);
          },
        );
      }}
    >
      <Field label="Name" error={save.err("name")}>
        {(p) => <Input autoFocus maxLength={80} {...p} {...bind("name")} />}
      </Field>
      <Field
        label="Mobile number"
        hint="Optional. Used to open WhatsApp or SMS with the reminder ready."
        error={save.err("phone")}
      >
        {(p) => (
          <Input
            type="tel"
            inputMode="tel"
            autoComplete="off"
            placeholder="98765 43210"
            {...p}
            {...bind("phone")}
          />
        )}
      </Field>
      <Field label="Note">{(p) => <Input maxLength={500} {...p} {...bind("notes")} />}</Field>
      <FormFoot save={save} label={e ? "Save changes" : "Add person"} onCancel={close} />
    </form>
  );
}

export function FundForm({ req, close }: P<"fund">) {
  const e = req.edit;
  const save = useSave(close);
  const { v, bind } = useForm({ name: e?.name ?? "", notes: e?.notes ?? "" });

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        save.run(() => saveFund(e?.id ?? null, v));
      }}
    >
      <Field label="Fund name" error={save.err("name")}>
        {(p) => (
          <Input autoFocus maxLength={60} placeholder="Papa - Dec Fund" {...p} {...bind("name")} />
        )}
      </Field>
      <Field label="Note">{(p) => <Input maxLength={500} {...p} {...bind("notes")} />}</Field>
      {!e && (
        <p className="text-[13px] text-muted-foreground">
          Next, add the money as income and choose this fund.
        </p>
      )}
      <FormFoot save={save} label={e ? "Save changes" : "Add fund"} onCancel={close} />
    </form>
  );
}
