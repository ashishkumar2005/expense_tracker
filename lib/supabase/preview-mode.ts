/**
 * True only under `next dev` with no Supabase settings at all: the pages then show sample data, read-only.
 * Production builds never preview, and a half-filled .env.local still goes to /setup, which shows what is missing.
 */
export const isPreview = () => process.env.NODE_ENV === "development" &&
  !["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"].some((k) => process.env[k]);
