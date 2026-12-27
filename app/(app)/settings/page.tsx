import Link from "next/link";
import { OpenButton } from "@/components/forms/host";
import { CatIcon } from "@/components/icon";
import { CategoryMenu } from "@/components/record-menu";
import {
  AiToggle,
  AlertsForm,
  DeleteAccount,
  FinancialForm,
  PasswordForm,
  ProfileForm,
  RecoveryButton,
  SessionList,
  ThemePicker,
  UsernameButton,
} from "@/components/settings";
import { Badge, PageHead } from "@/components/ui/bits";
import { Button } from "@/components/ui/button";
import { Card, CardHead } from "@/components/ui/card";
import { getFinance } from "@/lib/data";
import { aiConfigured, env } from "@/lib/env";
import { formatDate, todayIST } from "@/lib/finance/dates";
import { requireUser } from "@/lib/supabase/server";

export const metadata = { title: "Settings" };

const device = (ua: string | null) => {
  if (!ua) return "Unknown device";
  const os = /iPhone|iPad/.test(ua)
    ? "iPhone or iPad"
    : /Android/.test(ua)
      ? "Android"
      : /Windows/.test(ua)
        ? "Windows"
        : /Mac/.test(ua)
          ? "Mac"
          : /Linux/.test(ua)
            ? "Linux"
            : "Unknown device";
  const b = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Chrome\//.test(ua)
        ? "Chrome"
        : /Firefox\//.test(ua)
          ? "Firefox"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";

  return `${b} on ${os}`;
};

const T: Record<string, string> = {
  transactions: "Transaction",
  loans: "Loan",
  loan_repayments: "Repayment",
  budgets: "Budget",
  savings_goals: "Goal",
  assets: "Asset",
  liabilities: "Liability",
};

const A: Record<string, string> = { INSERT: "added", UPDATE: "changed", DELETE: "deleted" };

