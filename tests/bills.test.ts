// Story 6: Bills & subscriptions tracking.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { afterPayment, billStatus, canPay, dueDatesBetween, reminderActive, snoozeUntil, validateDraft, type BillDraft } from "../src/lib/bills/schedule";
import { computeTotals } from "../src/lib/settlement/calculate";
import { sharesFor, updateExpense } from "../src/lib/settlement/expenses";
import { bill, billBoard, ledger, owedBy, TODAY } from "./helpers";

const draft = (over: Partial<BillDraft> = {}): BillDraft => ({
  title: "Electric",
  amount: "120",
  category: "utilities",
  repeatMonths: 1,
  dueDate: "2026-12-05",
  ownerId: "sam",
  remindDays: [],
  ...over,
});

describe("Story 6: Bills & subscriptions tracking", () => {
  test("AC1: a bill keeps its due date, who's responsible, and how it's split", () => {
    // The page sorts open bills by due date (BillsApp.tsx); this checks the data the list is built from.
    const r = validateDraft(billBoard(), draft({ splitAmong: ["sam", "priya"] }));
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.fields.dueDate, "2026-12-05");
    assert.equal(r.fields.ownerId, "sam");
    assert.deepEqual(r.fields.splitAmong, ["sam", "priya"]);
    assert.deepEqual(sharesFor(ledger(), r.fields), [
      { memberId: "priya", cents: 6000 },
      { memberId: "sam", cents: 6000 },
    ]);
  });

  test("AC2: reminders (1 week before, 1 day before) are saved with the bill", () => {
    const r = validateDraft(billBoard(), draft({ remindDays: [1, 7, 7] }));
    assert.equal(r.ok, true);
    if (r.ok) assert.deepEqual(r.fields.remindDays, [7, 1]);
  });

  test("AC3 (in-app part): once the reminder point arrives, the bill is highlighted and the person who pays is reminded", () => {
    // Due Nov 20, reminders 7 and 1 days before; today is Nov 15. Push/email is deferred.
    const b = bill();
    assert.equal(billStatus(b, TODAY), "soon");
    assert.equal(reminderActive(b, "priya", TODAY), true);
    assert.equal(reminderActive(b, "alex", TODAY), false, "only the person who pays gets the reminder");
    assert.equal(billStatus(b, "2026-11-10"), "upcoming", "not highlighted before the first reminder point");
  });

  test("AC4: snoozing postpones the reminder", () => {
    const b = bill();
    const until = snoozeUntil(b, TODAY);
    assert.equal(until, "2026-11-19", "waits for the next reminder point, 1 day before");
    const snoozed = { ...b, snoozedUntil: until };
    assert.equal(reminderActive(snoozed, "priya", TODAY), false);
    assert.equal(reminderActive(snoozed, "priya", "2026-11-19"), true);
  });

  test("AC5: a one-time bill has one date and no reminders after it's paid", () => {
    const once = bill({ repeatMonths: null, dueDate: "2026-11-25", dueDay: 25 });
    assert.deepEqual(dueDatesBetween(once, "2026-11-01", "2027-12-31"), ["2026-11-25"]);
    const paid = afterPayment(once, TODAY);
    assert.equal(paid.paidOn, TODAY);
    assert.equal(paid.dueDate, "2026-11-25", "the date doesn't move on");
    assert.equal(reminderActive(paid, "priya", "2026-11-24"), false);
  });

  test("AC6 (negative): a bill past its due date stays listed and is marked overdue, not upcoming", () => {
    const late = bill({ dueDate: "2026-11-10", dueDay: 10 });
    assert.equal(billStatus(late, TODAY), "overdue");
    assert.equal(reminderActive(late, "priya", TODAY), true, "still shown to the person who pays");
  });

  test("AC7 (added during build): paying moves a recurring bill to its next due date, split the way the bill says", () => {
    // The expense itself is written by pay_bill() in the database (0010_bills.sql); this checks the app's side.
    const b = bill({ snoozedUntil: "2026-11-19", splitAmong: ["priya", "alex"] });
    assert.equal(canPay(billBoard(), b, "priya").ok, true);
    assert.equal(canPay(billBoard(), b, "alex").ok, false, "only the person who pays marks it paid");
    const next = afterPayment(b, TODAY);
    assert.equal(next.dueDate, "2026-12-20");
    assert.equal(next.snoozedUntil, undefined);
    assert.deepEqual(sharesFor(ledger(), b).map((s) => s.memberId), ["alex", "priya"]);
  });
});

describe("Bills in the settlement summary", () => {
  // pay_bill() adds the expense in the database (0010); these check what the settlement side does with it.
  const paid = { id: "net-12", title: "Internet", date: TODAY, category: "internet" as const, payerId: "priya", enteredBy: "priya", amountCents: 6000, fromBill: true };

  test("a paid bill counts in the balances like any other expense", () => {
    const t = computeTotals(ledger({ expenses: [paid] }));
    assert.equal(t.status, "ok");
    if (t.status === "ok") for (const id of ["alex", "priya", "devon", "sam"]) assert.equal(owedBy(t.totals, id), 1500);
  });

  test("editing an expense that came from a bill keeps its Bill label", () => {
    const r = updateExpense(ledger({ expenses: [paid] }), "priya", "net-12", { title: "Internet", amount: "64", date: TODAY, category: "internet", payerId: "priya" });
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.ledger.expenses[0].fromBill, true);
  });
});
