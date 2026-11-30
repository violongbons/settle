// Stories 3, 4 and 11: exemptions, the settlement summary, and expense entry.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { calculateSettlement, canForgive, computeTotals, isForgivable, participantsFor } from "../src/lib/settlement/calculate";
import { createExpense, deleteExpense, sharesFor, updateExpense, type ExpenseDraft } from "../src/lib/settlement/expenses";
import { fullLedger, tinyLedger } from "../src/lib/settlement/fixtures";
import { describeTransfer } from "../src/lib/settlement/format";
import { recordForgiveness } from "../src/lib/settlement/payments";
import { summaryFor } from "../src/lib/settlement/summary";
import type { Expense } from "../src/lib/settlement/types";
import { ledger, owedBy } from "./helpers";

const exp = (id: string, category: Expense["category"], payerId: string, amountCents: number): Expense => ({
  id,
  title: id,
  date: "2026-11-01",
  category,
  payerId,
  enteredBy: payerId,
  amountCents,
});
const devonOffGroceries = [{ memberId: "devon", category: "groceries" as const }];

describe("Story 3: Category-specific expense exemptions", () => {
  test("AC1: a roommate exempt from a category no longer pays for it", () => {
    const t = computeTotals(ledger({ exemptions: devonOffGroceries, expenses: [exp("groc", "groceries", "alex", 12000)] }));
    assert.equal(t.status, "ok");
    if (t.status !== "ok") return;
    assert.equal(owedBy(t.totals, "devon"), 0);
  });

  test("AC2: the split is recalculated among the remaining people", () => {
    const t = computeTotals(ledger({ exemptions: devonOffGroceries, expenses: [exp("groc", "groceries", "alex", 12000)] }));
    assert.equal(t.status, "ok");
    if (t.status !== "ok") return;
    for (const id of ["alex", "priya", "sam"]) assert.equal(owedBy(t.totals, id), 4000);
  });

  test("AC3: someone exempt from groceries still pays their share of utilities", () => {
    const t = computeTotals(ledger({ exemptions: devonOffGroceries, expenses: [exp("power", "utilities", "alex", 10000)] }));
    assert.equal(t.status, "ok");
    if (t.status !== "ok") return;
    assert.equal(owedBy(t.totals, "devon"), 2500);
  });

  test("AC4 (negative): an exemption for one category doesn't carry over to any other category", () => {
    const l = ledger({ exemptions: devonOffGroceries });
    for (const category of ["rent", "utilities", "internet", "streaming"] as const) {
      const ids = participantsFor({ category }, l.members, l.exemptions).map((m) => m.id);
      assert.ok(ids.includes("devon"), `Devon should still share ${category}`);
    }
  });
});

describe("Story 4: Settlement summary", () => {
  test("AC1: with 3+ months of expenses and active exemptions, each person's total paid vs. owed is shown", () => {
    assert.ok(fullLedger.exemptions.length > 0);
    const r = calculateSettlement(fullLedger);
    assert.equal(r.status, "ok");
    if (r.status !== "ok") return;
    assert.ok(r.monthsCovered >= 3);
    assert.deepEqual(r.totals.map((t) => t.memberId).sort(), fullLedger.members.map((m) => m.id).sort());
    const paid = r.totals.reduce((s, t) => s + t.paidCents, 0);
    const owed = r.totals.reduce((s, t) => s + t.owedCents, 0);
    assert.equal(paid, owed, "everything paid is owed by someone");
  });

  test('AC2: net balances read "Person A owes Person B $247"', () => {
    assert.equal(describeTransfer({ fromId: "alex", toId: "priya", cents: 24700 }, ledger().members), "Alex owes Priya $247");
    const r = calculateSettlement(fullLedger);
    assert.equal(r.status, "ok");
    if (r.status !== "ok") return;
    assert.ok(r.transfers.length > 0);
    for (const t of r.transfers) assert.match(describeTransfer(t, fullLedger.members), /^\w+ owes \w+ \$[\d,]+(\.\d{2})?$/);
  });

  test("AC3: balances of $5 or less can be forgiven, but only by the person owed", () => {
    const r = calculateSettlement(fullLedger);
    assert.equal(r.status, "ok");
    if (r.status !== "ok") return;
    const small = r.transfers.find(isForgivable);
    const large = r.transfers.find((t) => !isForgivable(t));
    assert.ok(small && large, "the sample ledger has one balance under $5 and one over");

    assert.equal(canForgive(small, small.toId), true);
    assert.equal(canForgive(small, small.fromId), false);
    assert.equal(recordForgiveness(fullLedger, small.fromId, small).ok, false, "the person who owes can't forgive");
    const done = recordForgiveness(fullLedger, small.toId, small);
    assert.equal(done.ok, true);
    if (done.ok) assert.equal(done.ledger.payments!.at(-1)!.kind, "forgiven");

    assert.equal(recordForgiveness(fullLedger, large.toId, large).ok, false, "over $5 can't be forgiven");
  });

  test("AC4 (negative): with less than 3 months of expenses, no summary is generated", () => {
    const r = calculateSettlement(tinyLedger);
    assert.equal(r.status, "insufficient-history");
    assert.ok(!("transfers" in r));
  });
});

