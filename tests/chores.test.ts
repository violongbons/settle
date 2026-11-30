// Story 7: Responsibility tracker with rotation.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { buildEvents } from "../src/lib/calendar/events";
import { advance, assigneeOf, canComplete, lastCompletion, NOTE_MAX, upcoming } from "../src/lib/chores/rotation";
import { chore, choreBoard, TODAY } from "./helpers";

describe("Story 7: Responsibility tracker with rotation", () => {
  test("AC1: the rotation order, who did it last, and whose turn it is are all available", () => {
    const c = chore({ currentIndex: 1 });
    const board = choreBoard({
      chores: [c],
      completions: [{ id: "x1", choreId: "dishes", memberId: "alex", completedOn: "2026-11-08", kind: "done" }],
    });
    assert.deepEqual(c.order, ["alex", "priya", "devon"]);
    assert.equal(lastCompletion(board, "dishes")?.memberId, "alex");
    assert.equal(assigneeOf(c), "priya");
    assert.deepEqual(upcoming(c, 3).map((t) => t.memberId), ["priya", "devon", "alex"]);
  });

  test("AC2 (in-app part): my turn appears on the calendar", () => {
    // The in-app notification is written by complete_chore() in the database (0008_chores.sql); email is deferred.
    const events = buildEvents({ chores: choreBoard() }, "2026-11-01", "2026-11-30", TODAY);
    const mine = events.find((e) => e.type === "chore" && e.date === TODAY);
    assert.ok(mine, "today's turn is on the calendar");
    assert.equal(mine.title, "Dishes · Alex");
  });

  test("AC3 (negative): marking my turn complete before its due date is blocked", () => {
    const c = chore({ dueDate: "2026-11-18" });
    const r = canComplete(choreBoard({ chores: [c] }), c, "alex", TODAY);
    assert.equal(r.ok, false);
    if (!r.ok) assert.match(r.error, /can't be marked complete before then/);
    assert.equal(canComplete(choreBoard({ chores: [c] }), c, "alex", "2026-11-18").ok, true);
  });

  test("AC4: marking it done advances the rotation to the next person", () => {
    // The "your turn" notification to the next person is sent by complete_chore() in the database.
    const c = chore();
    assert.equal(canComplete(choreBoard(), c, "alex", TODAY).ok, true);
    const next = advance(c, TODAY);
    assert.equal(assigneeOf(next), "priya");
    assert.equal(next.dueDate, "2026-11-22");
    assert.equal(assigneeOf(advance(chore({ currentIndex: 2 }), TODAY)), "alex", "wraps back to the start");
  });

  test("AC5 (notes part): an optional note is kept as proof and shown with the finished turn", () => {
    // Photos are deferred. Notes are limited to NOTE_MAX characters on the page.
    assert.equal(NOTE_MAX, 500);
    const board = choreBoard({
      completions: [{ id: "x1", choreId: "dishes", memberId: "alex", completedOn: TODAY, note: "Ran the dishwasher too" }],
    });
    const done = buildEvents({ chores: board }, TODAY, TODAY, TODAY).find((e) => e.id === "done-x1");
    assert.equal(done?.detail, "Done by Alex: “Ran the dishwasher too”");
  });

  test("AC6: a fixed duty tracks completion dates but doesn't cycle to the next person", () => {
    const fixed = chore({ kind: "fixed", order: ["sam"], currentIndex: 0 });
    const next = advance(fixed, TODAY);
    assert.equal(assigneeOf(next), "sam");
    assert.equal(next.dueDate, "2026-11-22");
    assert.equal(canComplete(choreBoard({ chores: [fixed] }), fixed, "sam", "2026-11-01").ok, true, "fixed duties can be done any time");
  });
});
