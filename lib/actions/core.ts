import "server-only";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { refreshDerived } from "@/lib/derived";

export type Result<T = undefined> = { ok: true; data: T; message?: string } | { ok: false; error: string; field?: string; duplicate?: boolean };
export const fail = (error: string, field?: string): { ok: false; error: string; field?: string } => ({ ok: false, error, field });

/** Turns a database error into something a person can act on. Unknown errors are logged, never shown raw. */
export function dbError(e: { code?: string; message: string }): { ok: false; error: string } {
  if (e.code === "P0001") return fail(e.message);                       // raised by our own rules
  if (e.code === "23505") return fail("That already exists.");
  if (e.code === "23503") return fail("Something this refers to no longer exists. Refresh and try again.");
  if (e.code === "42501") return fail("You do not have access to do that.");
  console.error("[database]", e.code, e.message);
  return fail(e.code === "23514" ? "One of the values is not allowed. Check the form and try again." : "That could not be saved. Try again in a moment.");
}
export function parse<S extends z.ZodType>(schema: S, input: unknown): { ok: true; data: z.output<S> } | { ok: false; error: string; field?: string } {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, data: r.data };
  const i = r.error.issues[0];
  return fail(i.message, i.path[0]?.toString());
}
/** After a change: redraw every page from the database and update alerts in the background. */
export function changed() {
  revalidatePath("/", "layout");
  after(() => refreshDerived().catch((e) => console.error("[alerts]", e)));
}
