import "server-only";
import { buildAlerts, snapshotOf } from "./alerts";
import { loadFinance } from "./data";
import { requireUser } from "./supabase/server";

export async function refreshDerived() {
  const { db, uid } = await requireUser();
  const f = await loadFinance(db);
  const alerts = buildAlerts(f);
  const snap = snapshotOf(f);
  const keys = new Set(alerts.map((a) => a.dedupe_key));
  const { data: open } = await db
    .from("notifications")
    .select("id, dedupe_key")
    .eq("user_id", uid)
    .eq("is_read", false)
    .in("kind", ["emi", "loan", "overdue", "scheduled", "budget"]);
  const stale = (open ?? []).filter((n) => !keys.has(n.dedupe_key)).map((n) => n.id);
  await Promise.all([
    stale.length ? db.from("notifications").delete().in("id", stale) : null,
    alerts.length
      ? db.from("notifications").upsert(
          alerts.map((a) => ({ ...a, user_id: uid })),
          { onConflict: "user_id,dedupe_key", ignoreDuplicates: true },
        )
      : null,
    db
      .from("net_worth_snapshots")
      .upsert({ ...snap.net, user_id: uid }, { onConflict: "user_id,month" }),
    db
      .from("financial_health_snapshots")
      .upsert({ ...snap.health, user_id: uid }, { onConflict: "user_id,month" }),
    db.from("user_settings").update({ derived_at: new Date().toISOString() }).eq("user_id", uid),
  ]);
}
