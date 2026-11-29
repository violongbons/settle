import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../supabase/client";
import { isConfigProblem } from "../supabase/env";
import { failed, type WriteResult } from "../supabase/writes";
import type { Category, Expense, Ledger, Payment, Role } from "./types";

export type { WriteResult };

// Supabase-backed ledger. This is the only file in settlement/ that talks to the database.
// The household shown is the signed-in user's (their oldest membership, since the app shows one for now).

// Writes only run in the browser. Created on call so a missing .env.local surfaces as an error state.
async function client() {
  return createClient();
}

type ExpenseRow = {
  id: string;
  title: string;
  date: string;
  category: Category;
  payer_id: string;
  entered_by: string;
  amount_cents: number;
  split_among: string[] | null;
};

const fromRow = (r: ExpenseRow): Expense => ({
  id: r.id,
  title: r.title,
  date: r.date,
  category: r.category,
  payerId: r.payer_id,
  enteredBy: r.entered_by,
  amountCents: r.amount_cents,
  ...(r.split_among ? { splitAmong: r.split_among } : {}),
});

const toRow = (householdId: string, e: Omit<Expense, "id">) => ({
  household_id: householdId,
  title: e.title,
  date: e.date,
  category: e.category,
  payer_id: e.payerId,
  entered_by: e.enteredBy,
  amount_cents: e.amountCents,
  split_among: e.splitAmong ?? null,
});

type SettlementRow = {
  id: string;
  from_id: string;
  to_id: string;
  amount_cents: number;
  recorded_by: string;
  /** Missing until 0007_forgiveness.sql is run; treated as "paid". */
  kind?: "paid" | "forgiven";
  created_at: string;
};

const paymentFromRow = (r: SettlementRow): Payment => ({
  id: r.id,
  fromId: r.from_id,
  toId: r.to_id,
  cents: r.amount_cents,
  recordedBy: r.recorded_by,
  kind: r.kind ?? "paid",
  createdAt: r.created_at,
});

export type LoadResult =
  | { status: "ok"; ledger: Ledger }
  | { status: "no-household" }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

/** Pass the server client from server components, or the browser client from the browser. */
export async function loadLedger(getDb: () => SupabaseClient | Promise<SupabaseClient>): Promise<LoadResult> {
  try {
    const db = await getDb();

    const { data: auth } = await db.auth.getClaims();
    const userId = auth?.claims.sub;
    if (!userId) return { status: "signed-out" };

    const { data: me, error: meErr } = await db
      .from("members")
      .select("id, household_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (meErr) throw meErr;
    if (!me) return { status: "no-household" };

    const { data: household, error: hErr } = await db.from("households").select("id, name").eq("id", me.household_id).single();
    if (hErr) throw hErr;

    const [members, expenses, exemptions, settlements] = await Promise.all([
      db.from("members").select("id, name, role, user_id").eq("household_id", household.id).order("created_at"),
      db.from("expenses").select("*").eq("household_id", household.id).order("date"),
      // exemptions has no household column. RLS already limits it to this household; the filter below
      // keeps it right for any account that's in more than one.
      db.from("exemptions").select("member_id, category"),
      db.from("settlements").select("*").eq("household_id", household.id).order("created_at"),
    ]);
    if (settlements.error?.code === "PGRST205") {
      throw new Error("The settlements table is missing. Run supabase/migrations/0002_settlements.sql in the Supabase SQL editor.");
    }
    for (const r of [members, expenses, exemptions, settlements]) if (r.error) throw r.error;

    const memberIds = new Set(members.data!.map((m) => m.id));
    return {
      status: "ok",
      ledger: {
        householdId: household.id,
        householdName: household.name,
        viewerId: me.id,
        // user_id is reduced to "joined" so other people's account ids never reach the page.
        members: members.data!.map((m) => ({ id: m.id, name: m.name, role: m.role as Role, joined: m.user_id !== null })),
        expenses: (expenses.data as ExpenseRow[]).map(fromRow),
        exemptions: exemptions
          .data!.filter((x) => memberIds.has(x.member_id))
          .map((x) => ({ memberId: x.member_id, category: x.category as Category })),
        payments: (settlements.data as SettlementRow[]).map(paymentFromRow),
      },
    };
  } catch (e) {
    const message = (e as { message?: string })?.message || "Couldn't reach the database.";
    return { status: "error", message, config: isConfigProblem(e) };
  }
}

export async function insertExpense(householdId: string, e: Omit<Expense, "id">): Promise<WriteResult<Expense>> {
  try {
    const { data, error } = await (await client()).from("expenses").insert(toRow(householdId, e)).select().single();
    if (error) throw error;
    return { ok: true, value: fromRow(data as ExpenseRow) };
  } catch (err) {
    return failed("save the expense", err);
  }
}

export async function insertPayment(householdId: string, p: Omit<Payment, "id">): Promise<WriteResult<Payment>> {
  try {
    const { data, error } = await (await client())
      .from("settlements")
      .insert({
        household_id: householdId,
        from_id: p.fromId,
        to_id: p.toId,
        amount_cents: p.cents,
        recorded_by: p.recordedBy,
        // Only sent for forgiveness, so marking a balance settled keeps working before 0007 is run.
        ...(p.kind === "forgiven" ? { kind: "forgiven" } : {}),
      })
      .select()
      .single();
    if (error) throw error;
    return { ok: true, value: paymentFromRow(data as SettlementRow) };
  } catch (err) {
    const what = p.kind === "forgiven" ? "save the forgiven balance" : "save the payment";
    // PostgREST's "column not found": the kind column comes from 0007.
    if ((err as { code?: string })?.code === "PGRST204") {
      return { ok: false, error: `Couldn't ${what}: run supabase/migrations/0007_forgiveness.sql in the Supabase SQL editor first.` };
    }
    return failed(what, err);
  }
}

const GONE ="That expense no longer exists, or only the person who entered it can change it. Reload to see the latest.";

// Both writes also match entered_by, so a stale tab gets a clear "no longer exists" message.
// The real enforcement is RLS: only the enterer can update or delete (0005_lock_down_rls.sql).
export async function updateExpenseRow(householdId: string, e: Expense, actorId: string): Promise<WriteResult> {
  try {
    const { id, ...rest } = e;
    const { data, error } = await (await client())
      .from("expenses")
      .update(toRow(householdId, rest))
      .eq("id", id)
      .eq("entered_by", actorId)
      .select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE };
    return { ok: true, value: undefined };
  } catch (err) {
    return failed("update the expense", err);
  }
}

