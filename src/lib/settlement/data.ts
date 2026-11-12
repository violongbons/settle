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
  | { status: "error"; message: string };

/**
 * The one seam between the settlement UI and wherever the ledger lives: Supabase,
 * except in dev, where ?ledger=full|tiny|error|empty swaps in a fixture so every
 * state stays testable. The fixture switch is ignored in production builds.
 */
export async function getLedger(fixtureKey?: string): Promise<LedgerSource> {
  if (process.env.NODE_ENV !== "production" && fixtureKey && FIXTURES[fixtureKey]) {
    return { status: "ok", source: "fixture", key: fixtureKey, ledger: FIXTURES[fixtureKey] };
  }
  const r = await loadLedger();
  if (r.status !== "ok") return r;
  return { status: "ok", source: "supabase", key: "supabase", ledger: r.ledger };
}
