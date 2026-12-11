import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../supabase/client";
import { errorText, forUsers, isConfigProblem } from "../supabase/env";
import { failed, type WriteResult } from "../supabase/writes";
import type { Role } from "../settlement/types";
import type { ChoreDraft } from "./rotation";
import type { Chore, ChoreBoard, ChoreKind, ChoreNotification, Completion } from "./types";

// Supabase-backed chores (0008_chores.sql). This is the only file in chores/ that talks to the database.

async function client() {
  return createClient();
}

type ChoreRow = {
  id: string;
  title: string;
  kind: ChoreKind;
  interval_days: number;
  member_order: string[];
  current_index: number;
  due_date: string;
  created_by: string;
};

const choreFromRow = (r: ChoreRow): Chore => ({
  id: r.id,
  title: r.title,
  kind: r.kind,
  intervalDays: r.interval_days,
  order: r.member_order,
  currentIndex: r.current_index,
  dueDate: r.due_date,
  createdBy: r.created_by,
});

type CompletionRow = {
  id: string;
  chore_id: string;
  member_id: string;
  completed_on: string;
  note: string | null;
  /** The next three are missing until 0009_chore_skips.sql is run. */
  kind?: "done" | "skipped";
  due_on?: string | null;
  recorded_by?: string | null;
};

const draftToRow = (d: ChoreDraft) => ({
  title: d.title.trim(),
  kind: d.kind,
  interval_days: d.intervalDays,
  member_order: d.order,
  due_date: d.dueDate,
});

export type LoadResult =
  | { status: "ok"; board: ChoreBoard }
  | { status: "no-household" }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

/** How much history the page shows. */
const HISTORY_LIMIT = 30;

