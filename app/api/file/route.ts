import { NextResponse } from "next/server";
import { bad } from "@/lib/http";
import { requireUser } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { db, uid } = await requireUser();
  const path = new URL(request.url).searchParams.get("path") ?? "";
  if (!path.startsWith(`${uid}/`) || path.includes("..")) return bad("File not found.", 404);
  const { data } = await db.storage.from("documents").createSignedUrl(path, 60);

  return data ? NextResponse.redirect(data.signedUrl) : bad("File not found.", 404);
}
