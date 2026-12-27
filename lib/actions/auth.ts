"use server";
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { env, identityFor } from "@/lib/env";
import { mailConfigured, sendMail } from "@/lib/mail";
import { email as emailRule, password as passwordRule, username as usernameRule } from "@/lib/schemas";
import { REMEMBER } from "@/lib/supabase/cookies";
import { adminClient, probeClient, requireUser, userClient } from "@/lib/supabase/server";
import { fail, parse, type Result } from "./core";

const hash = (code: string) => createHash("sha256").update(code.toUpperCase().replace(/[^A-Z2-9]/g, "")).digest("hex");
/** 100 random bits, written without look-alike characters. Only its hash is stored. */
function newCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = randomBytes(20);
  return Array.from(b, (x) => abc[x & 31]).join("").replace(/(.{5})(?=.)/g, "$1-");
}
const ip = async () => ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
async function limited(key: string, max: number, seconds: number) {
  const { data, error } = await adminClient().rpc("hit_rate_limit", { p_key: key, p_max: max, p_seconds: seconds });
  if (error) {
    console.error("[rate limit]", error.message);
    // A missing rate-limit function is a setup error, not a reason to reject all requests. Any other failure still blocks, so guessing stays limited.
    return error.code !== "PGRST202";
  }
  return data === false;
}
async function setRemember(on: boolean) {
  (await cookies()).set(REMEMBER, on ? "1" : "0", { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_HTTP_COOKIES, ...(on ? { maxAge: 34560000 } : {}) });
}
async function passwordIsRight(username: string, password: string) {
  const c = probeClient(), { data } = await c.auth.signInWithPassword({ email: identityFor(username), password });
  if (data.session) await c.auth.signOut({ scope: "local" });
  return !!data.session;
}

// ---------------------------------------------------------------- email codes
type Purpose = "signup" | "reset" | "change";
const MINUTES = 10, BAD_CODE = "That code is not right or has expired. Check it, or ask for a new one.";
const NO_MAIL = "Email is not set up on this server yet. Add the SMTP settings to .env.local and restart the app.";
const NO_TABLE = "One database update is needed. In Supabase, open SQL Editor and run 0003_email_otp.sql from the supabase/migrations folder.";
/** Keyed, so a leaked table cannot be searched for the six digits. `owner` ties a change-of-address code to one account. */
const codeHash = (purpose: Purpose, email: string, owner: string, code: string) => createHmac("sha256", env.serviceKey).update([purpose, email, owner, code].join("|")).digest("hex");
const missing = (e: { code?: string } | null) => ["PGRST205", "PGRST202", "42P01", "42883"].includes(e?.code ?? "");

/** Limits per connection, per address and in total, so nobody can flood an inbox or use up the day's sending quota. */
async function maySend(purpose: Purpose, email: string): Promise<"yes" | "recent" | "no"> {
  const who = createHash("sha256").update(email).digest("hex").slice(0, 32);
  if (await limited(`mail-ip:${await ip()}`, 30, 3600)) return "no";
  if (await limited(`mail-gap:${purpose}:${who}`, 1, 55)) return "recent";
  if ((await limited(`mail-h:${who}`, 5, 3600)) || (await limited(`mail-d:${who}`, 10, 86400)) || (await limited("mail-all", 400, 86400))) return "no";
  return "yes";
}
async function issueCode(purpose: Purpose, email: string, owner = "") {
  const code = String(randomInt(0, 1000000)).padStart(6, "0"), admin = adminClient();
  const { error } = await admin.from("email_codes").upsert({ email, purpose, code_hash: codeHash(purpose, email, owner, code), attempts: 0, expires_at: new Date(Date.now() + MINUTES * 60000).toISOString() });
  if (error) throw error;
  await admin.from("email_codes").delete().lt("expires_at", new Date(Date.now() - 86400000).toISOString());
  return code;
}
async function useCode(purpose: Purpose, email: string, code: string, owner = "") {
  if (await limited(`code-ip:${await ip()}`, 40, 3600)) return false;
  const { data, error } = await adminClient().rpc("use_email_code", { p_email: email, p_purpose: purpose, p_hash: codeHash(purpose, email, owner, code.replace(/\D/g, "")) });
  if (error) console.error("[email code]", error.message);
  return data === true;
}
const mailFailed = (e: unknown) => { console.error("[mail]", e instanceof Error ? e.message : e); return fail((e as { code?: string })?.code === "EAUTH" ? "The app could not log in to its email account, so no code was sent. The owner needs to check SMTP_USER and SMTP_PASS." : "The code could not be sent. Check the address and try again in a minute."); };
const TOO_MANY = "Too many codes requested. Try again in an hour.";
const IGNORE = "If you did not ask for this, ignore this email. Never share the code with anyone.";

