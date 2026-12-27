"use server";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { identityFor } from "@/lib/env";
import { password as passwordRule, username as usernameRule } from "@/lib/schemas";
import { REMEMBER } from "@/lib/supabase/cookies";
import { adminClient, probeClient, requireUser, userClient } from "@/lib/supabase/server";
import { fail, parse, type Result } from "./core";

const hash = (code: string) =>
  createHash("sha256")
    .update(code.toUpperCase().replace(/[^A-Z2-9]/g, ""))
    .digest("hex");

function newCode() {
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(20);

  return Array.from(b, (x) => abc[x & 31])
    .join("")
    .replace(/(.{5})(?=.)/g, "$1-");
}

const ip = async () => ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();

async function limited(key: string, max: number, seconds: number) {
  const { data, error } = await adminClient().rpc("hit_rate_limit", {
    p_key: key,
    p_max: max,
    p_seconds: seconds,
  });
  if (error) {
    console.error("[rate limit]", error.message);
    // Only a missing function is ignored, any other failure still blocks the request
    return error.code !== "PGRST202";
  }

  return data === false;
}

async function setRemember(on: boolean) {
  (await cookies()).set(REMEMBER, on ? "1" : "0", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_HTTP_COOKIES,
    ...(on ? { maxAge: 34560000 } : {}),
  });
}

async function passwordIsRight(username: string, password: string) {
  const c = probeClient();
  const { data } = await c.auth.signInWithPassword({ email: identityFor(username), password });
  if (data.session) await c.auth.signOut({ scope: "local" });

  return !!data.session;
}

export async function signUp(input: {
  username: string;
  password: string;
  confirm: string;
}): Promise<Result<{ code: string }>> {
  const u = parse(usernameRule, input.username);
  if (!u.ok) return { ...u, field: "username" };
  const p = parse(passwordRule, input.password);
  if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  if (input.password.toLowerCase().includes(u.data))
    return fail("Do not use your username in your password.", "password");

  if (await limited(`signup:${await ip()}`, 10, 3600))
    return fail("Too many new accounts from this connection. Try again in an hour.");

  const admin = adminClient();
  const { data: taken, error: noTable } = await admin
    .from("profiles")
    .select("id")
    .eq("username", u.data)
    .maybeSingle();
  if (noTable?.code === "PGRST205")
    return fail(
      "The database is not set up yet. In Supabase, open SQL Editor and run 0001_schema.sql, then 0002_khata_funds.sql, from the supabase/migrations folder.",
    );

  if (taken) return fail("That username is taken.", "username");
  const { data, error } = await admin.auth.admin.createUser({
    email: identityFor(u.data),
    password: input.password,
    email_confirm: true,
    user_metadata: { username: u.data },
  });
  if (error) {
    if (error.code === "email_exists") return fail("That username is taken.", "username");
    if (error.code === "weak_password") return fail("Choose a stronger password.", "password");
    console.error("[sign up]", error.message);

    return fail("Your account could not be created. Try again in a moment.");
  }

  const code = newCode();
  const saved = await admin
    .from("account_recovery")
    .insert({ user_id: data.user.id, code_hash: hash(code) });
  if (saved.error) {
    console.error("[sign up recovery]", saved.error.message);
    await admin.auth.admin.deleteUser(data.user.id);
    return fail("Your account could not be created. Try again in a moment.");
  }

  await setRemember(true);
  await (
    await userClient(true)
  ).auth.signInWithPassword({ email: identityFor(u.data), password: input.password });

  return { ok: true, data: { code } };
}

export async function signIn(input: {
  username: string;
  password: string;
  remember: boolean;
}): Promise<Result> {
  const name = input.username.trim().toLowerCase();
  if (!name || !input.password) return fail("Enter your username and password.");
  if (
    (await limited(`login:${name.slice(0, 40)}`, 10, 900)) ||
    (await limited(`login-ip:${await ip()}`, 60, 900))
  )
    return fail("Too many attempts. Wait 15 minutes and try again.");

  if (!usernameRule.safeParse(name).success)
    return fail("That username and password do not match.");

  await setRemember(input.remember);
  const { error } = await (
    await userClient(input.remember)
  ).auth.signInWithPassword({ email: identityFor(name), password: input.password });
  if (error) {
    if (error.code === "invalid_credentials")
      return fail("That username and password do not match.");

    console.error("[sign in]", error.message);
    return fail("Sign-in is not available right now. Try again in a moment.");
  }

  return { ok: true, data: undefined };
}

export async function signOut() {
  await (await userClient()).auth.signOut({ scope: "local" });
  redirect("/login");
}

