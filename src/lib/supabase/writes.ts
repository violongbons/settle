import { errorText } from "./env";

// Shared by the files that write to Supabase (settlement/remote.ts, chores/remote.ts).

export type WriteResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

export const failed = (what: string, e: unknown): { ok: false; error: string } => {
  // Row-level security refused the write (0005_lock_down_rls.sql). The app checks the same rules first,
  // so this usually means the screen is out of date: a role changed, or you were removed from the household.
  if ((e as { code?: string })?.code === "42501") {
    return { ok: false, error: `Couldn't ${what}: you don't have permission to make that change. Reload to see the latest.` };
  }
  return {
    ok: false,
    error: `Couldn't ${what}: ${errorText(e, "something went wrong on Settle's end. Try again in a few minutes.")}`,
  };
};
