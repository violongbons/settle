// Stories 1 and 10: quick start with defaults, and household setup & conventions.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { validateDraft as validateBill } from "../src/lib/bills/schedule";
import { hasAnything } from "../src/lib/calendar/events";
import { validateDraft as validateChore } from "../src/lib/chores/rotation";
import { calculateSettlement, computeTotals, participantsFor, splitCents } from "../src/lib/settlement/calculate";
import { createExpense, validateDraft as validateExpense } from "../src/lib/settlement/expenses";
import { activeInvite, inviteTokenFromPath } from "../src/lib/settlement/remote";
import { billBoard, choreBoard, ledger, members, owedBy } from "./helpers";

/** A household right after creation: just the creator (Admin), nothing configured. */
const fresh = () => ledger({ members: [members[0]] });
const twoPeople = () => ledger({ members: members.slice(0, 2) });
const expenseDraft = { title: "Groceries", amount: "40", date: "2026-11-02", category: "groceries" as const, payerId: "alex" };

describe("Story 1: Quick start with default settings", () => {
  test("AC1: a brand-new household opens to empty states, not a setup step", () => {
    // The page itself (one create-household form, no wizard) isn't rendered by these tests.
    const l = fresh();
    assert.deepEqual(computeTotals(l), { status: "empty" });
    assert.deepEqual(calculateSettlement(l), { status: "empty" });
    assert.equal(hasAnything({ ledger: l, chores: choreBoard({ chores: [] }), bills: billBoard({ bills: [] }) }), false);
  });

  test("AC2: with default settings, expenses, chores and bills all work without configuration", () => {
    const l = twoPeople();
    assert.equal(validateExpense(l, expenseDraft).ok, true);
    const board = choreBoard({ members: l.members, chores: [] });
    assert.equal(validateChore(board, { title: "Trash", kind: "rotating", intervalDays: 7, order: ["alex", "priya"], dueDate: "2026-11-20" }).ok, true);
    const bills = billBoard({ members: l.members, bills: [] });
    assert.equal(validateBill(bills, { title: "Internet", amount: "64", category: "internet", repeatMonths: 1, dueDate: "2026-11-20", ownerId: "alex", remindDays: [] }).ok, true);
  });

  test("AC3: right after creating a household, I can log an expense with no further setup", () => {
    // Creating the household and inviting are database calls (create_household, create_invite).
    const r = createExpense(fresh(), "alex", expenseDraft);
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.ledger.expenses.length, 1);
  });

  test("AC4 (negative): something that needs configuring is blocked with a prompt to configure it", () => {
    // Everyone is exempt from groceries, so there's no default split: the form asks who to split with.
    const l = ledger({ members: members.slice(0, 2), exemptions: [{ memberId: "alex", category: "groceries" }, { memberId: "priya", category: "groceries" }] });
    const r = validateExpense(l, expenseDraft);
    assert.equal(r.ok, false);
    if (!r.ok) assert.equal(r.fieldErrors.splitAmong, "Everyone is exempt from groceries. Pick people to split with.");
  });
});

describe("Story 10: Household setup & conventions", () => {
  test("AC1: members can be added with an invite link", () => {
    // Adding by email isn't built; the invite link is. The database call is faked here.
    const token = "0b6c1f0e-7a2d-4c3e-9f10-2a5b6c7d8e9f";
    const db = { rpc: async () => ({ data: [{ token, expires_at: "2026-12-15T00:00:00Z" }], error: null }) } as unknown as SupabaseClient;
    return activeInvite(() => db, "house-1").then((r) => {
      assert.deepEqual(r, { ok: true, value: { token, expiresAt: "2026-12-15T00:00:00Z" } });
      assert.equal(inviteTokenFromPath(`/join/${token}`), token);
      assert.equal(inviteTokenFromPath("/join/not-a-token"), null);
    });
  });

  test("AC2: a new household defaults to equal expense sharing", () => {
    // The Admin/Member roles are set by create_household() in the database (0003_membership.sql).
    const l = ledger();
    assert.equal(participantsFor({ category: "rent" }, l.members, l.exemptions).length, 4);
    assert.deepEqual(splitCents(10000, 4), [2500, 2500, 2500, 2500]);
  });

  test("AC4: members can opt out of specific categories without breaking anything", () => {
    const l = ledger({
      exemptions: [{ memberId: "sam", category: "internet" }],
      expenses: [
        { id: "net", title: "Internet", date: "2026-11-05", category: "internet", payerId: "priya", enteredBy: "priya", amountCents: 6000 },
        { id: "rent", title: "Rent", date: "2026-11-01", category: "rent", payerId: "alex", enteredBy: "alex", amountCents: 200000 },
      ],
    });
    const t = computeTotals(l);
    assert.equal(t.status, "ok");
    if (t.status !== "ok") return;
    assert.equal(owedBy(t.totals, "sam"), 50000, "rent only");
    assert.equal(t.totals.reduce((s, x) => s + x.netCents, 0), 0, "balances still add up");
  });

  test("AC7 (negative): skipping conventions uses the defaults", () => {
    const l = ledger({ exemptions: [] });
    const r = createExpense(l, "alex", { ...expenseDraft, amount: "100" });
    assert.equal(r.ok, true);
    if (!r.ok) return;
    const t = computeTotals(r.ledger);
    assert.equal(t.status, "ok");
    if (t.status === "ok") for (const m of l.members) assert.equal(owedBy(t.totals, m.id), 2500);
  });
});
