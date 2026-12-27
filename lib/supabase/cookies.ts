import type { CookieOptions } from "@supabase/ssr";

export const REMEMBER = "sf-remember";

export function cookieOptions(options: CookieOptions, remember: boolean): CookieOptions {
  const o: CookieOptions = {
    ...options,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && !process.env.ALLOW_HTTP_COOKIES,
    path: "/",
  };
  if (!remember && options.maxAge !== 0) {
    delete o.maxAge;
    delete o.expires;
  }

  return o;
}
