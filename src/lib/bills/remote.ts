import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../supabase/client";
import { errorText, forUsers, isConfigProblem } from "../supabase/env";
import { failed, type WriteResult } from "../supabase/writes";
import type { Category, Role } from "../settlement/types";
import type { BillFields } from "./schedule";
import type { Bill, BillBoard, BillNotification, BillPayment, RepeatMonths } from "./types";

// Supabase-backed bills (0010_bills.sql). This is the only file in bills/ that talks to the database.

async function client() {
  return createClient();
}

type BillRow = {
  id: string;
  title: string;
  category: Category;
  amount_cents: number;
  repeat_months: RepeatMonths | null;
  due_date: string;
  due_day: number;
  owner_id: string;
  split_among: string[] | null;
  remind_days: number[];
  snoozed_until: string | null;
  paid_on: string | null;
  created_by: string;
};

const billFromRow = (r: BillRow): Bill => ({
  id: r.id,
  title: r.title,
  category: r.category,
  amountCents: r.amount_cents,
  repeatMonths: r.repeat_months,
  dueDate: r.due_date,
  dueDay: r.due_day,
  ownerId: r.owner_id,
  ...(r.split_among ? { splitAmong: r.split_among } : {}),
  remindDays: r.remind_days,
  ...(r.snoozed_until ? { snoozedUntil: r.snoozed_until } : {}),
  ...(r.paid_on ? { paidOn: r.paid_on } : {}),
  createdBy: r.created_by,
});

/** Only the columns 0010 lets people write directly; paid_on and snoozed_until change through functions. */
const fieldsToRow = (f: BillFields) => ({
  title: f.title,
  category: f.category,
  amount_cents: f.amountCents,
  repeat_months: f.repeatMonths,
  due_date: f.dueDate,
  due_day: f.dueDay,
  owner_id: f.ownerId,
  split_among: f.splitAmong ?? null,
  remind_days: f.remindDays,
});

export type LoadResult =
  | { status: "ok"; board: BillBoard }
  | { status: "no-household" }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

const MISSING = forUsers("Settle isn't fully set up yet. Try again later.", "The bills tables are missing. Run supabase/migrations/0010_bills.sql in the Supabase SQL editor.");

/** Pass the server client from server components, or the browser client from the browser. */
export async function loadBillBoard(getDb: () => SupabaseClient | Promise<SupabaseClient>): Promise<LoadResult> {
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
    const [household, members, exemptions, bills, payments, notifications] = await Promise.all([
      db.from("households").select("id, name").eq("id", h).single(),
      db.from("members").select("id, name, role, user_id").eq("household_id", h).order("created_at"),
      db.from("exemptions").select("member_id, category"),
      db.from("bills").select("*").eq("household_id", h).order("due_date").order("created_at"),
      db
        .from("bill_payments")
        .select("id, bill_id, title, paid_by, amount_cents, due_on, paid_on")
        .eq("household_id", h)
        .order("created_at", { ascending: false })
        .limit(50),
      db
        .from("notifications")
        .select("id, kind, bill_id, body, read_at, created_at")
        .eq("member_id", me.id)
        .in("kind", ["bill_assigned", "bill_paid"])
        .order("created_at", { ascending: false })
        .limit(20),
    ]);
    if (bills.error?.code === "PGRST205" || notifications.error?.code === "42703") throw new Error(MISSING);
    for (const r of [household, members, exemptions, bills, payments, notifications]) if (r.error) throw r.error;

    const memberIds = new Set(members.data!.map((m) => m.id));
    return {
      status: "ok",
      board: {
        householdId: h,
        householdName: household.data!.name,
        viewerId: me.id,
        members: members.data!.map((m) => ({ id: m.id, name: m.name, role: m.role as Role, joined: m.user_id !== null })),
        exemptions: exemptions
          .data!.filter((x) => memberIds.has(x.member_id))
          .map((x) => ({ memberId: x.member_id, category: x.category as Category })),
        bills: (bills.data as BillRow[]).map(billFromRow),
        payments: payments.data!.map(
          (p): BillPayment => ({
            id: p.id,
            ...(p.bill_id ? { billId: p.bill_id } : {}),
            title: p.title,
            paidBy: p.paid_by,
            amountCents: p.amount_cents,
            dueOn: p.due_on,
            paidOn: p.paid_on,
          }),
        ),
        notifications: notifications.data!.map(
          (n): BillNotification => ({
            id: n.id,
            kind: n.kind,
            ...(n.bill_id ? { billId: n.bill_id } : {}),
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

/** Messages for the `hint`s raised in 0010_bills.sql. */
const BILL_ERRORS: Record<string, string> = {
  signed_out: "You've been signed out. Sign in again, then try once more.",
  bill_gone: "That bill no longer exists. Reload to see the latest.",
  not_owner: "Only the person who pays this bill can do that; it may have been reassigned. Reload to see the latest.",
  bad_date: "Your device's date looks wrong, so this couldn't be saved. Check the date and time settings.",
  already_paid: "That bill is already paid. Reload to see the latest.",
  bad_amount: "Enter an amount above $0.",
  not_in_household: "Everyone on the bill must be in this household. Reload to see who's in it now.",
};

function billError(what: string, e: unknown): { ok: false; error: string } {
  const err = e as { code?: string; hint?: string };
  if (err?.hint && BILL_ERRORS[err.hint]) return { ok: false, error: BILL_ERRORS[err.hint] };
  // Table or function not found: the migration hasn't been run on this project.
  if (err?.code === "PGRST202" || err?.code === "PGRST205") {
    return { ok: false, error: `Couldn't ${what}: ${forUsers("Settle isn't fully set up yet. Try again later.", `run supabase/migrations/0010_bills.sql in the Supabase SQL editor first.`)}` };
  }
  return failed(what, e);
}

const GONE = "That bill no longer exists, or only the person who added it (or an Admin) can change it. Reload to see the latest.";

export async function insertBill(householdId: string, createdBy: string, f: BillFields): Promise<WriteResult> {
  try {
    const { error } = await (await client())
      .from("bills")
      .insert({ ...fieldsToRow(f), household_id: householdId, created_by: createdBy });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return billError("add the bill", err);
  }
}

export async function updateBill(id: string, f: BillFields): Promise<WriteResult> {
  try {
    const { data, error } = await (await client()).from("bills").update(fieldsToRow(f)).eq("id", id).select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE };
    return { ok: true, value: undefined };
  } catch (err) {
    return billError("save the bill", err);
  }
}

export async function deleteBill(id: string): Promise<WriteResult> {
  try {
    const { data, error } = await (await client()).from("bills").delete().eq("id", id).select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE };
    return { ok: true, value: undefined };
  } catch (err) {
    return billError("delete the bill", err);
  }
}

/** Logs the expense, records the payment and moves the due date on, in one step on the server (pay_bill). */
export async function payBill(billId: string, today: string, amountCents: number): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("pay_bill", { p_bill: billId, p_today: today, p_amount_cents: amountCents });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return billError("mark it paid", err);
  }
}

export async function snoozeBill(billId: string, until: string): Promise<WriteResult> {
  try {
    const { error } = await (await client()).rpc("snooze_bill", { p_bill: billId, p_until: until });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return billError("snooze the reminder", err);
  }
}
