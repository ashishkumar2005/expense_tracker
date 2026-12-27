"use client";

import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { changePassword, changeUsername, deleteAccount, newRecoveryCode } from "@/lib/actions/auth";
import { endSession, saveDisplayName, saveSettings } from "@/lib/actions/money";
import { PAYMENT_METHODS, type Settings } from "@/lib/finance/types";
import { PasswordInput, RecoveryCode } from "./auth";
import { Button } from "./ui/button";
import { Badge } from "./ui/bits";
import { Dialog } from "./ui/dialog";
import { Field, Input, Segmented, Select, Toggle } from "./ui/fields";
import { FormFoot, useAct, useForm, useSave } from "./forms/kit";
import { toast } from "sonner";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function ProfileForm({ name }: { name: string }) {
  const save = useSave();
  const { v, bind } = useForm({ name });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.run(() => saveDisplayName(v.name));
      }}
    >
      <Field label="Your name" hint="Shown on receipts and to family you share with">
        {(p) => <Input maxLength={60} {...p} {...bind("name")} />}
      </Field>
      <FormFoot save={save} label="Save name" />
    </form>
  );
}

export function FinancialForm({ s }: { s: Settings }) {
  const save = useSave();
  const { v, bind, set } = useForm({
    opening_balance: String(s.opening_balance),
    financial_year_start: String(s.financial_year_start),
    default_payment_method: s.default_payment_method,
    default_scope: s.default_scope,
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.run(() => saveSettings(v));
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Opening cash and bank balance"
          hint="What you had before your first entry here. Use a minus sign if overdrawn."
          error={save.err("opening_balance")}
        >
          {(p) => <Input inputMode="decimal" className="num" {...p} {...bind("opening_balance")} />}
        </Field>
        <Field label="Default currency" hint="All amounts use Indian number formatting">
          {(p) => <Input {...p} value="Indian Rupee (₹ INR)" readOnly />}
        </Field>
        <Field label="Financial year starts in">
          {(p) => (
            <Select {...p} {...bind("financial_year_start")}>
              {MONTHS.map((m, i) => (
                <option key={m} value={i + 1}>
                  {m}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Usual payment method">
          {(p) => (
            <Select {...p} {...bind("default_payment_method")}>
              {PAYMENT_METHODS.map((m) => (
                <option key={m}>{m}</option>
              ))}
            </Select>
          )}
        </Field>
        <Segmented
          className="sm:col-span-2"
          label="New entries are"
          value={v.default_scope}
          onChange={(default_scope) => set({ default_scope })}
          options={[
            ["personal", "Personal by default"],
            ["family", "Family by default"],
          ]}
        />
      </div>
      <FormFoot save={save} label="Save financial settings" />
    </form>
  );
}

export function ThemePicker() {
  const { theme, setTheme } = useTheme();
  const [on, setOn] = useState(false);
  useEffect(() => setOn(true), []);

  return (
    <Segmented
      label="Theme"
      value={(on ? theme : "light") as string}
      onChange={setTheme}
      options={[
        ["light", "Light"],
        ["dark", "Dark"],
        ["system", "Match device"],
      ]}
    />
  );
}

export function AlertsForm({ s }: { s: Settings }) {
  const { act, pending } = useAct();
  const [days, setDays] = useState(String(s.emi_reminder_days));
  const t = (k: keyof Settings, label: string, hint: string) => (
    <Toggle
      label={label}
      hint={hint}
      disabled={pending}
      checked={s[k] as boolean}
      onChange={(x) => act(() => saveSettings({ [k]: x }))}
    />
  );

  return (
    <div className="space-y-2">
      {t("emi_reminders", "EMI and loan reminders", "Upcoming, due and overdue repayments")}
      {s.emi_reminders && (
        <form
          className="flex items-end gap-2 pb-2"
          onSubmit={(e) => {
            e.preventDefault();
            act(() => saveSettings({ emi_reminder_days: days }));
          }}
        >
          <Field label="Remind me this many days before">
            {(p) => (
              <Input
                inputMode="numeric"
                className="w-24"
                {...p}
                value={days}
                onChange={(e) => setDays(e.target.value)}
              />
            )}
          </Field>
          <Button type="submit" variant="outline" disabled={pending}>
            Save
          </Button>
        </form>
      )}
      {t("budget_alerts", "Budget alerts", "At 75%, 90% and 100%")}
      {t("savings_alerts", "Savings milestones", "At 25%, 50%, 75% and 100% of a goal")}
      {t("scheduled_alerts", "Scheduled payments", "Three days before they are due")}
      {t("health_alerts", "Financial health changes", "When your score moves by 5 or more")}
    </div>
  );
}

export function AiToggle({ s, host }: { s: Settings; host: string | null }) {
  const { act, pending } = useAct();

  return (
    <Toggle
      label="AI-written answers"
      disabled={pending || (!host && !s.ai_consent)}
      checked={s.ai_consent}
      onChange={(ai_consent) => act(() => saveSettings({ ai_consent }))}
      hint={
        host
          ? `Sends your question and a summary of totals, loan terms and goals to ${host}. Individual transactions, notes and documents are never sent.`
          : "No AI service is connected on this server. The advisor answers from your records without one."
      }
    />
  );
}

export function PasswordForm() {
  const save = useSave();
  const { v, set, bind } = useForm({ current: "", password: "", confirm: "" });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(
          () => changePassword(v),
          () => {
            set({ current: "", password: "", confirm: "" });
            toast.success("Password changed. Other devices were signed out.");
          },
        );
      }}
    >
      <Field label="Current password" error={save.err("current")}>
        {(p) => <PasswordInput autoComplete="current-password" {...p} {...bind("current")} />}
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="New password" error={save.err("password")}>
          {(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("password")} />}
        </Field>
        <Field label="Confirm new password" error={save.err("confirm")}>
          {(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("confirm")} />}
        </Field>
      </div>
      <FormFoot save={save} label="Change password" />
    </form>
  );
}

export function UsernameButton({ username }: { username: string }) {
  const [open, setOpen] = useState(false);
  const save = useSave(() => setOpen(false));
  const { v, bind } = useForm({ username, password: "" });

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        Change username
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Change username"
        description="You will use the new username the next time you log in."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(
              () => changeUsername(v),
              () => {
                toast.success("Username changed");
                setTimeout(() => window.location.reload(), 600);
              },
            );
          }}
        >
          <Field label="New username" error={save.err("username")}>
            {(p) => <Input autoCapitalize="none" {...p} {...bind("username")} />}
          </Field>
          <Field label="Your password" error={save.err("password")}>
            {(p) => <PasswordInput autoComplete="current-password" {...p} {...bind("password")} />}
          </Field>
          <FormFoot save={save} label="Change username" onCancel={() => setOpen(false)} />
        </form>
      </Dialog>
    </>
  );
}

