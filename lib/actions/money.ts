"use server";

import { formatMonth } from "@/lib/finance/dates";
import { buildSchedule } from "@/lib/finance/loan";
import { inr, round2 } from "@/lib/finance/money";
import type { Loan, Repayment } from "@/lib/finance/types";
import * as S from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";
import { z } from "zod";
import { changed, dbError, fail, parse, type Result } from "./core";

type Ctx = Awaited<ReturnType<typeof requireUser>>;

const done = (message?: string): Result => {
  changed();
  return { ok: true, data: undefined, message };
};

const isId = (id: unknown): id is string => S.uuid.safeParse(id).success;
const NOT_FOUND = fail("That record no longer exists.");

const dropFiles = async ({ db }: Ctx, paths: (string | null | undefined)[]) => {
  const p = paths.filter((x): x is string => !!x);
  if (p.length) await db.storage.from("documents").remove(p);
};

export async function saveTransaction(
  id: string | null,
  input: unknown,
  opts: { requestId?: string; allowDuplicate?: boolean; ownerId?: string } = {},
): Promise<Result> {
  const p = parse(S.txnSchema, input);
  if (!p.ok) return p;
  const c = await requireUser();
  const { db, uid } = c;
  const owner = opts.ownerId && isId(opts.ownerId) ? opts.ownerId : uid;
  const { new_fund, ...row } = p.data;
  if (row.attachment_path && !row.attachment_path.startsWith(`${uid}/`))
    return fail("That attachment is not valid.");

  if (owner !== uid) {
    row.scope = "family";
    row.is_private = false;
    row.attachment_path = null;
    row.attachment_name = null;
    row.fund_id = null;
  }

  let made: string | null = null;
  if (row.fund_id === "new") {
    if (row.type !== "income" || !new_fund) return fail("Enter a name for the fund.", "new_fund");
    const { data, error } = await db
      .from("funds")
      .insert({ user_id: uid, name: new_fund })
      .select("id")
      .maybeSingle();
    if (error)
      return error.code === "23505"
        ? fail("You already have a fund with that name. Choose it from the list.", "new_fund")
        : dbError(error);

    made = row.fund_id = data!.id as string;
  }

  const r = await writeTransaction(c, owner, id, row, opts);
  if (!r.ok && made) await db.from("funds").delete().eq("id", made);

  return r;
}

async function writeTransaction(
  c: Ctx,
  owner: string,
  id: string | null,
  row: Omit<z.output<typeof S.txnSchema>, "new_fund">,
  opts: { requestId?: string; allowDuplicate?: boolean },
): Promise<Result> {
  const { db, uid } = c;
  if (!row.title) {
    const { data } = row.category_id
      ? await db.from("categories").select("name").eq("id", row.category_id).maybeSingle()
      : { data: null };
    row.title = data?.name ?? (row.type === "income" ? "Income" : "Expense");
  }

  if (id) {
    if (!isId(id)) return NOT_FOUND;
    const { data: old } = await db
      .from("transactions")
      .select("attachment_path")
      .eq("id", id)
      .maybeSingle();
    const { data, error } = await db
      .from("transactions")
      .update(row)
      .eq("id", id)
      .eq("user_id", owner)
      .select("id");
    if (error) return dbError(error);
    if (!data.length) return NOT_FOUND;
    if (old?.attachment_path && old.attachment_path !== row.attachment_path)
      await dropFiles(c, [old.attachment_path]);

    return done("Changes saved");
  }

  if (!opts.allowDuplicate) {
    const { data } = await db
      .from("transactions")
      .select("id, request_id")
      .eq("user_id", owner)
      .eq("txn_date", row.txn_date)
      .eq("amount", row.amount)
      .eq("type", row.type)
      .eq("title", row.title)
      .limit(1);
    if (data?.length && data[0].request_id !== opts.requestId)
      return {
        ok: false,
        duplicate: true,
        error: `${row.title} for ${inr(row.amount)} is already recorded on this date.`,
      };
  }

  const { error } = await db.from("transactions").upsert(
    {
      ...row,
      user_id: owner,
      created_by: uid,
      request_id: isId(opts.requestId) ? opts.requestId : null,
    },
    { onConflict: "user_id,request_id", ignoreDuplicates: true },
  );

  return error
    ? dbError(error)
    : done(`${row.type === "income" ? "Income" : "Expense"} of ${inr(row.amount)} added`);
}

