import { DialogHost } from "@/components/forms/host";
import { Shell } from "@/components/shell";
import { getFinance } from "@/lib/data";
import { refreshDerived } from "@/lib/derived";
import { todayIST } from "@/lib/finance/dates";
import { isPreview } from "@/lib/supabase/preview-mode";
import { requireUser } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { db, uid, username } = await requireUser();
  const f = await getFinance();
  const last = f.settings.derived_at ? todayIST(new Date(f.settings.derived_at)) : "";
  if (last !== f.today) await refreshDerived().catch((e) => console.error("[alerts]", e));
  const [{ count }, { data: me }] = await Promise.all([
    db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", uid)
      .eq("is_read", false),
    db.from("profiles").select("display_name").eq("id", uid).single(),
  ]);

  return (
    <DialogHost
      shared={{
        today: f.today,
        categories: f.categories,
        members: f.members,
        settings: f.settings,
        loans: f.loans,
        repayments: f.repayments,
        goals: f.goals,
        parties: f.parties,
        khata: f.khata,
        funds: f.funds,
      }}
    >
      <Shell unread={count ?? 0} name={me?.display_name ?? ""} username={username}>
        {isPreview() && (
          <p
            role="status"
            className="no-print mb-5 rounded-lg border bg-card px-4 py-2.5 text-sm text-muted-foreground"
          >
            Preview with sample data. Changes are not saved until you{" "}
            <a href="/setup" className="font-medium text-primary underline">
              connect Supabase
            </a>
            .
          </p>
        )}
        {children}
      </Shell>
    </DialogHost>
  );
}
