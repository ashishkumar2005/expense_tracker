"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, Copy, Download, Eye, EyeOff } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { recoverAccount, signIn, signUp } from "@/lib/actions/auth";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/fields";
import { useForm, useSave } from "./forms/kit";

export function PasswordInput(p: React.ComponentProps<"input">) {
  const [show, setShow] = useState(false);

  return (
    <div className="relative">
      <Input {...p} type={show ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground"
      >
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
}

export function RecoveryCode({
  code,
  username,
  onDone,
  cta,
}: {
  code: string;
  username?: string;
  onDone: () => void;
  cta: string;
}) {
  const [copied, setCopied] = useState(false);
  const [ok, setOk] = useState(false);
  const file = () => {
    const u = URL.createObjectURL(
      new Blob([
        `${APP_NAME} recovery code\n${username ? `Username: ${username}\n` : ""}Code: ${code}\n\nKeep this private. Anyone with it can reset your password.\n`,
      ]),
    );
    const a = document.createElement("a");
    a.href = u;
    a.download = "smart-finance-recovery-code.txt";
    a.click();
    URL.revokeObjectURL(u);
  };

  return (
    <div>
      <h1 className="text-2xl font-semibold">Save your recovery code</h1>
      <p className="mt-1.5 text-sm text-muted-foreground">
        There is no email or phone on your account, so this code is the only way back in if you
        forget your password. It is shown once.
      </p>
      <p
        data-testid="recovery-code"
        className="num my-5 select-all rounded-lg border bg-card px-4 py-4 text-center font-mono text-lg font-semibold tracking-wide"
      >
        {code}
      </p>
      <div className="flex gap-2">
        <Button
          variant="outline"
          className="flex-1"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(code);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check /> : <Copy />}
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button variant="outline" className="flex-1" onClick={file}>
          <Download />
          Download
        </Button>
      </div>
      <label className="my-5 flex items-center gap-2.5 text-sm">
        <input
          type="checkbox"
          checked={ok}
          onChange={(e) => setOk(e.target.checked)}
          className="size-4 accent-primary"
        />
        I have saved this code somewhere safe
      </label>
      <Button className="w-full" disabled={!ok} onClick={onDone}>
        {cta}
      </Button>
    </div>
  );
}

const go = (to: string) => window.location.assign(to);

const Err = ({ save }: { save: ReturnType<typeof useSave> }) =>
  save.error && !save.error.field ? (
    <p role="alert" className="rounded-md bg-negative-soft px-3 py-2 text-sm text-negative">
      {save.error.text}
    </p>
  ) : null;

export function LoginForm() {
  const save = useSave();
  const { v, set, bind } = useForm({ username: "", password: "", remember: true });

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(
          () => signIn(v),
          () => go("/dashboard"),
        );
      }}
    >
      <div className="pb-2">
        <h1 className="text-2xl font-semibold">Welcome back</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Log in with your username and password.
        </p>
      </div>
      <Field label="Username">
        {(p) => (
          <Input
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            {...p}
            {...bind("username")}
          />
        )}
      </Field>
      <Field label="Password">
        {(p) => <PasswordInput autoComplete="current-password" {...p} {...bind("password")} />}
      </Field>
      <div className="flex items-center justify-between text-sm">
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={v.remember}
            onChange={(e) => set({ remember: e.target.checked })}
            className="size-4 accent-primary"
          />
          Remember me
        </label>
        <Link href="/recover" className="font-medium text-primary hover:underline">
          Forgot password?
        </Link>
      </div>
      <Err save={save} />
      <Button type="submit" className="w-full" disabled={save.pending}>
        {save.pending ? "Logging in…" : "Log in"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        New here?{" "}
        <Link href="/signup" className="font-medium text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export function SignupForm() {
  const save = useSave();
  const { v, bind } = useForm({ username: "", password: "", confirm: "" });
  const [code, setCode] = useState("");
  if (code)
    return (
      <RecoveryCode
        code={code}
        username={v.username}
        cta="Continue to dashboard"
        onDone={() => go("/dashboard")}
      />
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(
          () => signUp(v),
          (d) => setCode(d.code),
        );
      }}
    >
      <div>
        <h1 className="text-2xl font-semibold">Create your account</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A username and password are all you need.
        </p>
      </div>
      <Field
        label="Username"
        hint="3 to 24 letters, numbers or underscores"
        error={save.err("username")}
      >
        {(p) => (
          <Input
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            {...p}
            {...bind("username")}
          />
        )}
      </Field>
      <Field
        label="Password"
        hint="At least 8 characters, with a letter and a number"
        error={save.err("password")}
      >
        {(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("password")} />}
      </Field>
      <Field label="Confirm password" error={save.err("confirm")}>
        {(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("confirm")} />}
      </Field>
      <Err save={save} />
      <Button type="submit" className="w-full" disabled={save.pending}>
        {save.pending ? "Creating account…" : "Create account"}
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        Already registered?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Log in
        </Link>
      </p>
    </form>
  );
}

export function RecoverForm() {
  const save = useSave();
  const { v, bind } = useForm({ username: "", code: "", password: "", confirm: "" });
  const [code, setCode] = useState("");
  if (code)
    return (
      <RecoveryCode
        code={code}
        username={v.username}
        cta="Go to log in"
        onDone={() => go("/login")}
      />
    );

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.run(
          () => recoverAccount(v),
          (d) => setCode(d.code),
        );
      }}
    >
      <div>
        <h1 className="text-2xl font-semibold">Reset your password</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Use the recovery code you saved when you signed up. You will be logged out on every
          device.
        </p>
      </div>
      <Field label="Username">
        {(p) => (
          <Input
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            {...p}
            {...bind("username")}
          />
        )}
      </Field>
      <Field label="Recovery code">
        {(p) => (
          <Input
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            className="font-mono"
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
            {...p}
            {...bind("code")}
          />
        )}
      </Field>
      <Field label="New password" error={save.err("password")}>
        {(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("password")} />}
      </Field>
      <Field label="Confirm new password" error={save.err("confirm")}>
        {(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("confirm")} />}
      </Field>
      <Err save={save} />
      <Button type="submit" className="w-full" disabled={save.pending}>
        {save.pending ? "Resetting…" : "Reset password"}
      </Button>
      <p className="text-center text-sm">
        <Link href="/login" className="font-medium text-primary hover:underline">
          Back to log in
        </Link>
      </p>
    </form>
  );
}
