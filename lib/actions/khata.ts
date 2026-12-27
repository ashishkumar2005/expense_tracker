"use server";

import { inr } from "@/lib/finance/money";
import * as S from "@/lib/schemas";
import { requireUser } from "@/lib/supabase/server";
import { changed, dbError, fail, parse, type Result } from "./core";

const isId = (id: unknown): id is string => S.uuid.safeParse(id).success;
const NOT_FOUND = fail("That record no longer exists.");

const done = (message?: string): Result => {
  changed();
  return { ok: true, data: undefined, message };
};

type Ctx = Awaited<ReturnType<typeof requireUser>>;
const likeText = (s: string) => s.replace(/[\\%_]/g, "\\$&");

async function partyId({ db, uid }: Ctx, name: string): Promise<string | null> {
  const find = async () =>
    (
      await db
        .from("parties")
        .select("id")
        .eq("user_id", uid)
        .ilike("name", likeText(name))
        .maybeSingle()
    ).data?.id as string | undefined;

  return (
    (await find()) ??
    ((
      await db
        .from("parties")
        .insert({ user_id: uid, name, in_khata: true })
        .select("id")
        .maybeSingle()
    ).data?.id as string | undefined) ??
    (await find()) ??
    null
  );
}

export async function saveKhata(
  id: string | null,
  input: unknown,
  opts: { requestId?: string; allowDuplicate?: boolean } = {},
): Promise<Result<{ party: string }>> {
  const p = parse(S.khataSchema, input);
  if (!p.ok) return p;
  const c = await requireUser();
  const { db, uid } = c;
  const { person, ...row } = p.data;
  if (row.attachment_path && !row.attachment_path.startsWith(`${uid}/`))
    return fail("That attachment is not valid.");

  if (id) {
    const { data: old } = isId(id)
      ? await db
          .from("khata_entries")
          .select("party_id, attachment_path")
          .eq("id", id)
          .eq("user_id", uid)
          .maybeSingle()
      : { data: null };
    if (!old) return NOT_FOUND;
    const { error } = await db.from("khata_entries").update(row).eq("id", id).eq("user_id", uid);
    if (error) return dbError(error);
    if (old.attachment_path && old.attachment_path !== row.attachment_path)
      await db.storage.from("documents").remove([old.attachment_path]);

    changed();

    return { ok: true, data: { party: old.party_id }, message: "Entry updated" };
  }

  if (!person) return fail("Choose or type a name.", "person");
  const party = await partyId(c, person);
  if (!party) return fail("That person could not be added. Try again.");
  if (!opts.allowDuplicate) {
    const { data } = await db
      .from("khata_entries")
      .select("id, request_id")
      .eq("user_id", uid)
      .eq("party_id", party)
      .eq("entry_date", row.entry_date)
      .eq("amount", row.amount)
      .eq("direction", row.direction)
      .limit(1);
    if (data?.length && data[0].request_id !== opts.requestId)
      return {
        ok: false,
        duplicate: true,
        error: `${inr(row.amount)} is already recorded for ${person} on this date.`,
      };
  }

  const { error } = await db.from("khata_entries").upsert(
    {
      ...row,
      user_id: uid,
      party_id: party,
      request_id: isId(opts.requestId) ? opts.requestId : null,
    },
    { onConflict: "user_id,request_id", ignoreDuplicates: true },
  );
  if (error) return dbError(error);
  changed();

  return {
    ok: true,
    data: { party },
    message: `${row.direction === "gave" ? "You gave" : "You got"} ${inr(row.amount)}: saved`,
  };
}

export async function deleteKhata(id: string): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data, error } = await db
    .from("khata_entries")
    .delete()
    .eq("id", id)
    .eq("user_id", uid)
    .select("attachment_path");
  if (error) return dbError(error);
  if (!data.length) return NOT_FOUND;
  if (data[0].attachment_path) await db.storage.from("documents").remove([data[0].attachment_path]);

  return done("Entry deleted and the balance updated");
}

export async function saveParty(
  id: string | null,
  input: unknown,
): Promise<Result<{ id: string }>> {
  const p = parse(S.partySchema, input);
  if (!p.ok) return p;
  const { db, uid } = await requireUser();
  if (id && !isId(id)) return NOT_FOUND;
  if (!id) {
    const { data: old } = await db
      .from("parties")
      .select("id, in_khata")
      .eq("user_id", uid)
      .ilike("name", likeText(p.data.name))
      .maybeSingle();
    if (old?.in_khata) return fail("That person is already in your Khata Book.", "name");
    if (old) id = old.id;
  }

  const row = { ...p.data, in_khata: true };
  const q = id
    ? db.from("parties").update(row).eq("id", id).eq("user_id", uid)
    : db.from("parties").insert({ ...row, user_id: uid });
  const { data, error } = await q.select("id");
  if (error)
    return error.code === "23505"
      ? fail("You already have someone with that name.", "name")
      : dbError(error);

  if (!data.length) return NOT_FOUND;
  changed();

  return { ok: true, data: { id: data[0].id }, message: "Saved" };
}

export async function deleteParty(id: string): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { data, error } = await db
    .from("parties")
    .delete()
    .eq("id", id)
    .eq("user_id", uid)
    .select("id");

  return error ? dbError(error) : data.length ? done("Person deleted") : NOT_FOUND;
}

export async function saveFund(id: string | null, input: unknown): Promise<Result<{ id: string }>> {
  const p = parse(S.fundSchema, input);
  if (!p.ok) return p;
  const { db, uid } = await requireUser();
  const q = id
    ? db.from("funds").update(p.data).eq("id", id).eq("user_id", uid)
    : db.from("funds").insert({ ...p.data, user_id: uid });
  const { data, error } = await q.select("id");
  if (error)
    return error.code === "23505"
      ? fail("You already have a fund with that name.", "name")
      : dbError(error);

  if (!data.length) return NOT_FOUND;
  changed();

  return { ok: true, data: { id: data[0].id }, message: id ? "Fund updated" : "Fund added" };
}

export async function closeFund(id: string, closed: boolean): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { error } = await db
    .from("funds")
    .update({ is_closed: closed })
    .eq("id", id)
    .eq("user_id", uid);

  return error
    ? dbError(error)
    : done(closed ? "Fund closed. Its history is kept." : "Fund reopened");
}

export async function deleteFund(id: string): Promise<Result> {
  const { db, uid } = await requireUser();
  if (!isId(id)) return NOT_FOUND;
  const { count } = await db
    .from("transactions")
    .select("id", { count: "exact", head: true })
    .eq("user_id", uid)
    .eq("fund_id", id);
  if (count) return closeFund(id, true);
  const { error } = await db.from("funds").delete().eq("id", id).eq("user_id", uid);

  return error ? dbError(error) : done("Fund deleted");
}
