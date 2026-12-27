import { APP_NAME } from "@/lib/config";
export const metadata = { title: "Setup" };
export const dynamic = "force-dynamic";
export default function Setup() {
  const has = (...k: string[]) => k.some((x) => !!process.env[x]);
  const rows = [["Project URL", "NEXT_PUBLIC_SUPABASE_URL", has("NEXT_PUBLIC_SUPABASE_URL")], ["Anon (publishable) key", "NEXT_PUBLIC_SUPABASE_ANON_KEY", has("NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY")], ["Service role (secret) key", "SUPABASE_SERVICE_ROLE_KEY", has("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY")]] as const;
  return <main className="mx-auto max-w-xl px-4 py-16"><h1 className="text-2xl font-semibold">Connect {APP_NAME} to Supabase</h1><p className="mt-2 text-muted-foreground">The app needs these three settings before anyone can sign up. README.md has the full steps.</p>
    <ul className="mt-6 divide-y rounded-xl border bg-card">{rows.map(([l, k, ok]) => <li key={k} className="flex items-center justify-between gap-4 px-5 py-3.5"><span><span className="block text-sm font-medium">{l}</span><code className="text-xs text-muted-foreground">{k}</code></span><span className={ok ? "text-sm text-positive" : "text-sm font-medium text-negative"}>{ok ? "Found" : "Missing"}</span></li>)}</ul>
    <ol className="mt-6 list-decimal space-y-2 pl-5 text-sm"><li>Create a project at supabase.com and run <code>supabase/migrations/0001_schema.sql</code> in its SQL Editor.</li><li>Copy <code>.env.example</code> to <code>.env.local</code> and paste the keys from Project Settings.</li><li>Restart the app.</li></ol></main>;
}
