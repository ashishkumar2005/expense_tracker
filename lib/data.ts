import "server-only";
import { cache } from "react";
import { requireUser } from "./supabase/server";
import { todayIST } from "./finance/dates";
import type { Finance, RollupRow, Txn } from "./finance/types";

export const loadFinance = async (db: Awaited<ReturnType<typeof requireUser>>["db"]): Promise<Finance> => {
  const { data, error } = await db.rpc("finance_bundle");
  if (error) throw new Error(`Could not load your records: ${error.message}`);
  return { ...(data as Omit<Finance, "today">), today: todayIST() };
};
/** Loaded once per request, however many components ask for it. */
export const getFinance = cache(async () => loadFinance((await requireUser()).db));

export async function rollup(from: string | null, to: string | null, grain: "day" | "month"): Promise<RollupRow[]> {
  const { db } = await requireUser();
  const { data, error } = await db.rpc("ledger_rollup", { p_from: from, p_to: to, p_grain: grain });
  if (error) throw new Error(error.message);
  return data as RollupRow[];
}
export interface TxnRow extends Txn { category_name: string | null; category_icon: string | null; member_name: string | null }
export type TxnFilter = Partial<Record<"from" | "to" | "type" | "category" | "method" | "scope" | "member" | "min" | "max" | "q" | "sort" | "dir", string>>;
export async function searchTransactions(filter: TxnFilter, limit = 25, offset = 0) {
  const { db } = await requireUser();
  const { data, error } = await db.rpc("search_transactions", { p: filter, p_limit: limit, p_offset: offset });
  if (error) throw new Error(error.message);
  return data as { rows: TxnRow[]; count: number; income: number; expense: number };
}
/** Keeps only filter values that are safe to pass on, so a hand-edited URL cannot cause an error page. */
export function cleanFilter(sp: Record<string, string | string[] | undefined>): TxnFilter {
  const out: TxnFilter = {}, uuid = /^[0-9a-f-]{36}$/i, date = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, num = /^\d{1,11}(\.\d{1,2})?$/;
  const ok: Record<string, RegExp> = { from: date, to: date, type: /^(income|expense|transfer)$/, category: uuid, member: uuid, scope: /^(personal|family)$/,
    method: /^(Cash|UPI|Bank Transfer|Credit Card|Debit Card|Other)$/, min: num, max: num, q: /^[\s\S]{1,80}$/, sort: /^(date|amount|title)$/, dir: /^(asc|desc)$/ };
  for (const k of Object.keys(ok)) { const v = sp[k]; if (typeof v === "string" && ok[k].test(v)) out[k as keyof TxnFilter] = v; }
  return out;
}
