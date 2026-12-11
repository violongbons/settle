import type { Category, Expense, Ledger, Member } from "./types";

type SeedExpense = Omit<Expense, "enteredBy">;

/** Seed expenses were entered by whoever paid. */
const entered = (list: SeedExpense[]): Expense[] => list.map((e) => ({ ...e, enteredBy: e.payerId }));

// Stand-in for the Supabase ledger until a project is connected (see data.ts).

const members: Member[] = [
  { id: "you", name: "Alex" },
  { id: "priya", name: "Priya" },
  { id: "devon", name: "Devon" },
  { id: "sam", name: "Sam" },
];

function monthly(
  idPrefix: string,
  title: string,
  category: Category,
  payerId: string,
  day: number,
  amountsCents: number[],
  firstMonth = 5,
): SeedExpense[] {
  return amountsCents.map((amountCents, i) => {
    const month = String(firstMonth + i).padStart(2, "0");
    return {
      id: `${idPrefix}-${month}`,
      title: `${title} (${month}/${day})`,
      date: `2026-${month}-${String(day).padStart(2, "0")}`,
      category,
      payerId,
      amountCents,
    };
  });
}

/** 5 months of history; Devon exempt from groceries, Alex from streaming, Sam from internet. */
const fullSeed: Omit<Ledger, "expenses"> & { expenses: SeedExpense[] } = {
  householdName: "Maple Street House",
  members,
  exemptions: [
    { memberId: "devon", category: "groceries" },
    { memberId: "you", category: "streaming" },
    { memberId: "sam", category: "internet" },
  ],
  expenses: [
    { id: "rent-05", title: "Rent (05/01)", date: "2026-05-01", category: "rent", payerId: "you", amountCents: 240000 },
    { id: "rent-06", title: "Rent (06/01)", date: "2026-06-01", category: "rent", payerId: "priya", amountCents: 240000 },
    { id: "rent-07", title: "Rent (07/01)", date: "2026-07-01", category: "rent", payerId: "devon", amountCents: 240000 },
    { id: "rent-08", title: "Rent (08/01)", date: "2026-08-01", category: "rent", payerId: "sam", amountCents: 240000 },
    { id: "rent-09", title: "Rent (09/01)", date: "2026-09-01", category: "rent", payerId: "you", amountCents: 240000 },
    // Internet is paid through Bills, so these carry the bill label.
    ...monthly("net", "Internet", "internet", "priya", 5, [6400, 6400, 6400, 6400, 6400]).map((e) => ({ ...e, fromBill: true })),
    ...monthly("util", "Utilities", "utilities", "sam", 10, [14230, 12875, 15120, 17490, 13310]),
    ...monthly("stream", "Streaming", "streaming", "devon", 12, [1500, 1500, 1500, 1500, 1500]),
    ...monthly("groc", "Groceries", "groceries", "priya", 18, [21850, 19740, 23015, 20460, 22190]),
    ...monthly("groc2", "Groceries", "groceries", "you", 26, [9800, 11250, 8730, 12480, 10015]),
    // One-off purchases where only Alex was on the split, to give the sample a clear ~$247 balance and a sub-$5 one.
    { id: "buy-1", title: "Furniture (Devon fronted Alex's share)", date: "2026-07-20", category: "utilities", payerId: "devon", amountCents: 59220, splitAmong: ["you"] },
    { id: "buy-2", title: "Cleaning supplies (Sam fronted Alex's share)", date: "2026-08-14", category: "utilities", payerId: "sam", amountCents: 60603, splitAmong: ["you"] },
    { id: "buy-3", title: "Parking permit (Priya fronted Alex's share)", date: "2026-09-03", category: "utilities", payerId: "priya", amountCents: 5645, splitAmong: ["you"] },
  ],
};

export const fullLedger: Ledger = { ...fullSeed, expenses: entered(fullSeed.expenses) };

/** 3 weeks, 2 people: too little history for a trustworthy summary. */
export const tinyLedger: Ledger = {
  householdName: "Maple Street House",
  members: members.slice(0, 2),
  exemptions: [],
  expenses: entered([
    { id: "t1", title: "Rent", date: "2026-09-28", category: "rent", payerId: "you", amountCents: 120000 },
    { id: "t2", title: "Groceries", date: "2026-10-05", category: "groceries", payerId: "priya", amountCents: 8420 },
    { id: "t3", title: "Internet", date: "2026-10-15", category: "internet", payerId: "you", amountCents: 6400 },
  ]),
};

/** An expense with an empty split, to exercise the error state. */
export const errorLedger: Ledger = {
  ...fullLedger,
  expenses: [
    ...fullLedger.expenses,
    {
      id: "couch",
      title: "Couch (Sept 12)",
      date: "2026-09-12",
      category: "utilities",
      payerId: "you",
      enteredBy: "you",
      amountCents: 45000,
      splitAmong: [],
    },
  ],
};

export const emptyLedger: Ledger = { ...fullLedger, expenses: [] };
