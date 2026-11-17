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
  | { status: "ok"; source: "fixture" | "supabase"; key: string; ledger: Ledger }
  /** Signed in but not in a household yet: show the create-household form. */
  | { status: "no-household"; email: string | null }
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
    return { status: "ok", source: "fixture", key: fixtureKey, ledger: FIXTURES[fixtureKey] };
  }
  let user;
  try {
    user = await getSignedInUser();
    if (!user) return { status: "signed-out" };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Couldn't check your sign-in.", config: isConfigProblem(e) };
  }
  const r = await loadLedger(createClient);
  if (r.status === "no-household") return { status: "no-household", email: user.email };
  if (r.status !== "ok") return r;
  return { status: "ok", source: "supabase", key: "supabase", ledger: r.ledger };
}
