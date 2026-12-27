import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { requireUser } from "./supabase/server";
import { todayIST } from "./finance/dates";
import type { Finance, RollupRow, Txn } from "./finance/types";

const MISSING = new Set(["PGRST202", "PGRST205", "42883", "42P01"]);

export const loadFinance = async (
  db: Awaited<ReturnType<typeof requireUser>>["db"],
): Promise<Finance> => {
  const { data, error } = await db.rpc("finance_bundle");
  if (error && MISSING.has(error.code)) redirect("/setup?db=1");
  if (error) throw new Error(`Could not load your records: ${error.message}`);
  if (!(data as Finance).parties) redirect("/setup?db=2");

  return { ...(data as Omit<Finance, "today">), today: todayIST() };
};

export const getFinance = cache(async () => loadFinance((await requireUser()).db));

export async function rollup(
  from: string | null,
  to: string | null,
  grain: "day" | "month",
): Promise<RollupRow[]> {
  const { db } = await requireUser();
  const { data, error } = await db.rpc("ledger_rollup", { p_from: from, p_to: to, p_grain: grain });
  if (error) throw new Error(error.message);

  return data as RollupRow[];
}

export interface TxnRow extends Txn {
  category_name: string | null;
  category_icon: string | null;
  member_name: string | null;
  fund_name: string | null;
}

export type TxnFilter = Partial<
  Record<
    | "from"
    | "to"
    | "type"
    | "person"
    | "fund"
    | "category"
    | "method"
    | "scope"
    | "member"
    | "min"
    | "max"
    | "q"
    | "sort"
    | "dir",
    string
  >
>;

export async function searchTransactions(filter: TxnFilter, limit = 25, offset = 0) {
  const { db } = await requireUser();
  const { data, error } = await db.rpc("search_transactions", {
    p: filter,
    p_limit: limit,
    p_offset: offset,
  });
  if (error) throw new Error(error.message);

  return data as {
    rows: TxnRow[];
    count: number;
    income: number;
    expense: number;
    money_in: number;
    money_out: number;
  };
}

export async function filteredRollup(
  filter: TxnFilter,
  grain: "day" | "month",
): Promise<RollupRow[]> {
  const { db } = await requireUser();
  const { data, error } = await db.rpc("filtered_rollup", { p: filter, p_grain: grain });
  if (error) throw new Error(error.message);

  return data as RollupRow[];
}

export function cleanFilter(sp: Record<string, string | string[] | undefined>): TxnFilter {
  const out: TxnFilter = {};
  const uuid = /^[0-9a-f-]{36}$/i;
  const date = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
  const num = /^\d{1,11}(\.\d{1,2})?$/;
  const ok: Record<string, RegExp> = {
    from: date,
    to: date,
    type: /^(income|expense|transfer)$/,
    category: uuid,
    member: uuid,
    fund: uuid,
    person: /^[^\x00-\x1f]{1,80}$/,
    scope: /^(personal|family)$/,
    method: /^(Cash|UPI|Bank Transfer|Credit Card|Debit Card|Other)$/,
    min: num,
    max: num,
    q: /^[\s\S]{1,80}$/,
    sort: /^(date|amount|title)$/,
    dir: /^(asc|desc)$/,
  };
  for (const k of Object.keys(ok)) {
    const v = sp[k];
    if (typeof v === "string" && ok[k].test(v)) out[k as keyof TxnFilter] = v;
  }

  return out;
}
