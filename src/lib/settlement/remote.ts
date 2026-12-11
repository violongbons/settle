import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../supabase/client";
import { errorText, forUsers, isConfigProblem } from "../supabase/env";
import { failed, type WriteResult } from "../supabase/writes";
import { isCode, normalizeCode } from "./codes";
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
      throw new Error(forUsers("Settle isn't fully set up yet. Try again later.", "The settlements table is missing. Run supabase/migrations/0002_settlements.sql in the Supabase SQL editor."));
    }
    for (const r of [members, expenses, exemptions, settlements]) if (r.error) throw r.error;

    // Which expenses came from marking a bill paid. Only a label, so a failure here doesn't stop the
    // ledger loading; the expense list says the labels are missing instead.
    const billPayments = await db.from("bill_payments").select("expense_id").eq("household_id", household.id).not("expense_id", "is", null);
    const fromBill = new Set(billPayments.error ? [] : (billPayments.data as { expense_id: string }[]).map((r) => r.expense_id));

    const memberIds = new Set(members.data!.map((m) => m.id));
    return {
      status: "ok",
      ledger: {
        householdId: household.id,
        householdName: household.name,
        viewerId: me.id,
        // user_id is reduced to "joined" so other people's account ids never reach the page.
        members: members.data!.map((m) => ({ id: m.id, name: m.name, role: m.role as Role, joined: m.user_id !== null })),
        expenses: (expenses.data as ExpenseRow[]).map((r) => ({ ...fromRow(r), ...(fromBill.has(r.id) ? { fromBill: true } : {}) })),
        exemptions: exemptions
          .data!.filter((x) => memberIds.has(x.member_id))
          .map((x) => ({ memberId: x.member_id, category: x.category as Category })),
        payments: (settlements.data as SettlementRow[]).map(paymentFromRow),
        ...(billPayments.error ? { billLabelsMissing: true } : {}),
      },
    };
  } catch (e) {
    const message = errorText(e, "Something went wrong on Settle's end.");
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
      return { ok: false, error: `Couldn't ${what}: ${forUsers("Settle isn't fully set up yet. Try again later.", `run supabase/migrations/0007_forgiveness.sql in the Supabase SQL editor first.`)}` };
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
  invite_unavailable: "This invite code no longer works. Ask whoever sent it for a new one.",
  name_taken: "Someone just claimed that name. Pick another, or join as someone new.",
  // 0012_join_with_code.sql
  needs_email: "You joined without an email, so you can't create a household. Sign out, then sign in with your email to make one.",
  not_joined: "They haven't joined yet. Send them the invite code instead.",
  has_email: "They sign in with their email, so they don't need a code. They can sign in on any device.",
  code_unavailable: "This code no longer works. Codes work once, for 24 hours. Ask for a new one.",
};