function checkDetails(input: { username: string; email: string; password: string; confirm: string }) {
  const u = parse(usernameRule, input.username); if (!u.ok) return { ...u, field: "username" };
  const m = parse(emailRule, input.email); if (!m.ok) return { ...m, field: "email" };
  const p = parse(passwordRule, input.password); if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  if (input.password.toLowerCase().includes(u.data)) return fail("Do not use your username in your password.", "password");
  return { ok: true as const, username: u.data, email: m.data };
}

/** Step 1 of sign-up. Nothing is created yet. The answer is the same whether or not the address already has an account. */
export async function requestSignupCode(input: { username: string; email: string; password: string; confirm: string }): Promise<Result<{ sent: boolean }>> {
  const d = checkDetails(input); if (!d.ok) return d;
  const admin = adminClient();
  const { data: taken, error: noTable } = await admin.from("profiles").select("id").eq("username", d.username).maybeSingle();
  if (noTable?.code === "PGRST205") return fail("The database is not set up yet. In Supabase, open SQL Editor and run 0001_schema.sql, 0002_khata_funds.sql and 0003_email_otp.sql, in that order, from the supabase/migrations folder.");
  if (taken) return fail("That username is taken.", "username");
  const { data: owner, error } = await admin.from("account_emails").select("user_id").eq("email", d.email).maybeSingle();
  if (missing(error)) return fail(NO_TABLE);
  if (!mailConfigured()) return fail(NO_MAIL);
  const may = await maySend("signup", d.email);
  if (may === "no") return fail(TOO_MANY);
  if (may === "recent") return { ok: true, data: { sent: false } };
  try {
    if (owner) {
      const { data: prof } = await admin.from("profiles").select("username").eq("id", owner.user_id).maybeSingle();
      await sendMail(d.email, "You already have an account", "You already have an account", null, [`Someone tried to sign up with this address. Your username is ${prof?.username}.`, "Log in with it, or choose Forgot password on the login page.", "If this was not you, you can ignore this email."]);
    } else {
      const code = await issueCode("signup", d.email);
      await sendMail(d.email, `${code} is your sign-up code`, "Confirm your email", code, [`Enter this code to finish creating your account. It works for ${MINUTES} minutes.`, IGNORE]);
    }
  } catch (e) { return mailFailed(e); }
  return { ok: true, data: { sent: true } };
}

