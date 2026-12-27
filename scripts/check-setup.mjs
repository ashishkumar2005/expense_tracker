// Checks that the settings in .env.local reach a Supabase project with the schema installed.
import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
const e = process.env, url = e.NEXT_PUBLIC_SUPABASE_URL, anon = e.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? e.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, key = e.SUPABASE_SERVICE_ROLE_KEY ?? e.SUPABASE_SECRET_KEY;
const line = (ok, t, fix = "") => { console.log(`${ok ? "OK    " : "FAILED"} ${t}${ok || !fix ? "" : `\n       ${fix}`}`); if (!ok) process.exitCode = 1; return ok; };
if (line(!!url && !!anon && !!key, "Three Supabase settings are present", "Fill in .env.local. See .env.example.")) {
  const o = { auth: { persistSession: false } }, admin = createClient(url, key, o), pub = createClient(url, anon, o);
  const a = await admin.from("profiles").select("id").limit(1);
  if (line(!a.error, "Service role key works and the tables exist", `${a.error?.message || "Could not connect."}\n       In the Supabase SQL Editor run 0001_schema.sql, 0002_khata_funds.sql and 0003_email_otp.sql, in that order. If you already did, check the service role key.`)) {
    const k = await admin.from("khata_entries").select("id").limit(1); line(!k.error, "Khata Book and Funds are installed", "Run supabase/migrations/0002_khata_funds.sql in the SQL Editor.");
    const m = await admin.from("account_emails").select("user_id").limit(1); line(!m.error, "Email codes are installed", "Run supabase/migrations/0003_email_otp.sql in the SQL Editor.");
    const b = await pub.from("transactions").select("id").limit(1); line(!!b.error || !b.data?.length, "Signed-out visitors cannot read transactions");
    const c = await admin.auth.admin.listUsers({ perPage: 1 }); line(!c.error, "User accounts can be managed", c.error?.message);
    const d = await admin.storage.getBucket("documents"); line(!d.error && !d.data?.public, "The private documents bucket exists", "Create a private bucket called documents.");
  }
  const open = await fetch(`${url}/auth/v1/settings`, { headers: { apikey: anon } }).then((r) => r.json()).catch(() => null);
  if (open) line(open.disable_signup === true, "Sign-up is possible only through the app", "In Supabase, open Authentication settings and turn off \"Allow new users to sign up\". Otherwise the email code can be skipped.");
  const pass = (e.SMTP_PASS ?? "").replace(/\s/g, ""), port = Number(e.SMTP_PORT || 465);
  if (line(!!e.SMTP_HOST && !!e.SMTP_USER && !!pass, "Email settings are present", "Add SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS to .env.local. See .env.example.")) {
    const local = /^(localhost|127\.0\.0\.1)$/.test(e.SMTP_HOST), t = nodemailer.createTransport({ host: e.SMTP_HOST, port, secure: port === 465, requireTLS: port !== 465 && !local, ignoreTLS: local, auth: { user: e.SMTP_USER, pass }, connectionTimeout: 10000 });
    const err = await t.verify().then(() => null, (x) => x); line(!err, "The email account accepts the login", err?.code === "EAUTH" ? "For Gmail, use a 16-character App Password, not your normal password." : err?.message);
  }
  console.log(e.AI_API_KEY && e.AI_MODEL ? "OK     AI service is configured" : "NOTE   No AI service set. The advisor will answer from records only.");
}