describe("Story 11: Expense entry", () => {
  const draft = (over: Partial<ExpenseDraft> = {}): ExpenseDraft => ({
    title: "Groceries",
    amount: "90.00",
    date: "2026-11-02",
    category: "groceries",
    payerId: "alex",
    ...over,
  });

  test("AC1: an added expense appears in the shared list with each person's share", () => {
    const r = createExpense(ledger(), "alex", draft({ splitAmong: ["alex", "priya", "devon"] }));
    assert.equal(r.ok, true);
    if (!r.ok) return;
    const e = r.ledger.expenses.at(-1)!;
    assert.equal(e.title, "Groceries");
    assert.equal(e.amountCents, 9000);
    assert.deepEqual(sharesFor(r.ledger, e), [
      { memberId: "alex", cents: 3000 },
      { memberId: "priya", cents: 3000 },
      { memberId: "devon", cents: 3000 },
    ]);
  });

  test("AC2: every member sees every expense, and a personal summary shows only their own balances", () => {
    const l = ledger({ expenses: [exp("rent", "rent", "alex", 200000), exp("net", "internet", "priya", 8000)] });
    const totals = computeTotals(l);
    const mine = summaryFor(totals, "devon", l.members);
    assert.equal(mine.status, "ok");
    if (mine.status !== "ok") return;
    assert.equal(mine.totals.memberId, "devon");
    assert.equal(mine.totals.paidCents, 0);
    assert.equal(mine.totals.owedCents, 52000);
    assert.equal(mine.totals.netCents, -52000);
    assert.ok(mine.lines.length > 0);
    for (const line of mine.lines) assert.ok(line.transfer.fromId === "devon" || line.transfer.toId === "devon");
    assert.equal(l.expenses.length, 2, "the shared list is the same ledger for everyone");
  });

  test("AC3: editing an expense updates the list and every summary", () => {
    const l = ledger({ expenses: [exp("groc", "groceries", "alex", 8000)] });
    const r = updateExpense(l, "alex", "groc", draft({ amount: "120" }));
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.equal(r.ledger.expenses[0].amountCents, 12000);
    const t = computeTotals(r.ledger);
    assert.equal(t.status, "ok");
    if (t.status === "ok") assert.equal(owedBy(t.totals, "priya"), 3000);
  });

  test("AC4: deleting an expense removes it and balances recalculate", () => {
    const l = ledger({ expenses: [exp("groc", "groceries", "alex", 8000), exp("net", "internet", "priya", 4000)] });
    const r = deleteExpense(l, "alex", "groc");
    assert.equal(r.ok, true);
    if (!r.ok) return;
    assert.deepEqual(r.ledger.expenses.map((e) => e.id), ["net"]);
    const t = computeTotals(r.ledger);
    assert.equal(t.status, "ok");
    if (t.status === "ok") assert.equal(owedBy(t.totals, "alex"), 1000);
  });

  test("AC5 (negative): someone else's expense can't be edited or deleted", () => {
    const l = ledger({ expenses: [exp("groc", "groceries", "alex", 8000)] });
    const edit = updateExpense(l, "priya", "groc", draft());
    const del = deleteExpense(l, "priya", "groc");
    assert.deepEqual(edit, { ok: false, error: "Only Alex can edit this expense." });
    assert.deepEqual(del, { ok: false, error: "Only Alex can delete this expense." });
  });
});