/** Step 2 of sign-up: the account is created only when the emailed code is right. */
export async function signUp(input: { username: string; email: string; password: string; confirm: string; otp: string }): Promise<Result<{ code: string }>> {
  const d = checkDetails(input); if (!d.ok) return d;
  const u = { data: d.username };
  if (await limited(`signup:${await ip()}`, 10, 3600)) return fail("Too many new accounts from this connection. Try again in an hour.");
  const admin = adminClient();
  const { data: taken } = await admin.from("profiles").select("id").eq("username", u.data).maybeSingle();
  if (taken) return fail("That username is taken.", "username");
  // Checked last, so a name that was just taken does not waste the code.
  if (!(await useCode("signup", d.email, input.otp))) return fail(BAD_CODE, "otp");
  const { data, error } = await admin.auth.admin.createUser({ email: identityFor(u.data), password: input.password, email_confirm: true, user_metadata: { username: u.data } });
  if (error) {
    if (error.code === "email_exists") return fail("That username is taken.", "username");
    if (error.code === "weak_password") return fail("Choose a stronger password.", "password");
    console.error("[sign up]", error.message); return fail("Your account could not be created. Try again in a moment.");
  }
  const code = newCode();
  const saved = await admin.from("account_recovery").insert({ user_id: data.user.id, code_hash: hash(code) });
  if (saved.error) {
    console.error("[sign up recovery]", saved.error.message);
    await admin.auth.admin.deleteUser(data.user.id);
    return fail("Your account could not be created. Try again in a moment.");
  }
  const mail = await admin.from("account_emails").insert({ user_id: data.user.id, email: d.email });
  if (mail.error) {
    console.error("[sign up email]", mail.error.message);
    await admin.auth.admin.deleteUser(data.user.id);
    return fail(mail.error.code === "23505" ? "That email already has an account. Log in, or use Forgot password." : "Your account could not be created. Try again in a moment.");
  }
  await setRemember(true);
  await (await userClient(true)).auth.signInWithPassword({ email: identityFor(u.data), password: input.password });
  return { ok: true, data: { code } };
}

