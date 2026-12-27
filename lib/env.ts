import "server-only";
/** Settings are read on the server only. The service role key must never reach the browser. */
export const env = {
  url: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "",
  serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY ?? "",
  /** Supabase Auth needs an email-shaped identity. Usernames map to addresses on this domain, which never receives mail. Real addresses are kept in account_emails. */
  authDomain: process.env.AUTH_EMAIL_DOMAIN ?? "users.smartfinance.internal",
  aiKey: process.env.AI_API_KEY ?? "",
  aiUrl: (process.env.AI_BASE_URL ?? "https://api.openai.com/v1").replace(/\/$/, ""),
  aiModel: process.env.AI_MODEL ?? "",
};
export const isConfigured = () => !!(env.url && env.anonKey && env.serviceKey);
export const aiConfigured = () => !!(env.aiKey && env.aiModel);
export const identityFor = (username: string) => `${username.toLowerCase()}@${env.authDomain}`;
