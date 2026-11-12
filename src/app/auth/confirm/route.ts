import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

/**
 * Where the magic link lands. Handles both link styles:
 * - ?token_hash=&type= (the recommended email template; works even if opened in a different browser)
 * - ?code= (Supabase's default template; only works in the browser that requested the email)
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const next = safeNext(searchParams.get("next"));
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");

  const fail = () => {
    const url = new URL("/login", request.url);
    url.searchParams.set("error", "link");
    url.searchParams.set("next", next);
    return NextResponse.redirect(url);
  };

  // Supabase adds ?error=... itself when a link has expired or was already used.
  if (searchParams.has("error") || (!code && !(tokenHash && type))) return fail();

  try {
    const db = await createClient();
    const { error } = tokenHash && type
      ? await db.auth.verifyOtp({ type, token_hash: tokenHash })
      : await db.auth.exchangeCodeForSession(code!);
    if (error) return fail();
  } catch {
    return fail();
  }
  return NextResponse.redirect(new URL(next, request.url));
}
