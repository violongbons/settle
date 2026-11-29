import { connection } from "next/server";
import { isConfigProblem } from "../supabase/env";
import { createClient, getSignedInUser } from "../supabase/server";
import { docsFixture } from "./fixtures";
import { loadDocsBoard } from "./remote";
import type { DocsBoard } from "./types";

export type DocsSource =
  | { status: "ok"; source: "fixture" | "supabase"; board: DocsBoard }
  | { status: "no-household"; email: string | null }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

/**
 * The seam between the documents UI and Supabase, like getChoreBoard: in dev, ?docs=full|empty|error swaps
 * in a fixture so every state stays testable. Ignored in production builds.
 * Server-only: reads the session from cookies, so call it inside a <Suspense> boundary.
 */
export async function getDocsBoard(fixtureKey?: string): Promise<DocsSource> {
  // Signed links expire, so this is request-time only.
  await connection();
  if (process.env.NODE_ENV !== "production" && fixtureKey) {
    const board = docsFixture(fixtureKey);
    if (board) return { status: "ok", source: "fixture", board };
  }
  let user;
  try {
    user = await getSignedInUser();
    if (!user) return { status: "signed-out" };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Couldn't check your sign-in.", config: isConfigProblem(e) };
  }
  const r = await loadDocsBoard(createClient);
  if (r.status === "no-household") return { status: "no-household", email: user.email };
  if (r.status !== "ok") return r;
  return { status: "ok", source: "supabase", board: r.board };
}