export async function signIn(input: { username: string; password: string; remember: boolean }): Promise<Result> {
  const name = input.username.trim().toLowerCase();
  if (!name || !input.password) return fail("Enter your username and password.");
  if ((await limited(`login:${name.slice(0, 40)}`, 10, 900)) || (await limited(`login-ip:${await ip()}`, 60, 900))) return fail("Too many attempts. Wait 15 minutes and try again.");
  if (!usernameRule.safeParse(name).success) return fail("That username and password do not match.");
  await setRemember(input.remember);
  const { error } = await (await userClient(input.remember)).auth.signInWithPassword({ email: identityFor(name), password: input.password });
  if (error) {
    if (error.code === "invalid_credentials") return fail("That username and password do not match.");
    console.error("[sign in]", error.message); return fail("Sign-in is not available right now. Try again in a moment.");
  }
  return { ok: true, data: undefined };
}
export async function signOut() {
  await (await userClient()).auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function recoverAccount(input: { username: string; code: string; password: string; confirm: string }): Promise<Result<{ code: string }>> {
  const p = parse(passwordRule, input.password); if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  const name = input.username.trim().toLowerCase();
  if ((await limited(`recover:${name.slice(0, 40)}`, 5, 3600)) || (await limited(`recover-ip:${await ip()}`, 20, 3600))) return fail("Too many attempts. Wait an hour and try again.");
  const admin = adminClient(), wrong = fail("That username and recovery code do not match.");
  const { data: prof } = await admin.from("profiles").select("id").eq("username", name).maybeSingle();
  if (!prof) return wrong;
  const { data: rec } = await admin.from("account_recovery").select("code_hash").eq("user_id", prof.id).maybeSingle();
  if (!rec || !timingSafeEqual(Buffer.from(rec.code_hash), Buffer.from(hash(input.code)))) return wrong;
  const { error } = await admin.auth.admin.updateUserById(prof.id, { password: input.password });
  if (error) return fail("The password could not be changed. Try a different one.");
  const code = newCode();
  await admin.from("account_recovery").update({ code_hash: hash(code) }).eq("user_id", prof.id);
  await admin.rpc("revoke_sessions", { p_user: prof.id, p_keep: null });
  return { ok: true, data: { code } };
}

/** Always answers the same way, and sends in the background, so it does not reveal which addresses have accounts. */
export async function requestResetCode(input: { email: string }): Promise<Result<{ sent: boolean }>> {
  const m = parse(emailRule, input.email); if (!m.ok) return { ...m, field: "email" };
  const { data: owner, error } = await adminClient().from("account_emails").select("user_id").eq("email", m.data).maybeSingle();
  if (missing(error)) return fail(NO_TABLE);
  if (!mailConfigured()) return fail(NO_MAIL);
  const may = await maySend("reset", m.data);
  if (may === "no") return fail(TOO_MANY);
  if (may === "recent") return { ok: true, data: { sent: false } };
  if (owner) after(async () => {
    try {
      const { data: prof } = await adminClient().from("profiles").select("username").eq("id", owner.user_id).maybeSingle();
      const code = await issueCode("reset", m.data);
      await sendMail(m.data, `${code} is your password reset code`, "Reset your password", code, [`Your username is ${prof?.username}. The code works for ${MINUTES} minutes.`, IGNORE]);
    } catch (e) { mailFailed(e); }
  });
  return { ok: true, data: { sent: true } };
}
export async function resetWithEmail(input: { email: string; otp: string; password: string; confirm: string }): Promise<Result<{ username: string }>> {
  const m = parse(emailRule, input.email); if (!m.ok) return { ...m, field: "email" };
  const p = parse(passwordRule, input.password); if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  if (!(await useCode("reset", m.data, input.otp))) return fail(BAD_CODE, "otp");
  const admin = adminClient(), { data: owner } = await admin.from("account_emails").select("user_id").eq("email", m.data).maybeSingle();
  if (!owner) return fail(BAD_CODE, "otp");
  const { error } = await admin.auth.admin.updateUserById(owner.user_id, { password: input.password });
  if (error) return fail("The password could not be changed. Ask for a new code and try a different password.");
  await admin.rpc("revoke_sessions", { p_user: owner.user_id, p_keep: null });
  const { data: prof } = await admin.from("profiles").select("username").eq("id", owner.user_id).maybeSingle();
  return { ok: true, data: { username: prof?.username ?? "" } };
}

/** Add or change the address on the signed-in account. Needs the password, then a code sent to the new address. */
export async function requestEmailChange(input: { email: string; password: string }): Promise<Result<{ sent: boolean }>> {
  const { uid, username } = await requireUser();
  const m = parse(emailRule, input.email); if (!m.ok) return { ...m, field: "email" };
  if (await limited(`pw:${uid}`, 10, 900)) return fail("Too many attempts. Wait 15 minutes and try again.");
  if (!(await passwordIsRight(username, input.password))) return fail("That password is not right.", "password");
  const { data: owner, error } = await adminClient().from("account_emails").select("user_id").eq("email", m.data).maybeSingle();
  if (missing(error)) return fail(NO_TABLE);
  if (owner?.user_id === uid) return fail("That is already your email.", "email");
  if (!mailConfigured()) return fail(NO_MAIL);
  const may = await maySend("change", m.data);
  if (may === "no") return fail(TOO_MANY);
  if (may === "recent") return { ok: true, data: { sent: false } };
  try {
    if (owner) await sendMail(m.data, "This email is already in use", "This email is already in use", null, ["Someone tried to add this address to another account. It stays on yours.", "If this was not you, you can ignore this email."]);
    else {
      const code = await issueCode("change", m.data, uid);
      await sendMail(m.data, `${code} is your confirmation code`, "Confirm your email", code, [`Enter this code to add this address to your account. It works for ${MINUTES} minutes.`, IGNORE]);
    }
  } catch (e) { return mailFailed(e); }
  return { ok: true, data: { sent: true } };
}
export async function confirmEmailChange(input: { email: string; otp: string }): Promise<Result> {
  const { uid } = await requireUser(), m = parse(emailRule, input.email); if (!m.ok) return { ...m, field: "email" };
  if (!(await useCode("change", m.data, input.otp, uid))) return fail(BAD_CODE, "otp");
  const admin = adminClient(), { data: old } = await admin.from("account_emails").select("email").eq("user_id", uid).maybeSingle();
  const { error } = await admin.from("account_emails").upsert({ user_id: uid, email: m.data, verified_at: new Date().toISOString() });
  if (error) return fail(error.code === "23505" ? "That email already has an account." : "The email could not be saved. Ask for a new code and try again.");
  if (old && old.email !== m.data) after(() => sendMail(old.email, "Your account email was changed", "Your account email was changed", null, ["This address no longer resets your password.", "If this was not you, log in, change your password and set your email again."]).catch(mailFailed));
  revalidatePath("/settings");
  return { ok: true, data: undefined };
}

export async function changePassword(input: { current: string; password: string; confirm: string }): Promise<Result> {
  const { db, uid, username } = await requireUser();
  const p = parse(passwordRule, input.password); if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  if (await limited(`pw:${uid}`, 10, 900)) return fail("Too many attempts. Wait 15 minutes and try again.");
  if (!(await passwordIsRight(username, input.current))) return fail("Your current password is not right.", "current");
  const { error } = await adminClient().auth.admin.updateUserById(uid, { password: input.password });
  if (error) return fail(error.code === "same_password" ? "Choose a password you are not using now." : "The password could not be changed. Try a different one.");
  // Supabase ends every session when a password changes, so this device gets a fresh one and the rest stay signed out.
  const { data: fresh } = await db.auth.signInWithPassword({ email: identityFor(username), password: input.password });
  const { data } = await db.auth.getClaims(fresh.session?.access_token);
  await adminClient().rpc("revoke_sessions", { p_user: uid, p_keep: data?.claims?.session_id ?? null });
  return { ok: true, data: undefined };
}
export async function newRecoveryCode(input: { password: string }): Promise<Result<{ code: string }>> {
  const { uid, username } = await requireUser();
  if (await limited(`pw:${uid}`, 10, 900)) return fail("Too many attempts. Wait 15 minutes and try again.");
  if (!(await passwordIsRight(username, input.password))) return fail("That password is not right.", "password");
  const code = newCode();
  const { error } = await adminClient().from("account_recovery").upsert({ user_id: uid, code_hash: hash(code) });
  return error ? fail("A new code could not be created. Your old code still works.") : { ok: true, data: { code } };
}
export async function changeUsername(input: { username: string; password: string }): Promise<Result> {
  const { uid, username: old } = await requireUser();
  const u = parse(usernameRule, input.username); if (!u.ok) return { ...u, field: "username" };
  if (u.data === old) return fail("That is already your username.", "username");
  if (await limited(`pw:${uid}`, 10, 900)) return fail("Too many attempts. Wait 15 minutes and try again.");
  if (!(await passwordIsRight(old, input.password))) return fail("That password is not right.", "password");
  const admin = adminClient();
  if ((await admin.from("profiles").update({ username: u.data }).eq("id", uid)).error) return fail("That username is taken.", "username");
  const { error } = await admin.auth.admin.updateUserById(uid, { email: identityFor(u.data), email_confirm: true, user_metadata: { username: u.data } });
  if (error) { await admin.from("profiles").update({ username: old }).eq("id", uid); return fail("The username could not be changed. Try again in a moment."); }
  return { ok: true, data: undefined };
}
export async function deleteAccount(input: { password: string }): Promise<Result> {
  const { db, uid, username } = await requireUser();
  if (await limited(`pw:${uid}`, 10, 900)) return fail("Too many attempts. Wait 15 minutes and try again.");
  if (!(await passwordIsRight(username, input.password))) return fail("That password is not right.", "password");
  const admin = adminClient(), box = admin.storage.from("documents");
  for (;;) {
    const { data } = await box.list(uid, { limit: 100 });
    if (!data?.length) break;
    if ((await box.remove(data.map((x) => `${uid}/${x.name}`))).error) return fail("Your documents could not be deleted, so nothing was removed. Try again.");
  }
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) { console.error("[delete account]", error.message); return fail("Your account could not be deleted. Try again in a moment."); }
  await db.auth.signOut({ scope: "local" }).catch(() => {});
  return { ok: true, data: undefined };
}
