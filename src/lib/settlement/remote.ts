import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../supabase/client";
import type { Category, Expense, Ledger, Payment } from "./types";

// Supabase-backed ledger. This is the only file in settlement/ that talks to the database.
// Until households are tied to members (auth phase 2) there is no "current household", so we load the oldest one.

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
};

const paymentFromRow = (r: SettlementRow): Payment => ({
  id: r.id,
  fromId: r.from_id,
  toId: r.to_id,
  cents: r.amount_cents,
  recordedBy: r.recorded_by,
});

export type LoadResult =
  | { status: "ok"; ledger: Ledger }
  | { status: "no-household" }
  | { status: "error"; message: string };

/** Pass the server client from server components, or the browser client from the browser. */
export async function loadLedger(getDb: () => SupabaseClient | Promise<SupabaseClient>): Promise<LoadResult> {
  try {
    const db = await getDb();

    const { data: household, error: hErr } = await db
      .from("households")
      .select("id, name")
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (hErr) throw hErr;
    if (!household) return { status: "no-household" };

    const [members, expenses, exemptions, settlements] = await Promise.all([
      db.from("members").select("id, name").eq("household_id", household.id).order("created_at"),
      db.from("expenses").select("*").eq("household_id", household.id).order("date"),
      // exemptions has no household column; scope it through its members below.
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
        members: members.data!,
        expenses: (expenses.data as ExpenseRow[]).map(fromRow),
        exemptions: exemptions
          .data!.filter((x) => memberIds.has(x.member_id))
          .map((x) => ({ memberId: x.member_id, category: x.category as Category })),
        payments: (settlements.data as SettlementRow[]).map(paymentFromRow),
      },
    };
  } catch (e) {
    return { status: "error", message: e instanceof Error ? e.message : "Couldn't reach the database." };
  }
}

export type WriteResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

const failed = (what: string, e: unknown): { ok: false; error: string } => ({
  ok: false,
  error: `Couldn't ${what}: ${e instanceof Error ? e.message : (e as { message?: string })?.message ?? "unknown error"}`,
});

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
      })
      .select()
      .single();
    if (error) throw error;
    return { ok: true, value: paymentFromRow(data as SettlementRow) };
  } catch (err) {
    return failed("save the payment", err);
  }
}

const GONE ="That expense no longer exists, or only the person who entered it can change it. Reload to see the latest.";

// Both writes also match entered_by, so a stale tab can't change someone else's row.
// This is a client-side guard, not security: real enforcement needs auth + RLS (see architecture doc).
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