export async function recoverAccount(input: {
  username: string;
  code: string;
  password: string;
  confirm: string;
}): Promise<Result<{ code: string }>> {
  const p = parse(passwordRule, input.password);
  if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  const name = input.username.trim().toLowerCase();
  if (
    (await limited(`recover:${name.slice(0, 40)}`, 5, 3600)) ||
    (await limited(`recover-ip:${await ip()}`, 20, 3600))
  )
    return fail("Too many attempts. Wait an hour and try again.");

  const admin = adminClient();
  const wrong = fail("That username and recovery code do not match.");
  const { data: prof } = await admin
    .from("profiles")
    .select("id")
    .eq("username", name)
    .maybeSingle();
  if (!prof) return wrong;
  const { data: rec } = await admin
    .from("account_recovery")
    .select("code_hash")
    .eq("user_id", prof.id)
    .maybeSingle();
  if (!rec || !timingSafeEqual(Buffer.from(rec.code_hash), Buffer.from(hash(input.code))))
    return wrong;

  const { error } = await admin.auth.admin.updateUserById(prof.id, { password: input.password });
  if (error) return fail("The password could not be changed. Try a different one.");
  const code = newCode();
  await admin
    .from("account_recovery")
    .update({ code_hash: hash(code) })
    .eq("user_id", prof.id);

  await admin.rpc("revoke_sessions", { p_user: prof.id, p_keep: null });

  return { ok: true, data: { code } };
}

export async function changePassword(input: {
  current: string;
  password: string;
  confirm: string;
}): Promise<Result> {
  const { db, uid, username } = await requireUser();
  const p = parse(passwordRule, input.password);
  if (!p.ok) return { ...p, field: "password" };
  if (input.password !== input.confirm) return fail("The passwords do not match.", "confirm");
  if (await limited(`pw:${uid}`, 10, 900))
    return fail("Too many attempts. Wait 15 minutes and try again.");

  if (!(await passwordIsRight(username, input.current)))
    return fail("Your current password is not right.", "current");

  const { error } = await adminClient().auth.admin.updateUserById(uid, {
    password: input.password,
  });
  if (error)
    return fail(
      error.code === "same_password"
        ? "Choose a password you are not using now."
        : "The password could not be changed. Try a different one.",
    );

  // Changing the password ends every session, so sign this device in again
  const { data: fresh } = await db.auth.signInWithPassword({
    email: identityFor(username),
    password: input.password,
  });
  const { data } = await db.auth.getClaims(fresh.session?.access_token);
  await adminClient().rpc("revoke_sessions", {
    p_user: uid,
    p_keep: data?.claims?.session_id ?? null,
  });

  return { ok: true, data: undefined };
}

export async function newRecoveryCode(input: {
  password: string;
}): Promise<Result<{ code: string }>> {
  const { uid, username } = await requireUser();
  if (await limited(`pw:${uid}`, 10, 900))
    return fail("Too many attempts. Wait 15 minutes and try again.");

  if (!(await passwordIsRight(username, input.password)))
    return fail("That password is not right.", "password");

  const code = newCode();
  const { error } = await adminClient()
    .from("account_recovery")
    .upsert({ user_id: uid, code_hash: hash(code) });

  return error
    ? fail("A new code could not be created. Your old code still works.")
    : { ok: true, data: { code } };
}

export async function changeUsername(input: {
  username: string;
  password: string;
}): Promise<Result> {
  const { uid, username: old } = await requireUser();
  const u = parse(usernameRule, input.username);
  if (!u.ok) return { ...u, field: "username" };
  if (u.data === old) return fail("That is already your username.", "username");
  if (await limited(`pw:${uid}`, 10, 900))
    return fail("Too many attempts. Wait 15 minutes and try again.");

  if (!(await passwordIsRight(old, input.password)))
    return fail("That password is not right.", "password");

  const admin = adminClient();
  if ((await admin.from("profiles").update({ username: u.data }).eq("id", uid)).error)
    return fail("That username is taken.", "username");

  const { error } = await admin.auth.admin.updateUserById(uid, {
    email: identityFor(u.data),
    email_confirm: true,
    user_metadata: { username: u.data },
  });
  if (error) {
    await admin.from("profiles").update({ username: old }).eq("id", uid);
    return fail("The username could not be changed. Try again in a moment.");
  }

  return { ok: true, data: undefined };
}

export async function deleteAccount(input: { password: string }): Promise<Result> {
  const { db, uid, username } = await requireUser();
  if (await limited(`pw:${uid}`, 10, 900))
    return fail("Too many attempts. Wait 15 minutes and try again.");

  if (!(await passwordIsRight(username, input.password)))
    return fail("That password is not right.", "password");

  const admin = adminClient();
  const box = admin.storage.from("documents");
  for (;;) {
    const { data } = await box.list(uid, { limit: 100 });
    if (!data?.length) break;
    if ((await box.remove(data.map((x) => `${uid}/${x.name}`))).error)
      return fail("Your documents could not be deleted, so nothing was removed. Try again.");
  }

  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) {
    console.error("[delete account]", error.message);
    return fail("Your account could not be deleted. Try again in a moment.");
  }

  await db.auth.signOut({ scope: "local" }).catch(() => {});

  return { ok: true, data: undefined };
}
