import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, REMEMBER } from "@/lib/supabase/cookies";
import { isPreview } from "@/lib/supabase/preview-mode";

const PUBLIC = ["/login", "/signup", "/recover", "/setup"];

/** Refreshes the session cookie and keeps signed-out visitors on the public pages. */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname, isPublic = PUBLIC.includes(path);
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const go = (to: string) => { const u = request.nextUrl.clone(); u.pathname = to; u.search = ""; return NextResponse.redirect(u); };
  if (isPreview()) return NextResponse.next();
  if (!url || !key || !(process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY)) return path === "/setup" ? NextResponse.next() : go("/setup");
  if (path === "/setup") return request.nextUrl.searchParams.has("db") ? NextResponse.next() : go("/login");

  let response = NextResponse.next({ request });
  const remember = request.cookies.get(REMEMBER)?.value !== "0";
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list) => {
        for (const c of list) request.cookies.set(c.name, c.value);
        response = NextResponse.next({ request });
        for (const c of list) response.cookies.set(c.name, c.value, cookieOptions(c.options, remember));
      },
    },
  });
  const { data } = await supabase.auth.getClaims();
  const signedIn = !!data?.claims;
  if (!signedIn && !isPublic) {
    if (path.startsWith("/api/")) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    return go("/login");
  }
  if (signedIn && request.method === "GET" && (path === "/" || path === "/login")) return go("/dashboard");
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|.*\\.(?:png|svg|woff2)$).*)"] };