export function RecoveryButton() {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const save = useSave();
  const { v, set, bind } = useForm({ password: "" });
  const close = () => {
    setOpen(false);
    setCode("");
    set({ password: "" });
  };

  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Create a new recovery code
      </Button>
      <Dialog open={open} onOpenChange={(o) => (o ? setOpen(true) : close())} title="Recovery code">
        {code ? (
          <RecoveryCode code={code} cta="Done" onDone={close} />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              save.run(
                () => newRecoveryCode(v),
                (d) => setCode(d.code),
              );
            }}
          >
            <p className="mb-4 text-sm text-muted-foreground">
              Your old code stops working as soon as a new one is created.
            </p>
            <Field label="Your password" error={save.err("password")}>
              {(p) => (
                <PasswordInput autoComplete="current-password" {...p} {...bind("password")} />
              )}
            </Field>
            <FormFoot save={save} label="Create code" onCancel={close} />
          </form>
        )}
      </Dialog>
    </>
  );
}

export function SessionList({
  items,
}: {
  items: { id: string; device: string; seen: string; current: boolean }[];
}) {
  const { act, pending } = useAct();

  return (
    <ul className="divide-y rounded-lg border">
      {items.map((s) => (
        <li key={s.id} className="flex items-center gap-3 px-4 py-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">{s.device}</p>
            <p className="text-xs text-muted-foreground">Active {s.seen}</p>
          </div>
          {s.current ? (
            <Badge tone="good">This device</Badge>
          ) : (
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => act(() => endSession(s.id))}
            >
              Sign out
            </Button>
          )}
        </li>
      ))}
    </ul>
  );
}

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const save = useSave();
  const { v, bind } = useForm({ password: "", word: "" });

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Delete your account?"
        description="Every transaction, loan, goal, document and report is erased for good. Download a backup first if you may need it."
      >
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save.run(
              () => deleteAccount(v),
              () => window.location.assign("/login"),
            );
          }}
        >
          <Field label="Type DELETE to confirm">
            {(p) => <Input autoComplete="off" {...p} {...bind("word")} />}
          </Field>
          <Field label="Your password" error={save.err("password")}>
            {(p) => <PasswordInput autoComplete="current-password" {...p} {...bind("password")} />}
          </Field>
          {save.error && !save.error.field && (
            <p role="alert" className="text-sm text-negative">
              {save.error.text}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              Keep my account
            </Button>
            <Button type="submit" variant="danger" disabled={v.word !== "DELETE" || save.pending}>
              {save.pending ? "Deleting…" : "Delete everything"}
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
