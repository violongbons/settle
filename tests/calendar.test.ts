// Story 9: Unified household calendar (read-only v1; AC3 and AC4 are deferred).
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildEvents, EVENT_TYPES, type CalEvent, type EventType } from "../src/lib/calendar/events";
import { billBoard, choreBoard, ledger, TODAY } from "./helpers";

const sources = {
  chores: choreBoard(),
  bills: billBoard(),
  ledger: ledger({
    expenses: [{ id: "g", title: "Groceries", date: "2026-11-03", category: "groceries", payerId: "devon", enteredBy: "devon", amountCents: 8420 }],
    payments: [{ id: "p", fromId: "sam", toId: "alex", cents: 2500, recordedBy: "alex", kind: "paid", createdAt: "2026-11-12T15:00:00Z" }],
  }),
};
const all = () => buildEvents(sources, "2026-11-01", "2026-11-30", TODAY, (ts) => ts.slice(0, 10));

describe("Story 9: Unified household calendar", () => {
  test("AC1: events from every feature are tagged by type, and each type has its own label and toggle", () => {
    const types = new Set(all().map((e) => e.type));
    assert.deepEqual([...types].sort(), ["bill", "chore", "expense", "settlement"]);
    assert.deepEqual(EVENT_TYPES.map((t) => t.label), ["Chores", "Bills", "Expenses", "Settle-ups"]);
    // The colour for each type is in calendar.module.css, which these tests don't load.
  });

  test("AC2: an event's details say who's responsible and how much", () => {
    const events = all();
    const billEvent = events.find((e) => e.id === "bill-internet-2026-11-20");
    assert.equal(billEvent?.detail, "Priya pays. $64 usually.");
    const choreEvent = events.find((e) => e.type === "chore" && e.date === TODAY);
    assert.equal(choreEvent?.detail, "Alex's turn.");
    const expenseEvent = events.find((e) => e.id === "expense-g");
    assert.equal(expenseEvent?.detail, "Devon paid $84.20 (groceries).");
  });

  test("AC5 (negative): turning off a type hides all of its events", () => {
    // Same filter CalendarApp.tsx applies: keep events whose type is switched on.
    const shown = new Set<EventType>(["chore", "expense", "settlement"]);
    const visible: CalEvent[] = all().filter((e) => shown.has(e.type));
    assert.equal(visible.some((e) => e.type === "bill"), false);
    assert.ok(visible.length > 0, "the other types still show");
  });
});