export async function deleteTransaction(id: string): Promise<Result> {
  const c = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data, error } = await c.db
    .from("transactions")
    .delete()
    .eq("id", id)
    .select("attachment_path");
  if (error) return dbError(error);
  if (!data.length) return fail("That entry belongs to a loan or khata. Change it from there.");
  await dropFiles(c, [data[0].attachment_path]);

  return done("Transaction deleted");
}

async function loanWithRepayments({ db, uid }: Ctx, id: string) {
  const [l, r] = await Promise.all([
    db.from("loans").select("*").eq("id", id).eq("user_id", uid).maybeSingle(),
    db.from("loan_repayments").select("*").eq("loan_id", id).eq("user_id", uid),
  ]);
  return l.data ? { loan: l.data as Loan, reps: (r.data ?? []) as Repayment[] } : null;
}

export async function saveLoan(
  id: string | null,
  input: unknown,
  requestId?: string,
): Promise<Result<{ id: string }>> {
  const p = parse(S.loanSchema, input);
  if (!p.ok) return p;
  const c = await requireUser();
  let reps: Repayment[] = [];
  let created: string | undefined = new Date().toISOString();
  if (id) {
    const cur = isId(id) ? await loanWithRepayments(c, id) : null;
    if (!cur) return NOT_FOUND;
    reps = cur.reps;
    created = cur.loan.created_at;
    if (reps.length && cur.loan.direction !== p.data.direction)
      return fail("This loan has repayments, so its direction cannot change.", "direction");
  }

  const plan = buildSchedule({ ...p.data, created_at: created }, reps);
  if (plan.error)
    return fail(
      plan.error,
      p.data.repayment_frequency === "custom" ? "custom_schedule" : "emi_amount",
    );

  const { data, error } = await c.db.rpc("save_loan", {
    p_id: id,
    p: { ...p.data, request_id: isId(requestId) ? requestId : null },
    p_schedule: plan.rows,
  });
  if (error) return dbError(error);
  changed();

  return {
    ok: true,
    data: { id: data as string },
    message: id ? "Loan updated" : `Loan of ${inr(p.data.principal)} added`,
  };
}

export async function deleteLoan(id: string): Promise<Result> {
  const c = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data: docs } = await c.db
    .from("loan_documents")
    .select("path")
    .eq("loan_id", id)
    .eq("user_id", c.uid);
  const { data, error } = await c.db
    .from("loans")
    .delete()
    .eq("id", id)
    .eq("user_id", c.uid)
    .select("id");
  if (error) return dbError(error);
  if (!data.length) return NOT_FOUND;
  await dropFiles(
    c,
    (docs ?? []).map((d) => d.path),
  );

  return done("Loan and its repayments deleted");
}

