// Checks that the settings in .env.local reach a Supabase project with the schema installed.
import { createClient } from "@supabase/supabase-js";
const e = process.env, url = e.NEXT_PUBLIC_SUPABASE_URL, anon = e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, key = e.SUPABASE_SERVICE_ROLE_KEY ?? e.SUPABASE_SECRET_KEY;
const line = (ok, t, fix = "") => { console.log(`${ok ? "OK    " : "FAILED"} ${t}${ok || !fix ? "" : `\n       ${fix}`}`); if (!ok) process.exitCode = 1; return ok; };
if (line(!!url && !!anon && !!key, "Three Supabase settings are present", "Fill in .env.local. See .env.example.")) {
  const o = { auth: { persistSession: false } }, admin = createClient(url, key, o), pub = createClient(url, anon, o);
  const a = await admin.from("profiles").select("id", { head: true, count: "exact" });
  if (line(!a.error, "Service role key works and the tables exist", "Run supabase/migrations/0001_schema.sql in the SQL Editor, and check the service role key.")) {
    const b = await pub.from("transactions").select("id").limit(1); line(!!b.error || !b.data?.length, "Signed-out visitors cannot read transactions");
    const c = await admin.auth.admin.listUsers({ perPage: 1 }); line(!c.error, "User accounts can be managed", c.error?.message);
    const d = await admin.storage.getBucket("documents"); line(!d.error && !d.data?.public, "The private documents bucket exists", "Create a private bucket called documents.");
  }
  console.log(e.AI_API_KEY && e.AI_MODEL ? "OK     AI service is configured" : "NOTE   No AI service set. The advisor will answer from records only.");
}
