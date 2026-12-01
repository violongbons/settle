import { isConfigProblem } from "../supabase/env";
import { createClient, getSignedInUser } from "../supabase/server";
import { emptyLedger, errorLedger, fullLedger, tinyLedger } from "./fixtures";
import { loadLedger } from "./remote";
import type { Ledger } from "./types";

const FIXTURES: Record<string, Ledger> = {
  full: fullLedger,
  tiny: tinyLedger,
  error: errorLedger,
  empty: emptyLedger,
};

export type LedgerSource =
  /** `anonymous`: the viewer joined with a code, no email (0012). Always false for fixtures. */
  | { status: "ok"; source: "fixture" | "supabase"; key: string; ledger: Ledger; anonymous: boolean }
  /**
   * Signed in but not in a household: show the create-household form, or, for an account with no
   * email (it can't create one), a prompt to enter a code.
   */
  | { status: "no-household"; email: string | null; anonymous: boolean }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

/**
 * The one seam between the settlement UI and wherever the ledger lives: Supabase,
 * except in dev, where ?ledger=full|tiny|error|empty swaps in a fixture so every
 * state stays testable. The fixture switch is ignored in production builds.
 * Server-only: reads the session from cookies, so call it inside a <Suspense> boundary.
 */
export async function getLedger(fixtureKey?: string): Promise<LedgerSource> {
  if (process.env.NODE_ENV !== "production" && fixtureKey && FIXTURES[fixtureKey]) {
    return { status: "ok", source: "fixture", key: fixtureKey, ledger: FIXTURES[fixtureKey], anonymous: false };
  }
  let user;
  try {
    user = await getSignedInUser();
    if (!user) return { status: "signed-out" };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Couldn't check your sign-in.", config: isConfigProblem(e) };
  }
  const r = await loadLedger(createClient);
  if (r.status === "no-household") return { status: "no-household", email: user.email, anonymous: user.anonymous };
  if (r.status !== "ok") return r;
  return { status: "ok", source: "supabase", key: "supabase", ledger: r.ledger, anonymous: user.anonymous };
}