export async function saveRepayment(
  loanId: string,
  id: string | null,
  input: unknown,
  opts: { requestId?: string; allowDuplicate?: boolean } = {},
): Promise<Result<{ id: string }>> {
  const p = parse(S.repaymentSchema, input);
  if (!p.ok) return p;
  const c = await requireUser();
  const cur = isId(loanId) ? await loanWithRepayments(c, loanId) : null;
  if (!cur) return NOT_FOUND;
  const amount = round2(
    p.data.principal_component + p.data.interest_component + p.data.charges_component,
  );
  if (amount <= 0) return fail("Enter an amount above ₹0.", "amount");
  if (p.data.paid_on < cur.loan.start_date)
    return fail("This date is before the loan started.", "paid_on");

  if (!opts.allowDuplicate && !id) {
    const same = (cur.reps as (Repayment & { request_id: string | null })[]).find(
      (r) => r.paid_on === p.data.paid_on && r.amount === amount,
    );
    if (same && same.request_id !== opts.requestId)
      return {
        ok: false,
        duplicate: true,
        error: `A repayment of ${inr(amount)} is already recorded on this date.`,
      };
  }

  const row = { ...p.data, amount } as Repayment;
  const plan = buildSchedule(cur.loan, [...cur.reps.filter((r) => r.id !== id), row]);
  const { data, error } = await c.db.rpc("save_repayment", {
    p_loan: loanId,
    p_id: id,
    p: { ...row, request_id: isId(opts.requestId) ? opts.requestId : null },
    p_schedule: plan.rows,
  });
  if (error) return dbError(error);
  changed();

  return {
    ok: true,
    data: { id: data as string },
    message: id ? "Repayment updated" : `Repayment of ${inr(amount)} recorded`,
  };
}

export async function deleteRepayment(loanId: string, id: string): Promise<Result> {
  const c = await requireUser();
  const cur = isId(loanId) && isId(id) ? await loanWithRepayments(c, loanId) : null;
  if (!cur) return NOT_FOUND;
  const { error } = await c.db.rpc("delete_repayment", {
    p_loan: loanId,
    p_id: id,
    p_schedule: buildSchedule(
      cur.loan,
      cur.reps.filter((r) => r.id !== id),
    ).rows,
  });

  return error ? dbError(error) : done("Repayment deleted and balances updated");
}

export async function addLoanDocument(
  loanId: string,
  doc: { path: string; name: string; mime: string; size: number },
): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!isId(loanId) || !doc.path.startsWith(`${uid}/`)) return fail("That document is not valid.");
  const { error } = await db.from("loan_documents").insert({
    user_id: uid,
    loan_id: loanId,
    path: doc.path,
    name: doc.name.slice(0, 200),
    mime: doc.mime,
    size_bytes: Math.max(1, Math.round(doc.size)),
  });

  return error ? dbError(error) : done("Document added");
}

export async function deleteLoanDocument(id: string): Promise<Result> {
  const c = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data, error } = await c.db
    .from("loan_documents")
    .delete()
    .eq("id", id)
    .eq("user_id", c.uid)
    .select("path");
  if (error) return dbError(error);
  await dropFiles(
    c,
    (data ?? []).map((d) => d.path),
  );

  return done("Document deleted");
}

const TABLES = {
  family_members: { schema: S.memberSchema, label: "Family member" },
  categories: { schema: S.categorySchema, label: "Category" },
  savings_goals: { schema: S.goalSchema, label: "Goal" },
  assets: { schema: S.assetSchema, label: "Asset" },
  liabilities: { schema: S.liabilitySchema, label: "Liability" },
  scheduled_transactions: { schema: S.scheduledSchema, label: "Scheduled item" },
} as const;

export type SimpleTable = keyof typeof TABLES;

export async function saveRecord(
  table: SimpleTable,
  id: string | null,
  input: unknown,
): Promise<Result<{ id: string }>> {
  if (!Object.hasOwn(TABLES, table)) return fail("Unknown record type.");
  const t = TABLES[table];
  const p = parse(t.schema as z.ZodType<Record<string, unknown>>, input);
  if (!p.ok) return p;
  const { db, uid } = await requireUser();
  const row: Record<string, unknown> = { ...p.data };
  if (table === "scheduled_transactions") row.anchor_day = +String(row.next_date).slice(8, 10);
  if (table === "scheduled_transactions" && row.category_id) {
    const { data } = await db
      .from("categories")
      .select("kind")
      .eq("id", row.category_id as string)
      .eq("user_id", uid)
      .maybeSingle();
    if (data?.kind !== row.type)
      return fail("Choose a category that matches the type.", "category_id");
  }

  if (table === "categories" && id) delete row.kind;
  const q = id
    ? db.from(table).update(row).eq("id", id).eq("user_id", uid)
    : db.from(table).insert({ ...row, user_id: uid });
  const { data, error } = await q.select("id");
  if (error)
    return error.code === "23505"
      ? fail(`You already have a ${t.label.toLowerCase()} with that name.`, "name")
      : dbError(error);

  if (!data.length) return NOT_FOUND;
  changed();

  return { ok: true, data: { id: data[0].id }, message: `${t.label} ${id ? "updated" : "added"}` };
}