export async function deleteExpenseRow(id: string, actorId: string): Promise<WriteResult> {
  try {
    const { data, error } = await (await client())
      .from("expenses")
      .delete()
      .eq("id", id)
      .eq("entered_by", actorId)
      .select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE };
    return { ok: true, value: undefined };
  } catch (err) {
    return failed("delete the expense", err);
  }
}

/** Messages for the `hint`s raised by the functions in 0003_membership.sql. */
const HOUSEHOLD_ERRORS: Record<string, string> = {
  signed_out: "You've been signed out. Sign in again, then try once more.",
  invalid_household_name: "Give the household a name, up to 60 characters.",
  invalid_name: "Enter a name, up to 40 characters.",
  already_in_household: "You're already in a household. Reload to see it.",
  not_admin: "Only an admin can add people to this household.",
  duplicate_name: "Someone in this household already has that name. Try adding a last initial.",
  invite_unavailable: "This invite link no longer works. Ask whoever sent it for a new one.",
  name_taken: "Someone just claimed that name. Pick another, or join as someone new.",
};

function householdError(what: string, e: unknown, migration = "0003_membership.sql"): { ok: false; error: string } {
  const err = e as { code?: string; hint?: string; message?: string };
  if (err?.hint && HOUSEHOLD_ERRORS[err.hint]) return { ok: false, error: HOUSEHOLD_ERRORS[err.hint] };
  // PostgREST's "function not found": the migration hasn't been run on this project.
  if (err?.code === "PGRST202") {
    return { ok: false, error: `Couldn't ${what}: run supabase/migrations/${migration} in the Supabase SQL editor first.` };
  }
  return failed(what, e);
}

/** Creates a household with the signed-in user as Admin. Defaults (equal split, Admin/Member) need no setup. */
export async function createHousehold(householdName: string, yourName: string): Promise<WriteResult<string>> {
  try {
    const { data, error } = await (await client()).rpc("create_household", {
      household_name: householdName,
      your_name: yourName,
    });
    if (error) throw error;
    return { ok: true, value: data as string };
  } catch (err) {
    return householdError("create the household", err);
  }
}

