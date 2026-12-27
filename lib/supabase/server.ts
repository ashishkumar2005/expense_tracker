import "server-only";
import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies, headers } from "next/headers";
import { cache } from "react";
import { redirect } from "next/navigation";
import { env } from "@/lib/env";
import { cookieOptions, REMEMBER } from "./cookies";
import { PREVIEW_USER, previewDb } from "./preview";
import { isPreview } from "./preview-mode";

const preview = () => previewDb as unknown as SupabaseClient;

/** Acts as the signed-in user. Row-level security applies to every query. */
export async function userClient(rememberOverride?: boolean): Promise<SupabaseClient> {
  if (isPreview()) return preview();
  const jar = await cookies(), ua = (await headers()).get("user-agent") ?? "";
  const remember = rememberOverride ?? jar.get(REMEMBER)?.value !== "0";
  return createServerClient(env.url, env.anonKey, {
    global: { headers: { "User-Agent": ua } },
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (list) => { try { for (const c of list) jar.set(c.name, c.value, cookieOptions(c.options, remember)); } catch { /* rendering: proxy.ts refreshes instead */ } },
    },
  });
}
/** Bypasses row-level security. Used only for account creation, recovery, rate limits and deletion. */
export const adminClient = (): SupabaseClient => isPreview() ? preview() : createClient(env.url, env.serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
/** A throwaway client for checking a password without touching the current session. */
export const probeClient = (): SupabaseClient => isPreview() ? preview() : createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

/** The verified user, checked with Supabase Auth on every request so revoked sessions stop at once. */
export const requireUser = cache(async () => {
  const db = await userClient();
  if (isPreview()) return { db, ...PREVIEW_USER };
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect("/login");
  return { db, uid: user.id, username: (user.user_metadata?.username as string) ?? "" };
});