export async function deleteRecord(
  table: "family_members" | "assets" | "liabilities" | "scheduled_transactions" | "budgets",
  id: string,
): Promise<Result> {
  if (
    !["family_members", "assets", "liabilities", "scheduled_transactions", "budgets"].includes(
      table,
    ) ||
    !isId(id)
  )
    return NOT_FOUND;

  const { db, uid } = await requireUser();
  const { data, error } = await db
    .from(table)
    .delete()
    .eq("id", id)
    .eq("user_id", uid)
    .select("id");

  return error ? dbError(error) : data.length ? done("Deleted") : NOT_FOUND;
}

export async function deleteCategory(id: string, moveTo: string | null): Promise<Result> {
  const { db } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { error } = await db.rpc("delete_category", {
    p_id: id,
    p_move_to: moveTo && isId(moveTo) ? moveTo : null,
  });

  return error ? dbError(error) : done("Category deleted");
}

export async function saveBudget(input: unknown): Promise<Result> {
  const p = parse(S.budgetSchema, input);
  if (!p.ok) return p;
  const { db, uid } = await requireUser();
  const { error } = await db
    .from("budgets")
    .upsert({ ...p.data, user_id: uid }, { onConflict: "user_id,month,scope,category_id" });

  return error
    ? dbError(error)
    : done(`Budget of ${inr(p.data.amount)} set for ${formatMonth(p.data.month)}`);
}

export async function dismissSuggestion(key: string): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!/^[\w:-]{1,120}$/.test(key)) return NOT_FOUND;
  const { data } = await db.from("user_settings").select("dismissed").eq("user_id", uid).single();
  const { error } = await db
    .from("user_settings")
    .update({ dismissed: [...new Set([...(data?.dismissed ?? []), key])].slice(-200) })
    .eq("user_id", uid);

  return error ? dbError(error) : done("Suggestion dismissed for this month");
}

const moveSchema = z.object({ amount: S.money, txn_date: S.pastDay, payment_method: S.method });

export async function moveMoney(
  kind: "saving_in" | "saving_out" | "asset_buy" | "asset_sell" | "liability_pay",
  id: string,
  input: unknown,
  requestId?: string,
): Promise<Result> {
  const p = parse(moveSchema, input);
  if (!p.ok) return p;
  const { db, uid } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const m = (
    {
      saving_in: ["savings_goals", "goal_id", "Saved to "],
      saving_out: ["savings_goals", "goal_id", "Withdrawn from "],
      asset_buy: ["assets", "asset_id", "Added to "],
      asset_sell: ["assets", "asset_id", "Taken from "],
      liability_pay: ["liabilities", "liability_id", "Paid towards "],
    } as const
  )[kind];
  if (!m) return NOT_FOUND;
  const { data: t } = await db
    .from(m[0])
    .select(m[0] === "savings_goals" ? "name, scope" : "name")
    .eq("id", id)
    .eq("user_id", uid)
    .maybeSingle<{ name: string; scope?: "personal" | "family" }>();
  if (!t) return NOT_FOUND;
  const { error } = await db.from("transactions").upsert(
    {
      ...p.data,
      user_id: uid,
      created_by: uid,
      type: kind,
      title: m[2] + t.name,
      scope: t.scope ?? "personal",
      is_private: true,
      [m[1]]: id,
      request_id: isId(requestId) ? requestId : null,
    },
    { onConflict: "user_id,request_id", ignoreDuplicates: true },
  );

  return error
    ? dbError(error)
    : done(
        `${inr(p.data.amount)} ${kind === "saving_in" || kind === "asset_buy" ? "moved to" : kind === "liability_pay" ? "paid towards" : "moved from"} ${t.name}`,
      );
}

