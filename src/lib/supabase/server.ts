import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { supabaseEnv } from "./env";

/**
 * Server client for server components and route handlers. Make a new one per request.
 * Reads cookies, so with Cache Components it must be called inside a <Suspense> boundary.
 */
export async function createClient() {
  const { url, key } = supabaseEnv();
  const cookieStore = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(toSet) {
        try {
          for (const { name, value, options } of toSet) cookieStore.set(name, value, options);
        } catch {
          // Server components can't set cookies. proxy.ts refreshes the session before render, so this is safe to skip.
        }
      },
    },
  });
}

export type SignedInUser = {
  id: string;
  email: string | null;
  /** Joined with a code, no email (0012). The account lives only in this browser. */
  anonymous: boolean;
};

/** The signed-in user, or null. Verifies the session token rather than trusting the cookie. */
export async function getSignedInUser(): Promise<SignedInUser | null> {
  const db = await createClient();
  const { data, error } = await db.auth.getClaims();
  if (error || !data) return null;
  return {
    id: data.claims.sub,
    email: (data.claims.email as string | undefined) || null,
    anonymous: data.claims.is_anonymous === true,
  };
}
