"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, Copy, Download, Eye, EyeOff } from "lucide-react";
import { APP_NAME } from "@/lib/config";
import { recoverAccount, requestResetCode, requestSignupCode, resetWithEmail, signIn, signUp } from "@/lib/actions/auth";
import { Button } from "./ui/button";
import { Field, Input } from "./ui/fields";
import { useForm, useSave } from "./forms/kit";

export function PasswordInput(p: React.ComponentProps<"input">) {
  const [show, setShow] = useState(false);
  return <div className="relative"><Input {...p} type={show ? "text" : "password"} className="pr-11" /><button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute inset-y-0 right-0 grid w-10 place-items-center text-muted-foreground">{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button></div>;
}
export function RecoveryCode({ code, username, onDone, cta }: { code: string; username?: string; onDone: () => void; cta: string }) {
  const [copied, setCopied] = useState(false), [ok, setOk] = useState(false);
  const file = () => { const u = URL.createObjectURL(new Blob([`${APP_NAME} recovery code\n${username ? `Username: ${username}\n` : ""}Code: ${code}\n\nKeep this private. Anyone with it can reset your password.\n`])); const a = document.createElement("a"); a.href = u; a.download = "smart-finance-recovery-code.txt"; a.click(); URL.revokeObjectURL(u); };
  return <div><h1 className="text-xl font-semibold">Save your recovery code</h1><p className="mt-1.5 text-sm text-muted-foreground">If you forget your password, this code gets you back in even when you cannot open your email. It is shown once.</p>
    <p data-testid="recovery-code" className="num my-5 select-all rounded-lg border bg-card px-4 py-4 text-center font-mono text-lg font-semibold tracking-wide">{code}</p>
    <div className="flex gap-2"><Button variant="outline" className="flex-1" onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied(true); } catch { setCopied(false); } }}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button><Button variant="outline" className="flex-1" onClick={file}><Download />Download</Button></div>
    <label className="my-5 flex items-center gap-2.5 text-sm"><input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} className="size-4 accent-primary" />I have saved this code somewhere safe</label>
    <Button className="w-full" disabled={!ok} onClick={onDone}>{cta}</Button></div>;
}
const go = (to: string) => window.location.assign(to);
const Err = ({ save }: { save: ReturnType<typeof useSave> }) => save.error && !save.error.field ? <p role="alert" className="rounded-md bg-negative-soft px-3 py-2 text-sm text-negative">{save.error.text}</p> : null;

export function LoginForm() {
  const save = useSave(), { v, set, bind } = useForm({ username: "", password: "", remember: true });
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.run(() => signIn(v), () => go("/dashboard")); }}>
    <h1 className="text-xl font-semibold">Log in</h1>
    <Field label="Username">{(p) => <Input autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} {...p} {...bind("username")} />}</Field>
    <Field label="Password">{(p) => <PasswordInput autoComplete="current-password" {...p} {...bind("password")} />}</Field>
    <div className="flex items-center justify-between text-sm"><label className="flex items-center gap-2"><input type="checkbox" checked={v.remember} onChange={(e) => set({ remember: e.target.checked })} className="size-4 accent-primary" />Remember me</label><Link href="/recover" className="font-medium text-primary hover:underline">Forgot password?</Link></div>
    <Err save={save} /><Button type="submit" className="w-full" disabled={save.pending}>{save.pending ? "Logging in…" : "Log in"}</Button>
    <p className="text-center text-sm text-muted-foreground">New here? <Link href="/signup" className="font-medium text-primary hover:underline">Create an account</Link></p></form>;
}
/** The six-digit box with a resend button that unlocks after a minute. */
export function CodeField({ email, value, onChange, error, resend, recent, disabled }: { email: string; value: string; onChange: (v: string) => void; error: string | null; resend: () => void; recent: boolean; disabled: boolean }) {
  const [left, setLeft] = useState(60);
  useEffect(() => { if (left <= 0) return; const t = setTimeout(() => setLeft(left - 1), 1000); return () => clearTimeout(t); }, [left]);
  return <div className="space-y-4"><p className="text-sm text-muted-foreground">{recent ? "A code was sent less than a minute ago to " : "Enter the 6-digit code sent to "}<b className="break-all font-medium text-foreground">{email}</b>. It works for 10 minutes. Not there? Check Spam.</p>
    <Field label="6-digit code" error={error}>{(p) => <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} className="num h-12 text-center text-xl font-semibold tracking-[0.4em]" {...p} value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 6))} />}</Field>
    <Button variant="ghost" size="sm" disabled={left > 0 || disabled} onClick={() => { setLeft(60); resend(); }}>{left > 0 ? `Send a new code in ${left}s` : "Send a new code"}</Button></div>;
}
export function SignupForm() {
  const send = useSave(), save = useSave(), { v, set, bind } = useForm({ username: "", email: "", password: "", confirm: "", otp: "" });
  const [step, setStep] = useState<"details" | "code">("details"), [recent, setRecent] = useState(false), [code, setCode] = useState("");
  const request = () => send.run(() => requestSignupCode(v), (d) => { setRecent(!d.sent); set({ otp: "" }); save.clear(); setStep("code"); });
  // A name taken while the code was on its way sends the person back to fix it.
  const err = (f: string) => send.err(f) ?? save.err(f);
  if (code) return <RecoveryCode code={code} username={v.username} cta="Continue to dashboard" onDone={() => go("/dashboard")} />;
  if (step === "code" && !["username", "email", "password", "confirm"].includes(save.error?.field ?? "")) return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.run(() => signUp(v), (d) => setCode(d.code)); }}>
    <h1 className="text-xl font-semibold">Check your email</h1>
    <CodeField email={v.email.trim()} value={v.otp} onChange={(otp) => set({ otp })} error={save.err("otp")} resend={request} recent={recent} disabled={send.pending} />
    <Err save={send} /><Err save={save} /><Button type="submit" className="w-full" disabled={save.pending || v.otp.length !== 6}>{save.pending ? "Creating account…" : "Create account"}</Button>
    <Button variant="ghost" className="w-full" onClick={() => { save.clear(); setStep("details"); }}>Change my details</Button></form>;
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); request(); }}>
    <div><h1 className="text-xl font-semibold">Create your account</h1><p className="mt-1 text-sm text-muted-foreground">We will email you a code to confirm your address.</p></div>
    <Field label="Username" hint="3 to 24 letters, numbers or underscores" error={err("username")}>{(p) => <Input autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} {...p} {...bind("username")} />}</Field>
    <Field label="Email" hint="For confirming your account and resetting your password" error={err("email")}>{(p) => <Input type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} {...p} {...bind("email")} />}</Field>
    <Field label="Password" hint="At least 8 characters, with a letter and a number" error={err("password")}>{(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("password")} />}</Field>
    <Field label="Confirm password" error={err("confirm")}>{(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("confirm")} />}</Field>
    <Err save={send} /><Button type="submit" className="w-full" disabled={send.pending}>{send.pending ? "Sending code…" : "Send code"}</Button>
    <p className="text-center text-sm text-muted-foreground">Already registered? <Link href="/login" className="font-medium text-primary hover:underline">Log in</Link></p></form>;
}
const NewPassword = ({ bind, save }: { bind: (k: "password" | "confirm") => object; save: ReturnType<typeof useSave> }) => <><Field label="New password" error={save.err("password")}>{(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("password")} />}</Field>
  <Field label="Confirm new password" error={save.err("confirm")}>{(p) => <PasswordInput autoComplete="new-password" {...p} {...bind("confirm")} />}</Field></>;