function householdError(what: string, e: unknown, migration = "0003_membership.sql"): { ok: false; error: string } {
  const err = e as { code?: string; hint?: string; message?: string };
  if (err?.hint && HOUSEHOLD_ERRORS[err.hint]) return { ok: false, error: HOUSEHOLD_ERRORS[err.hint] };
  // PostgREST's "function not found": the migration hasn't been run on this project.
  if (err?.code === "PGRST202") {
    return { ok: false, error: `Couldn't ${what}: ${forUsers("Settle isn't fully set up yet. Try again later.", `run supabase/migrations/${migration} in the Supabase SQL editor first.`)}` };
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

// ---- invites and new device codes (0004_invites.sql, 0012_join_with_code.sql) ----

type Db = () => SupabaseClient | Promise<SupabaseClient>;

/** `code` is stored form (ABCDEFGH); show it with formatCode(). */
export type Invite = { code: string; expiresAt: string };

const JOIN_MIGRATION = "0012_join_with_code.sql";

/** Admin only. The household's working invite code, or null if there isn't one. */
export async function activeInvite(getDb: Db, householdId: string): Promise<WriteResult<Invite | null>> {
  try {
    const { data, error } = await (await getDb()).rpc("active_invite", { h: householdId });
    if (error) throw error;
    const row = (data as { code?: string; expires_at: string }[])[0];
    // Before 0012 the function returns a uuid token instead; say which migration fixes it.
    if (row && !row.code) throw { code: "PGRST202" };
    return { ok: true, value: row ? { code: row.code!, expiresAt: row.expires_at } : null };
  } catch (err) {
    return householdError("load the invite code", err, JOIN_MIGRATION);
  }
}

/** Admin only. Makes a new code and turns off the old one. */
export async function createInvite(householdId: string): Promise<WriteResult<Invite>> {
  try {
    const { data, error } = await (await client()).rpc("create_invite", { h: householdId });
    if (error) throw error;
    const row = (data as { code?: string; expires_at: string }[])[0];
    if (!row?.code) throw { code: "PGRST202" };
    return { ok: true, value: { code: row.code, expiresAt: row.expires_at } };
  } catch (err) {
    return householdError("make an invite code", err, JOIN_MIGRATION);
  }
}

/** Admin only. Turns off the household's invite code. */
export async function revokeInvites(householdId: string): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("revoke_invites", { h: householdId });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return householdError("turn off the invite code", err, "0004_invites.sql");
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

/** What the join page shows for an invite code. Works signed out. A malformed code is "invalid" without asking the database. */
export async function invitePreview(getDb: Db, code: string): Promise<WriteResult<InvitePreview>> {
  if (!isCode(code)) return { ok: true, value: { status: "invalid" } };
  try {
    const { data, error } = await (await getDb()).rpc("invite_preview", { c: normalizeCode(code) });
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
    return householdError("check the code", err, JOIN_MIGRATION);
  }
}

export type DeviceCodePreview =
  | { status: "invalid" | "expired" | "used" }
  | { status: "ok"; memberName: string; householdName: string; callerInHousehold: boolean };

/** What the join page shows for a new device code. Works signed out. */
export async function deviceCodePreview(getDb: Db, code: string): Promise<WriteResult<DeviceCodePreview>> {
  if (!isCode(code)) return { ok: true, value: { status: "invalid" } };
  try {
    const { data, error } = await (await getDb()).rpc("device_code_preview", { c: normalizeCode(code) });
    if (error) throw error;
    const d = data as {
      status: "ok" | "invalid" | "expired" | "used";
      member_name?: string;
      household_name?: string;
      caller_in_household?: boolean;
    };
    if (d.status !== "ok") return { ok: true, value: { status: d.status } };
    return {
      ok: true,
      value: {
        status: "ok",
        memberName: d.member_name!,
        householdName: d.household_name!,
        callerInHousehold: !!d.caller_in_household,
      },
    };
  } catch (err) {
    return householdError("check the code", err, JOIN_MIGRATION);
  }
}

/**
 * Makes sure this browser has a session, signing in anonymously (no email) if it hasn't.
 * Only called when someone presses Join, never on page load, so link previews in a group chat
 * don't create accounts.
 */
async function ensureSession(db: SupabaseClient): Promise<void> {
  const { data } = await db.auth.getClaims();
  if (data?.claims) return;
  const { error } = await db.auth.signInAnonymously();
  if (error) throw error;
}

/** Messages for errors while joining, on top of HOUSEHOLD_ERRORS. */
function joinError(what: string, err: unknown): { ok: false; error: string } {
  const e = err as { code?: string; hint?: string };
  if (e?.code === "anonymous_provider_disabled") {
    return {
      ok: false,
      error:
        forUsers(
          "Joining with a code isn't working right now. Ask your household to try again later.",
          "Joining with a code isn't switched on for this Settle project yet. Whoever set it up needs to turn on anonymous sign-ins in Supabase (see the README).",
        ),
    };
  }
  if (e?.code === "over_request_rate_limit") {
    return { ok: false, error: "Too many people joined from this network in the last hour. Try again later." };
  }
  if (e?.hint === "already_in_household") {
    return {
      ok: false,
      error: "This device is already signed in to a household. Sign out first, then open the code again.",
    };
  }
  return householdError(what, err, JOIN_MIGRATION);
}

/** Join by claiming a placeholder (`claimMemberId`) or as someone new (`newName`). Signs in anonymously first if needed. */
export async function acceptInvite(
  code: string,
  join: { claimMemberId: string } | { newName: string },
): Promise<WriteResult> {
  try {
    const db = await client();
    await ensureSession(db);
    const { error } = await db.rpc("accept_invite", {
      c: normalizeCode(code),
      claim_member: "claimMemberId" in join ? join.claimMemberId : null,
      new_name: "newName" in join ? join.newName : null,
    });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return joinError("join the household", err);
  }
}

/** Use a new device code: moves its member onto this browser. Signs in anonymously first if needed. */
export async function redeemDeviceCode(code: string): Promise<WriteResult> {
  try {
    const db = await client();
    await ensureSession(db);
    const { error } = await db.rpc("redeem_device_code", { c: normalizeCode(code) });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return joinError("move to this device", err);
  }
}

/** For yourself, or (Admins) for anyone who joined without an email. Turns off their previous code. */
export async function createDeviceCode(memberId: string): Promise<WriteResult<Invite>> {
  try {
    const { data, error } = await (await client()).rpc("create_device_code", { m: memberId });
    if (error) throw error;
    const row = (data as { code: string; expires_at: string }[])[0];
    return { ok: true, value: { code: row.code, expiresAt: row.expires_at } };
  } catch (err) {
    const hint = (err as { hint?: string })?.hint;
    if (hint === "not_admin") return { ok: false, error: "Only an admin can make a code for someone else." };
    return householdError("make a new device code", err, JOIN_MIGRATION);
  }
}