/** Admin only: adds a placeholder member (no account yet) so expenses can be logged for them. */
export async function addMember(householdId: string, name: string): Promise<WriteResult<string>> {
  try {
    const { data, error } = await (await client()).rpc("add_member", { h: householdId, member_name: name });
    if (error) throw error;
    return { ok: true, value: data as string };
  } catch (err) {
    return householdError("add that person", err);
  }
}

// ---- invites (0004_invites.sql) ----

type Db = () => SupabaseClient | Promise<SupabaseClient>;

export type Invite = { token: string; expiresAt: string };

/** Admin only. The household's working invite link, or null if there isn't one. */
export async function activeInvite(getDb: Db, householdId: string): Promise<WriteResult<Invite | null>> {
  try {
    const { data, error } = await (await getDb()).rpc("active_invite", { h: householdId });
    if (error) throw error;
    const row = (data as { token: string; expires_at: string }[])[0];
    return { ok: true, value: row ? { token: row.token, expiresAt: row.expires_at } : null };
  } catch (err) {
    return householdError("load the invite link", err, "0004_invites.sql");
  }
}

/** Admin only. Makes a new link and turns off the old one. */
export async function createInvite(householdId: string): Promise<WriteResult<Invite>> {
  try {
    const { data, error } = await (await client()).rpc("create_invite", { h: householdId });
    if (error) throw error;
    const row = (data as { token: string; expires_at: string }[])[0];
    return { ok: true, value: { token: row.token, expiresAt: row.expires_at } };
  } catch (err) {
    return householdError("make an invite link", err, "0004_invites.sql");
  }
}

/** Admin only. Turns off the household's invite link. */
export async function revokeInvites(householdId: string): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("revoke_invites", { h: householdId });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return householdError("turn off the invite link", err, "0004_invites.sql");
  }
}

export type InvitePreview =
  | { status: "invalid" | "expired" | "revoked" }
  | {
      status: "ok";
      householdName: string;
      alreadyMember: boolean;
      inOtherHousehold: boolean;
      /** Names an admin added who haven't joined yet; the person joining may be one of them. */
      placeholders: { id: string; name: string }[];
    };

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What the join page shows. A malformed token is just "invalid", without asking the database. */
export async function invitePreview(getDb: Db, token: string): Promise<WriteResult<InvitePreview>> {
  if (!UUID_RE.test(token)) return { ok: true, value: { status: "invalid" } };
  try {
    const { data, error } = await (await getDb()).rpc("invite_preview", { t: token });
    if (error) throw error;
    const d = data as {
      status: "ok" | "invalid" | "expired" | "revoked";
      household_name?: string;
      already_member?: boolean;
      in_other_household?: boolean;
      placeholders?: { id: string; name: string }[];
    };
    if (d.status !== "ok") return { ok: true, value: { status: d.status } };
    return {
      ok: true,
      value: {
        status: "ok",
        householdName: d.household_name!,
        alreadyMember: !!d.already_member,
        inOtherHousehold: !!d.in_other_household,
        placeholders: d.placeholders ?? [],
      },
    };
  } catch (err) {
    return householdError("check the invite link", err, "0004_invites.sql");
  }
}

/** The token in a "/join/<token>" path, or null. */
export function inviteTokenFromPath(path: string): string | null {
  const m = /^\/join\/([^/?#]+)$/.exec(path);
  return m && UUID_RE.test(m[1]) ? m[1] : null;
}

/**
 * For the sign-in page: the invited household's name, readable while signed out (0006). Null when
 * the link doesn't work or anything fails; the page then uses generic wording, never an error.
 */
export async function inviteHouseholdName(getDb: Db, token: string): Promise<string | null> {
  try {
    const { data, error } = await (await getDb()).rpc("invite_household_name", { t: token });
    return error ? null : ((data as string | null) ?? null);
  } catch {
    return null;
  }
}

/** Join by claiming a placeholder (`claimMemberId`) or as someone new (`newName`). */
export async function acceptInvite(
  token: string,
  join: { claimMemberId: string } | { newName: string },
): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("accept_invite", {
      t: token,
      claim_member: "claimMemberId" in join ? join.claimMemberId : null,
      new_name: "newName" in join ? join.newName : null,
    });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    const hint = (err as { hint?: string })?.hint;
    if (hint === "already_in_household") {
      return { ok: false, error: "You're already in another household. Settle supports one household per person for now." };
    }
    return householdError("join the household", err, "0004_invites.sql");
  }
}
