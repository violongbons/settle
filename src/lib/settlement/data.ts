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
  | { status: "no-household" }
  | { status: "signed-out" }
  | { status: "error"; message: string };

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
  try {
    if (!(await getSignedInUser())) return { status: "signed-out" };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Couldn't check your sign-in." };
  }
  const r = await loadLedger(createClient);
  if (r.status !== "ok") return r;
  return { status: "ok", source: "supabase", key: "supabase", ledger: r.ledger };
}
