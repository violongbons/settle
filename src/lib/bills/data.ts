import { connection } from "next/server";
import { localToday } from "../chores/rotation";
import { isConfigProblem } from "../supabase/env";
import { createClient, getSignedInUser } from "../supabase/server";
import { billFixture } from "./fixtures";
import { loadBillBoard } from "./remote";
import type { BillBoard } from "./types";

export type BillSource =
  /** `today` is the server's date; the page switches to the device's own date once it loads. */
  | { status: "ok"; source: "fixture" | "supabase"; board: BillBoard; today: string }
  | { status: "no-household"; email: string | null }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

/**
 * The seam between the bills UI and Supabase, like getChoreBoard: in dev, ?bills=full|empty|error swaps
 * in a fixture so every state stays testable. Ignored in production builds.
 * Server-only: reads the session from cookies, so call it inside a <Suspense> boundary.
 */
export async function getBillBoard(fixtureKey?: string): Promise<BillSource> {
  // Reading the date makes this request-time only (Cache Components won't prerender a clock).
  await connection();
  const today = localToday();
  if (process.env.NODE_ENV !== "production" && fixtureKey) {
    const board = billFixture(fixtureKey, today);
    if (board) return { status: "ok", source: "fixture", board, today };
  }
  let user;
  try {
    user = await getSignedInUser();
    if (!user) return { status: "signed-out" };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Couldn't check your sign-in.", config: isConfigProblem(e) };
  }
  const r = await loadBillBoard(createClient);
  if (r.status === "no-household") return { status: "no-household", email: user.email };
  if (r.status !== "ok") return r;
  return { status: "ok", source: "supabase", board: r.board, today };
}
