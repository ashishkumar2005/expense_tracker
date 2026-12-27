// Sample data is shown only in development when Supabase is not configured
export const isPreview = () =>
  process.env.NODE_ENV === "development" &&
  ![
    "NEXT_PUBLIC_SUPABASE_URL",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
  ].some((k) => process.env[k]);
