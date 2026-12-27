import { randomUUID } from "node:crypto";
import { bad, sameOrigin } from "@/lib/http";
import { requireUser } from "@/lib/supabase/server";

const MAX = 4 * 1024 * 1024;

// Checks the file's bytes, since its name can be wrong
function sniff(b: Uint8Array): [string, string] | null {
  const s = (o: number, x: number[]) => x.every((v, i) => b[o + i] === v);
  if (s(0, [0x25, 0x50, 0x44, 0x46])) return ["application/pdf", "pdf"];
  if (s(0, [0xff, 0xd8, 0xff])) return ["image/jpeg", "jpg"];
  if (s(0, [0x89, 0x50, 0x4e, 0x47])) return ["image/png", "png"];
  if (s(0, [0x52, 0x49, 0x46, 0x46]) && s(8, [0x57, 0x45, 0x42, 0x50]))
    return ["image/webp", "webp"];

  return null;
}

export async function POST(request: Request) {
  if (!sameOrigin(request)) return bad("This request came from another site.", 403);
  const { db, uid } = await requireUser();
  const file = (await request.formData().catch(() => null))?.get("file");
  if (!(file instanceof File) || !file.size) return bad("Choose a file.");
  if (file.size > MAX) return bad("Choose a file under 4 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniff(bytes);
  if (!kind) return bad("Only PDF, JPG, PNG and WebP files can be attached.");
  const path = `${uid}/${randomUUID()}.${kind[1]}`;
  const { error } = await db.storage
    .from("documents")
    .upload(path, bytes, { contentType: kind[0] });
  if (error) {
    console.error("[upload]", error.message);
    return bad("The file could not be stored. Try again.", 500);
  }

  return Response.json({
    path,
    name: file.name.slice(-200) || "Document",
    mime: kind[0],
    size: file.size,
  });
}