export default async function Page() {
  const f = await getFinance();
  const { db, uid, username } = await requireUser();
  const [{ data: me }, { data: ses }, { data: log }] = await Promise.all([
    db.from("profiles").select("display_name,created_at").eq("id", uid).single(),
    db.rpc("list_my_sessions"),
    db
      .from("audit_log")
      .select("id,table_name,action,created_at,new_data,old_data,actor_id")
      .eq("user_id", uid)
      .order("id", { ascending: false })
      .limit(15),
  ]);
  const nav = [
    ["profile", "Profile"],
    ["financial", "Financial"],
    ["categories", "Categories"],
    ["appearance", "Appearance"],
    ["notifications", "Notifications"],
    ["advisor", "AI advisor"],
    ["security", "Security"],
    ["data", "Your data"],
  ];
  const Sec = ({
    id,
    title,
    hint,
    children,
  }: {
    id: string;
    title: string;
    hint?: string;
    children: React.ReactNode;
  }) => (
    <Card id={id} className="scroll-mt-20">
      <CardHead title={title} hint={hint} />
      <div className="px-5 pb-5">{children}</div>
    </Card>
  );

  return (
    <>
      <PageHead title="Settings" />
      <div className="grid gap-5 lg:grid-cols-[180px_1fr]">
        <nav aria-label="Settings sections" className="hidden lg:block">
          <ul className="sticky top-20 space-y-0.5">
            {nav.map(([h, l]) => (
              <li key={h}>
                <a
                  href={`#${h}`}
                  className="block rounded-md px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  {l}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="grid min-w-0 max-w-3xl gap-5">
          <Sec id="profile" title="Profile">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted/60 px-4 py-3 text-sm">
              <span>
                Username <b className="font-semibold">{username}</b>
                <span className="block text-xs text-muted-foreground">
                  Member since {formatDate(todayIST(new Date(me!.created_at)))}
                </span>
              </span>
              <UsernameButton username={username} />
            </div>
            <ProfileForm name={me?.display_name ?? ""} />
          </Sec>
          <Sec id="financial" title="Financial settings">
            <FinancialForm s={f.settings} />
            <p className="mt-3 text-sm text-muted-foreground">
              Monthly limits are set on the{" "}
              <Link href="/budgets" className="font-medium text-primary hover:underline">
                Budgets page
              </Link>
              .
            </p>
          </Sec>
          <Card id="categories" className="scroll-mt-20">
            <CardHead title="Categories">
              <OpenButton size="sm" req={{ kind: "category" }}>
                Add category
              </OpenButton>
            </CardHead>
            {(["expense", "income"] as const).map((k) => (
              <div key={k}>
                <h3 className="border-t bg-muted/40 px-5 py-2 text-[13px] font-medium text-muted-foreground">
                  {k === "expense" ? "Expenses" : "Income"}
                </h3>
                <ul className="grid sm:grid-cols-2">
                  {f.categories
                    .filter((c) => c.kind === k)
                    .map((c) => (
                      <li key={c.id} className="flex items-center gap-3 border-t px-5 py-2">
                        <CatIcon name={c.icon} className="size-8" />
                        <span className="min-w-0 flex-1 truncate text-sm">{c.name}</span>
                        {c.is_essential && <Badge>Essential</Badge>}
                        <CategoryMenu c={c} all={f.categories} />
                      </li>
                    ))}
                </ul>
              </div>
            ))}
          </Card>
          <Sec id="appearance" title="Appearance">
            <ThemePicker />
          </Sec>
          <Sec id="notifications" title="Notifications">
            <AlertsForm s={f.settings} />
          </Sec>
          <Sec id="advisor" title="AI advisor">
            <AiToggle s={f.settings} host={aiConfigured() ? new URL(env.aiUrl).host : null} />
          </Sec>
          <Sec id="security" title="Security">
            <h3 className="mb-3 text-sm font-medium">Change password</h3>
            <PasswordForm />
            <h3 className="mb-1 mt-7 text-sm font-medium">Account recovery</h3>
            <p className="mb-3 text-sm text-muted-foreground">
              Your recovery code is the only way back in if you forget your password.
            </p>
            <RecoveryButton />
            <h3 className="mb-3 mt-7 text-sm font-medium">Where you are signed in</h3>
            <SessionList
              items={(ses ?? []).map(
                (s: {
                  id: string;
                  user_agent: string;
                  last_seen: string;
                  is_current: boolean;
                }) => ({
                  id: s.id,
                  device: device(s.user_agent),
                  seen: formatDate(todayIST(new Date(s.last_seen))),
                  current: s.is_current,
                }),
              )}
            />
            <h3 className="mb-3 mt-7 text-sm font-medium">Recent changes</h3>
            {log?.length ? (
              <ul className="divide-y rounded-lg border text-sm">
                {log.map((x) => {
                  const d = (x.new_data ?? x.old_data) as Record<string, unknown>;

                  return (
                    <li key={x.id} className="flex justify-between gap-3 px-4 py-2.5">
                      <span className="min-w-0 truncate">
                        {T[x.table_name] ?? x.table_name} {A[x.action]}
                        {d?.title || d?.name ? `: ${d.title ?? d.name}` : ""}
                        {x.actor_id && x.actor_id !== uid ? " (by family)" : ""}
                      </span>
                      <span className="shrink-0 text-muted-foreground">
                        {formatDate(todayIST(new Date(x.created_at)))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">
                Changes to your records are listed here.
              </p>
            )}
          </Sec>
          <Sec id="data" title="Your data">
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline">
                <a href="/api/transactions.csv">Transaction history (CSV)</a>
              </Button>
              <Button asChild variant="outline">
                <a href="/api/backup">Full backup (JSON)</a>
              </Button>
              <Button asChild variant="outline">
                <Link href="/reports">Reports</Link>
              </Button>
            </div>
            <p className="mt-2 text-[13px] text-muted-foreground">
              The backup holds every record as text. Uploaded documents are listed but not included.
            </p>
            <div className="mt-7 border-t pt-5">
              <h3 className="text-sm font-medium">Delete account</h3>
              <p className="mb-3 mt-1 text-sm text-muted-foreground">
                Removes your account and all records permanently.
              </p>
              <DeleteAccount />
            </div>
          </Sec>
        </div>
      </div>
    </>
  );
}