/** Pass the server client from server components, or the browser client from the browser. */
export async function loadChoreBoard(getDb: () => SupabaseClient | Promise<SupabaseClient>): Promise<LoadResult> {
  try {
    const db = await getDb();

    const { data: auth } = await db.auth.getClaims();
    const userId = auth?.claims.sub;
    if (!userId) return { status: "signed-out" };

    // Same household choice as loadLedger: the user's oldest membership.
    const { data: me, error: meErr } = await db
      .from("members")
      .select("id, household_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (meErr) throw meErr;
    if (!me) return { status: "no-household" };

    const h = me.household_id;
    const [household, members, chores, completions, notifications] = await Promise.all([
      db.from("households").select("id, name").eq("id", h).single(),
      db.from("members").select("id, name, role, user_id").eq("household_id", h).order("created_at"),
      db.from("chores").select("*").eq("household_id", h).order("due_date").order("created_at"),
      db
        .from("chore_completions")
        // "*" so the page still loads before 0009 adds kind / due_on / recorded_by.
        .select("*")
        .eq("household_id", h)
        .order("created_at", { ascending: false })
        .limit(HISTORY_LIMIT),
      db
        .from("notifications")
        .select("id, kind, chore_id, body, read_at, created_at")
        .eq("member_id", me.id)
        // Bills share this table (0010); their messages show on the Bills page.
        .in("kind", ["your_turn", "chore_done", "turn_skipped"])
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (chores.error?.code === "PGRST205") {
      throw new Error(forUsers("Settle isn't fully set up yet. Try again later.", "The chores tables are missing. Run supabase/migrations/0008_chores.sql in the Supabase SQL editor."));
    }
    for (const r of [household, members, chores, completions, notifications]) if (r.error) throw r.error;

    return {
      status: "ok",
      board: {
        householdId: h,
        householdName: household.data!.name,
        viewerId: me.id,
        members: members.data!.map((m) => ({ id: m.id, name: m.name, role: m.role as Role, joined: m.user_id !== null })),
        chores: (chores.data as ChoreRow[]).map(choreFromRow),
        completions: (completions.data as CompletionRow[]).map(
          (c): Completion => ({
            id: c.id,
            choreId: c.chore_id,
            memberId: c.member_id,
            completedOn: c.completed_on,
            ...(c.note ? { note: c.note } : {}),
            kind: c.kind ?? "done",
            ...(c.due_on ? { dueOn: c.due_on } : {}),
            ...(c.recorded_by ? { recordedBy: c.recorded_by } : {}),
          }),
        ),
        notifications: notifications.data!.map(
          (n): ChoreNotification => ({
            id: n.id,
            kind: n.kind,
            ...(n.chore_id ? { choreId: n.chore_id } : {}),
            body: n.body,
            read: n.read_at !== null,
            createdAt: n.created_at,
          }),
        ),
      },
    };
  } catch (e) {
    const message = errorText(e, "Something went wrong on Settle's end.");
    return { status: "error", message, config: isConfigProblem(e) };
  }
}

/** Messages for the `hint`s raised in 0008_chores.sql. */
const CHORE_ERRORS: Record<string, string> = {
  signed_out: "You've been signed out. Sign in again, then try once more.",
  chore_gone: "That chore no longer exists. Reload to see the latest.",
  not_your_turn: "It's not your turn any more; someone may have changed the rotation. Reload to see the latest.",
  not_due_yet: "It isn't due yet, so it can't be marked complete before then.",
  bad_date: "Your device's date looks wrong, so this couldn't be saved. Check the date and time settings.",
  note_too_long: "Keep the note to 500 characters.",
  duplicate_in_rotation: "Each person can only be in the rotation once.",
  not_in_household: "Everyone in the rotation must be in this household. Reload to see who's in it now.",
  not_allowed: "Only the person who added this chore, or an Admin, can skip a turn.",
  not_rotating: "Fixed duties don't rotate, so there's no one to skip to.",
};

function choreError(what: string, e: unknown, migration = "0008_chores.sql"): { ok: false; error: string } {
  const err = e as { code?: string; hint?: string };
  if (err?.hint && CHORE_ERRORS[err.hint]) return { ok: false, error: CHORE_ERRORS[err.hint] };
  // Table or function not found: the migration hasn't been run on this project.
  if (err?.code === "PGRST202" || err?.code === "PGRST205") {
    return { ok: false, error: `Couldn't ${what}: ${forUsers("Settle isn't fully set up yet. Try again later.", `run supabase/migrations/${migration} in the Supabase SQL editor first.`)}` };
  }
  return failed(what, e);
}

const GONE = "That chore no longer exists, or only the person who added it (or an Admin) can change it. Reload to see the latest.";

export async function insertChore(householdId: string, createdBy: string, d: ChoreDraft): Promise<WriteResult> {
  try {
    const { error } = await (await client())
      .from("chores")
      .insert({ ...draftToRow(d), household_id: householdId, created_by: createdBy, current_index: 0 });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return choreError("add the chore", err);
  }
}

export async function updateChore(c: Chore): Promise<WriteResult> {
  try {
    const { data, error } = await (await client())
      .from("chores")
      .update({
        title: c.title,
        kind: c.kind,
        interval_days: c.intervalDays,
        member_order: c.order,
        current_index: c.currentIndex,
        due_date: c.dueDate,
      })
      .eq("id", c.id)
      .select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE };
    return { ok: true, value: undefined };
  } catch (err) {
    return choreError("save the chore", err);
  }
}

export async function deleteChore(id: string): Promise<WriteResult> {
  try {
    const { data, error } = await (await client()).from("chores").delete().eq("id", id).select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE };
    return { ok: true, value: undefined };
  } catch (err) {
    return choreError("delete the chore", err);
  }
}

/** Records the turn and advances the rotation in one step on the server (complete_chore). */
export async function completeChore(choreId: string, today: string, note: string): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("complete_chore", { p_chore: choreId, p_today: today, p_note: note || null });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return choreError("mark it complete", err);
  }
}

/** Creator or Admin: passes a rotating chore's turn to the next person without it being done (skip_turn, 0009). */
export async function skipTurn(choreId: string, today: string): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("skip_turn", { p_chore: choreId, p_today: today });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return choreError("skip the turn", err, "0009_chore_skips.sql");
  }
}

export async function markNotificationsRead(ids: string[]): Promise<WriteResult> {
  try {
    const { error } = await (await client()).from("notifications").update({ read_at: new Date().toISOString() }).in("id", ids);
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return choreError("mark notifications read", err);
  }
}
