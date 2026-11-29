import { fullLedger } from "../settlement/fixtures";
import { addDays } from "./rotation";
import type { ChoreBoard } from "./types";

// Dev-only sample boards (?chores=full|empty|error), same members as the settlement fixtures.
// Dates are relative to `today` so every state (due now, not due yet, overdue) stays visible.

export function choreFixture(key: string, today: string): ChoreBoard | null {
  const d = (days: number) => addDays(today, days);
  const base = { householdName: fullLedger.householdName, members: fullLedger.members };

  const full: ChoreBoard = {
    ...base,
    chores: [
      // Devon's turn, not due for 3 days: Mark complete is blocked until then (AC3).
      { id: "dishes", title: "Dishes", kind: "rotating", intervalDays: 7, order: ["priya", "devon", "you"], currentIndex: 1, dueDate: d(3), createdBy: "you" },
      // Alex's turn, due today: Alex can complete it and watch it pass to Sam (AC4).
      { id: "trash", title: "Trash & bins", kind: "rotating", intervalDays: 7, order: ["sam", "you"], currentIndex: 1, dueDate: d(0), createdBy: "priya" },
      // Alex's turn but not due for 5 days: the default demo user sees Mark complete blocked (AC3).
      { id: "floor", title: "Mop the kitchen floor", kind: "rotating", intervalDays: 14, order: ["devon", "you"], currentIndex: 1, dueDate: d(5), createdBy: "devon" },
      // Overdue, so the badge shows.
      { id: "bathroom", title: "Clean the bathroom", kind: "rotating", intervalDays: 14, order: ["you", "priya", "devon", "sam"], currentIndex: 3, dueDate: d(-2), createdBy: "you" },
      { id: "recycling", title: "Take out recycling", kind: "fixed", intervalDays: 7, order: ["you"], currentIndex: 0, dueDate: d(2), createdBy: "you" },
      { id: "plants", title: "Water the plants", kind: "fixed", intervalDays: 7, order: ["priya"], currentIndex: 0, dueDate: d(1), createdBy: "priya" },
    ],
    completions: [
      // Sam's turn ran 2 days late; Devon's bathroom turn was skipped by Alex (who added it). dueOn gives the lateness.
      { id: "c1", choreId: "trash", memberId: "sam", completedOn: d(-5), dueOn: d(-7), kind: "done", recordedBy: "sam" },
      { id: "c2", choreId: "recycling", memberId: "you", completedOn: d(-5), dueOn: d(-5), kind: "done", recordedBy: "you" },
      { id: "c3", choreId: "dishes", memberId: "priya", completedOn: d(-4), dueOn: d(-4), kind: "done", recordedBy: "priya", note: "swapped with Devon this week" },
      { id: "c4", choreId: "plants", memberId: "priya", completedOn: d(-4), dueOn: d(-6), kind: "done", recordedBy: "priya" },
      { id: "c7", choreId: "bathroom", memberId: "devon", completedOn: d(-9), dueOn: d(-16), kind: "skipped", recordedBy: "you" },
      { id: "c5", choreId: "dishes", memberId: "you", completedOn: d(-11), dueOn: d(-11), kind: "done", recordedBy: "you" },
      // Saved before 0009: no due date, so no lateness shown.
      { id: "c6", choreId: "bathroom", memberId: "priya", completedOn: d(-30) },
    ],
    notifications: [
      { id: "n1", kind: "your_turn", choreId: "trash", body: "It's your turn: Trash & bins, due today.", read: false, createdAt: `${d(-7)}T18:00:00Z` },
      { id: "n2", kind: "chore_done", choreId: "dishes", body: "Priya finished Dishes; Devon is up next.", read: true, createdAt: `${d(-4)}T09:00:00Z` },
    ],
  };

  switch (key) {
    case "full":
      return full;
    case "empty":
      return { ...base, chores: [], completions: [], notifications: [] };
    case "error":
      // One rotation lists someone who isn't a member: that card shows an error, the rest still work.
      return {
        ...full,
        chores: [
          { id: "ghost", title: "Vacuum", kind: "rotating", intervalDays: 7, order: ["you", "jordan"], currentIndex: 1, dueDate: d(1), createdBy: "you" },
          ...full.chores,
        ],
      };
    default:
      return null;
  }
}
