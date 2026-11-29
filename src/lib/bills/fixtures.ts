import { addDays } from "../chores/rotation";
import { fullLedger } from "../settlement/fixtures";
import type { BillBoard } from "./types";

// Dev-only sample boards (?bills=full|empty|error), same members as the settlement fixtures.
// Dates are relative to `today` so every state (reminding now, upcoming, overdue, paid) stays visible.

export function billFixture(key: string, today: string): BillBoard | null {
  const d = (days: number) => addDays(today, days);
  const day = (iso: string) => Number(iso.slice(8, 10));
  const base = { householdName: fullLedger.householdName, members: fullLedger.members, exemptions: fullLedger.exemptions };

  const full: BillBoard = {
    ...base,
    bills: [
      // Alex pays it and it's inside the 1-week reminder window: the reminder shows for the default demo user.
      { id: "internet", title: "Internet", category: "internet", amountCents: 6400, repeatMonths: 1, dueDate: d(4), dueDay: day(d(4)), ownerId: "you", remindDays: [7, 1], createdBy: "you" },
      { id: "rent", title: "Rent", category: "rent", amountCents: 240000, repeatMonths: 1, dueDate: d(12), dueDay: day(d(12)), ownerId: "priya", remindDays: [7, 1], createdBy: "priya" },
      // Overdue, split two ways: stays on the list, marked overdue (AC6).
      { id: "streaming", title: "Streaming bundle", category: "streaming", amountCents: 1500, repeatMonths: 1, dueDate: d(-3), dueDay: day(d(-3)), ownerId: "devon", splitAmong: ["priya", "devon"], remindDays: [1], createdBy: "devon" },
      // Snoozed: inside its window but the reminder is hidden until the 1-day point.
      { id: "power", title: "Electric", category: "utilities", amountCents: 9000, repeatMonths: 1, dueDate: d(6), dueDay: day(d(6)), ownerId: "you", remindDays: [7, 1], snoozedUntil: d(5), createdBy: "sam" },
      { id: "insurance", title: "Renter's insurance", category: "utilities", amountCents: 18000, repeatMonths: 12, dueDate: d(200), dueDay: day(d(200)), ownerId: "you", remindDays: [7], createdBy: "you" },
      // One-time and paid: no more reminders (AC5).
      { id: "couch", title: "New couch", category: "rent", amountCents: 34000, repeatMonths: null, dueDate: d(-30), dueDay: day(d(-30)), ownerId: "sam", remindDays: [], paidOn: d(-32), createdBy: "sam" },
    ],
    payments: [
      { id: "p1", billId: "rent", title: "Rent", paidBy: "priya", amountCents: 240000, dueOn: d(-18), paidOn: d(-19) },
      { id: "p2", billId: "internet", title: "Internet", paidBy: "you", amountCents: 6400, dueOn: d(-26), paidOn: d(-26) },
      { id: "p3", billId: "couch", title: "New couch", paidBy: "sam", amountCents: 34000, dueOn: d(-30), paidOn: d(-32) },
    ],
    notifications: [
      { id: "bn1", kind: "bill_assigned", billId: "insurance", body: "You're paying Renter's insurance ($180), due later this year.", read: false, createdAt: `${d(-2)}T18:00:00Z` },
      { id: "bn2", kind: "bill_paid", billId: "rent", body: "Priya paid Rent ($2,400); it's in expenses now.", read: true, createdAt: `${d(-19)}T09:00:00Z` },
    ],
  };

  switch (key) {
    case "full":
      return full;
    case "empty":
      return { ...base, bills: [], payments: [], notifications: [] };
    case "error":
      // One bill is assigned to someone who isn't a member: that row shows an error, the rest still work.
      return {
        ...full,
        bills: [
          { id: "ghost", title: "Gym", category: "utilities", amountCents: 3000, repeatMonths: 1, dueDate: d(2), dueDay: day(d(2)), ownerId: "jordan", remindDays: [1], createdBy: "you" },
          ...full.bills,
        ],
      };
    default:
      return null;
  }
}
