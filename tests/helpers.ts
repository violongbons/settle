// Small, fixed households for the acceptance-criteria tests. Dates are fixed so results don't depend on today.
import type { Bill, BillBoard } from "../src/lib/bills/types";
import type { Chore, ChoreBoard } from "../src/lib/chores/types";
import type { DocsBoard } from "../src/lib/docs/types";
import type { Ledger, Member } from "../src/lib/settlement/types";

export const TODAY = "2026-11-15";

export const members: Member[] = [
  { id: "alex", name: "Alex", role: "admin" },
  { id: "priya", name: "Priya", role: "member" },
  { id: "devon", name: "Devon", role: "member" },
  { id: "sam", name: "Sam", role: "member" },
];

export const ledger = (over: Partial<Ledger> = {}): Ledger => ({
  householdName: "Test House",
  members,
  expenses: [],
  exemptions: [],
  payments: [],
  ...over,
});

export const chore = (over: Partial<Chore> = {}): Chore => ({
  id: "dishes",
  title: "Dishes",
  kind: "rotating",
  intervalDays: 7,
  order: ["alex", "priya", "devon"],
  currentIndex: 0,
  dueDate: TODAY,
  createdBy: "alex",
  ...over,
});

export const choreBoard = (over: Partial<ChoreBoard> = {}): ChoreBoard => ({
  householdName: "Test House",
  members,
  chores: [chore()],
  completions: [],
  notifications: [],
  ...over,
});

export const bill = (over: Partial<Bill> = {}): Bill => ({
  id: "internet",
  title: "Internet",
  category: "internet",
  amountCents: 6400,
  repeatMonths: 1,
  dueDate: "2026-11-20",
  dueDay: 20,
  ownerId: "priya",
  remindDays: [7, 1],
  createdBy: "priya",
  ...over,
});

export const billBoard = (over: Partial<BillBoard> = {}): BillBoard => ({
  householdName: "Test House",
  members,
  exemptions: [],
  bills: [bill()],
  payments: [],
  notifications: [],
  ...over,
});

export const docsBoard = (over: Partial<DocsBoard> = {}): DocsBoard => ({
  householdName: "Test House",
  members,
  notes: [],
  documents: [],
  ...over,
});

/** Owed share for one member, from computeTotals output. */
export const owedBy = (totals: { memberId: string; owedCents: number }[], id: string) =>
  totals.find((t) => t.memberId === id)!.owedCents;
