import { getFinance } from "@/lib/data";
import { todayIST } from "@/lib/finance/dates";
import { accountOf } from "@/lib/finance/khata";
import { bad, download } from "@/lib/http";
import { khataPdf } from "@/lib/pdf";
import { requireUser } from "@/lib/supabase/server";

export const maxDuration = 60;

export async function GET(request: Request) {
  const f = await getFinance();
  const party = f.parties.find((p) => p.id === new URL(request.url).searchParams.get("id"));
  const { db, uid, username } = await requireUser();
  if (!party) return bad("Person not found.", 404);
  const { data } = await db.from("profiles").select("display_name").eq("id", uid).single();
  const slug =
    party.name
      .replace(/[^A-Za-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .toLowerCase() || "person";

  return download(
    new Uint8Array(
      await khataPdf(accountOf(f, party), data?.display_name || username, f.categories),
    ),
    "application/pdf",
    `khata-${slug}-${todayIST()}.pdf`,
  );
}
