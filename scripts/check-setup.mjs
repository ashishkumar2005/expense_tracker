import { createClient } from "@supabase/supabase-js";

const e = process.env;
const url = e.NEXT_PUBLIC_SUPABASE_URL;
const anon = e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const key = e.SUPABASE_SERVICE_ROLE_KEY ?? e.SUPABASE_SECRET_KEY;

const line = (ok, t, fix = "") => {
  console.log(`${ok ? "OK    " : "FAILED"} ${t}${ok || !fix ? "" : `\n       ${fix}`}`);
  if (!ok) process.exitCode = 1;
  return ok;
};

if (
  line(
    !!url && !!anon && !!key,
    "Three Supabase settings are present",
    "Fill in .env.local. See .env.example.",
  )
) {
  const o = { auth: { persistSession: false } };
  const admin = createClient(url, key, o);
  const pub = createClient(url, anon, o);
  const a = await admin.from("profiles").select("id").limit(1);
  if (
    line(
      !a.error,
      "Service role key works and the tables exist",
      `${a.error?.message || "Could not connect."}\n       In the Supabase SQL Editor run 0001_schema.sql, then 0002_khata_funds.sql. If you already did, check the service role key.`,
    )
  ) {
    const k = await admin.from("khata_entries").select("id").limit(1);
    line(
      !k.error,
      "Khata Book and Funds are installed",
      "Run supabase/migrations/0002_khata_funds.sql in the SQL Editor.",
    );

    const b = await pub.from("transactions").select("id").limit(1);
    line(!!b.error || !b.data?.length, "Signed-out visitors cannot read transactions");
    const c = await admin.auth.admin.listUsers({ perPage: 1 });
    line(!c.error, "User accounts can be managed", c.error?.message);
    const d = await admin.storage.getBucket("documents");
    line(
      !d.error && !d.data?.public,
      "The private documents bucket exists",
      "Create a private bucket called documents.",
    );
  }

  const open = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anon } })
    .then((r) => r.json())
    .catch(() => null);
  if (open)
    line(
      open.disable_signup === true,
      "Sign-up is possible only through the app",
      'In Supabase, open Authentication settings and turn off "Allow new users to sign up".',
    );

  console.log(
    e.AI_API_KEY && e.AI_MODEL
      ? "OK     AI service is configured"
      : "NOTE   No AI service set. The advisor will answer from records only.",
  );
}