const Back = () => <p className="text-center text-sm"><Link href="/login" className="font-medium text-primary hover:underline">Back to log in</Link></p>;
export function RecoverForm() {
  const [byCode, setByCode] = useState(false);
  return byCode ? <RecoverByCode onSwitch={() => setByCode(false)} /> : <RecoverByEmail onSwitch={() => setByCode(true)} />;
}
function RecoverByEmail({ onSwitch }: { onSwitch: () => void }) {
  const send = useSave(), save = useSave(), { v, set, bind } = useForm({ email: "", otp: "", password: "", confirm: "" }), [step, setStep] = useState<"email" | "code">("email"), [recent, setRecent] = useState(false), [name, setName] = useState("");
  const request = () => send.run(() => requestResetCode(v), (d) => { setRecent(!d.sent); set({ otp: "" }); save.clear(); setStep("code"); });
  if (name) return <div className="space-y-4"><h1 className="text-xl font-semibold">Password changed</h1><p className="text-sm text-muted-foreground">You were logged out on every device. Log in as <b className="font-medium text-foreground">{name}</b> with your new password.</p><Button className="w-full" onClick={() => go("/login")}>Go to log in</Button></div>;
  if (step === "code") return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.run(() => resetWithEmail(v), (d) => setName(d.username)); }}>
    <div><h1 className="text-xl font-semibold">Choose a new password</h1><p className="mt-1 text-sm text-muted-foreground">If this address has an account, a code is on its way.</p></div>
    <CodeField email={v.email.trim()} value={v.otp} onChange={(otp) => set({ otp })} error={save.err("otp")} resend={request} recent={recent} disabled={send.pending} />
    <NewPassword bind={bind} save={save} /><Err save={send} /><Err save={save} /><Button type="submit" className="w-full" disabled={save.pending || v.otp.length !== 6}>{save.pending ? "Resetting…" : "Reset password"}</Button>
    <Button variant="ghost" className="w-full" onClick={() => setStep("email")}>Use a different email</Button></form>;
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); request(); }}>
    <div><h1 className="text-xl font-semibold">Reset your password</h1><p className="mt-1 text-sm text-muted-foreground">We will email a code to the address on your account.</p></div>
    <Field label="Email" error={send.err("email")}>{(p) => <Input autoFocus type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} {...p} {...bind("email")} />}</Field>
    <Err save={send} /><Button type="submit" className="w-full" disabled={send.pending}>{send.pending ? "Sending code…" : "Send code"}</Button>
    <Button variant="ghost" className="w-full" onClick={onSwitch}>Use my recovery code instead</Button><Back /></form>;
}
function RecoverByCode({ onSwitch }: { onSwitch: () => void }) {
  const save = useSave(), { v, bind } = useForm({ username: "", code: "", password: "", confirm: "" }), [code, setCode] = useState("");
  if (code) return <RecoveryCode code={code} username={v.username} cta="Go to log in" onDone={() => go("/login")} />;
  return <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.run(() => recoverAccount(v), (d) => setCode(d.code)); }}>
    <div><h1 className="text-xl font-semibold">Reset your password</h1><p className="mt-1 text-sm text-muted-foreground">Use the recovery code you saved when you signed up. You will be logged out on every device.</p></div>
    <Field label="Username">{(p) => <Input autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false} {...p} {...bind("username")} />}</Field>
    <Field label="Recovery code">{(p) => <Input autoComplete="off" autoCapitalize="characters" spellCheck={false} className="font-mono" placeholder="XXXXX-XXXXX-XXXXX-XXXXX" {...p} {...bind("code")} />}</Field>
    <NewPassword bind={bind} save={save} /><Err save={save} /><Button type="submit" className="w-full" disabled={save.pending}>{save.pending ? "Resetting…" : "Reset password"}</Button>
    <Button variant="ghost" className="w-full" onClick={onSwitch}>Email me a code instead</Button><Back /></form>;
}
