import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext, supabaseEnv } from "./env";

/** Reachable while signed out. /join is where people without an account enter a code (0012). */
const PUBLIC_PATHS = ["/login", "/auth/", "/join"];

/** Dev-only query params that swap in sample data (see each feature's data.ts). */
const FIXTURE_PARAMS = ["ledger", "chores", "bills", "calendar", "docs"];

/**
 * Refreshes the session cookie on every request and sends signed-out visitors to /login.
 * This is an optimistic check only; pages still verify the user before loading data.
 */
export async function updateSession(request: NextRequest) {
  let env;
  try {
    env = supabaseEnv();
  } catch {
    // No Supabase config: let the page render its own "check .env.local" error state.
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const db = createServerClient(env.url, env.key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(toSet, headers) {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });

  // Must run before anything else so a refreshed token is written to this response.
  const { data } = await db.auth.getClaims();

  const { pathname, search, searchParams } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p));
  // Dev fixtures (?ledger=..., ?chores=..., ?bills=..., etc.) stay usable without signing in so every UI state is testable.
  const isDevFixture = process.env.NODE_ENV !== "production" && FIXTURE_PARAMS.some((p) => searchParams.has(p));

  if (!data?.claims && !isPublic && !isDevFixture) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    url.searchParams.set("next", safeNext(pathname + search));
    const redirect = NextResponse.redirect(url);
    // Keep any cookie changes (e.g. a cleared expired session) on the redirect too.
    for (const c of response.cookies.getAll()) redirect.cookies.set(c);
    return redirect;
  }
  return response;
}
