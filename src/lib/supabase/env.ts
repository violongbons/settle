/** Settle can't reach Supabase because of local setup, not because of the data. */
export class SupabaseConfigError extends Error {}

/** Throws (rather than failing at import time) so callers can show it as an error state. */
export function supabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.startsWith("YOUR_") || key.startsWith("YOUR_")) {
    throw new SupabaseConfigError(
      "Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY. Copy .env.example to .env.local, replace the placeholders with your Supabase project's values, then restart npm run dev."
    );
  }
  // Supabase throws an uncaught error on a malformed URL, so catch it here as a setup problem instead.
  if (!/^https?:\/\/[^\s"']+$/.test(url)) {
    throw new SupabaseConfigError(
      "NEXT_PUBLIC_SUPABASE_URL in .env.local isn't a web address. It should look like https://yourproject.supabase.co, with no quotes or spaces. Fix it, then restart npm run dev."
    );
  }
  // Supabase adds "auth/v1", "rest/v1" etc. itself, so a copied ".../rest/v1/" turns every request into
  // ".../rest/v1/auth/v1/..." and Supabase answers "Invalid path specified in request URL".
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SupabaseConfigError(
      "NEXT_PUBLIC_SUPABASE_URL in .env.local isn't a web address. It should look like https://yourproject.supabase.co, with no quotes or spaces. Fix it, then restart npm run dev."
    );
  }
  const { origin, pathname, search } = parsed;
  if (pathname !== "/" || search) {
    throw new SupabaseConfigError(
      `NEXT_PUBLIC_SUPABASE_URL in .env.local has extra text after the address. Use just ${origin}, with nothing after it (remove "${pathname}${search}"), then restart npm run dev.`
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

/**
 * Setup problems (missing env values, migrations not run) can only be fixed by whoever runs Settle.
 * In development, show the fix; in production, people using Settle get plain wording instead.
 */
export function forUsers(userText: string, devText: string): string {
  return process.env.NODE_ENV === "production" ? userText : devText;
}

/** Raw error text helps while developing; people using Settle get `fallback` instead. */
export function errorText(e: unknown, fallback: string): string {
  const raw = (e as { message?: string })?.message;
  return raw ? forUsers(fallback, raw) : fallback;
}

/** Shown after a load error when the cause is setup (see isConfigProblem), not the data. */
export function configHint(): string {
  return forUsers(
    "Try again in a few minutes.",
    "Check that .env.local has your Supabase URL and key, then stop and restart npm run dev.",
  );
}

/** Only same-site paths, so ?next= can't send someone to another site after sign-in. */
export function safeNext(next: string | null | undefined): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}