export async function closeGoal(id: string): Promise<Result> {
  const { db } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data, error } = await db.rpc("close_goal", { p_id: id });

  return error
    ? dbError(error)
    : done(data === "closed" ? "Goal closed and its money returned to cash" : "Goal deleted");
}

export async function postScheduled(
  id: string,
  expected: string,
  input: { amount: unknown; date: unknown },
): Promise<Result> {
  const p = parse(z.object({ amount: S.money, date: S.pastDay }), input);
  if (!p.ok) return p;
  const { db } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { error } = await db.rpc("post_scheduled", {
    p_id: id,
    p_expected: expected,
    p_amount: p.data.amount,
    p_date: p.data.date,
  });

  return error ? dbError(error) : done("Recorded as a transaction");
}

export async function inviteMember(input: {
  username: string;
  role: string;
  member: string | null;
}): Promise<Result> {
  const { db } = await requireUser();
  if (!["viewer", "contributor"].includes(input.role)) return fail("Choose what they can do.");
  if (!input.username.trim()) return fail("Enter their username.", "username");
  const { error } = await db.rpc("invite_family_access", {
    p_username: input.username,
    p_role: input.role,
    p_member: input.member && isId(input.member) ? input.member : null,
  });

  return error ? dbError(error) : done("Invitation sent");
}

export async function setAccessRole(id: string, role: "viewer" | "contributor"): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { error } = await db
    .from("family_access")
    .update({ role })
    .eq("id", id)
    .eq("owner_id", uid);

  return error ? dbError(error) : done("Access updated");
}

export async function acceptInvite(id: string): Promise<Result> {
  const { db } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { error } = await db.rpc("accept_family_access", { p_id: id });

  return error ? dbError(error) : done("Invitation accepted");
}

export async function removeAccess(id: string): Promise<Result> {
  const { db } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data, error } = await db.from("family_access").delete().eq("id", id).select("id");

  return error ? dbError(error) : data.length ? done("Access removed") : NOT_FOUND;
}

export async function saveSettings(input: unknown): Promise<Result> {
  const p = parse(S.settingsSchema, input);
  if (!p.ok) return p;
  const { db, uid } = await requireUser();
  const { error } = await db
    .from("user_settings")
    .update({
      ...p.data,
      ...(p.data.ai_consent !== undefined
        ? { ai_consent_at: p.data.ai_consent ? new Date().toISOString() : null }
        : {}),
    })
    .eq("user_id", uid);

  return error ? dbError(error) : done("Settings saved");
}

export async function saveDisplayName(name: string): Promise<Result> {
  const { db, uid } = await requireUser();
  const v = name.trim();
  if (!v || v.length > 60) return fail("Enter a name of up to 60 characters.");
  const { error } = await db.from("profiles").update({ display_name: v }).eq("id", uid);

  return error ? dbError(error) : done("Name saved");
}

export async function markRead(id: string | "all", read = true): Promise<Result> {
  const { db, uid } = await requireUser();
  let q = db.from("notifications").update({ is_read: read }).eq("user_id", uid);
  if (id !== "all") {
    if (!isId(id)) return NOT_FOUND;
    q = q.eq("id", id);
  }

  const { error } = await q;

  return error ? dbError(error) : done();
}

export async function endSession(id: string): Promise<Result> {
  const { db } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { error } = await db.rpc("revoke_my_session", { p_id: id });

  return error ? dbError(error) : done("Signed out on that device");
}
