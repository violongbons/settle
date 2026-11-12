import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** POST only, so a prefetch or a stray link can't sign someone out. */
export async function POST(request: NextRequest) {
  const url = new URL("/login", request.url);
  try {
    // "local" ends this device's session only; roommates often use Settle on a phone and a laptop.
    // The session is cleared on this device even if the server call fails.
    const { error } = await (await createClient()).auth.signOut({ scope: "local" });
    if (error) url.searchParams.set("signout", "partial");
  } catch {
    url.searchParams.set("signout", "partial");
  }
  // 303 so the browser follows with a GET.
  return NextResponse.redirect(url, 303);
}
