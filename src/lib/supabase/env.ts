/** Settle can't reach Supabase because of local setup, not because of the data. */
export class SupabaseConfigError extends Error {}

/** Throws (rather than failing at import time) so callers can show it as an error state. */
export function supabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    throw new SupabaseConfigError(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.local.example to .env.local and fill in your Supabase project's values."
    );
  }
  return { url, key };
}

/**
 * True when an error points at .env.local (missing values, unreachable URL, rejected key) rather than
 * at the database itself, so the UI only suggests checking .env.local when that could help.
 */
export function isConfigProblem(e: unknown): boolean {
  if (e instanceof SupabaseConfigError) return true;
  const message = (e as { message?: string })?.message ?? "";
  return /fetch failed|failed to fetch|invalid api key|ENOTFOUND|ECONNREFUSED/i.test(message);
}

/** Only same-site paths, so ?next= can't send someone to another site after sign-in. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
