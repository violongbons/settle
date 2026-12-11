export type Role = "admin" | "member";

export type Member = {
  id: string;
  name: string;
  /** From the database. Absent on fixture ledgers, where the first member is treated as Admin. */
  role?: Role;
  /** False for a placeholder: added by name, hasn't signed in yet. Absent on fixture ledgers. */
  joined?: boolean;
};

export type Category = "rent" | "utilities" | "groceries" | "internet" | "streaming";

export type Expense = {
  id: string;
  title: string;
  /** ISO date, YYYY-MM-DD */
  date: string;
  category: Category;
  payerId: string;
  /** Who logged it. Only this member can edit or delete it. */
  enteredBy: string;
  amountCents: number;
  /** Explicit participants. When omitted, everyone not exempt from the category shares it. */
  splitAmong?: string[];
  /** Added by marking a bill paid (pay_bill, 0010). Only used to label it; it counts like any other expense. */
  fromBill?: boolean;
};

/** Member is exempt from this one category only. */
export type Exemption = { memberId: string; category: Category };

/**
 * A balance cleared outside the expense list, confirmed by the person who was owed it: either money
 * one member handed another outside Settle, or a small balance the person owed chose to forgive.
 */
export type Payment = {
  id: string;
  fromId: string;
  toId: string;
  cents: number;
  /** Always the payee: only the person who was owed can say it was paid or forgiven. */
  recordedBy: string;
  /** "forgiven": cleared without money changing hands. Absent means "paid" (older saved ledgers). */
  kind?: "paid" | "forgiven";
  /** ISO timestamp it was recorded. Absent on fixtures and older saved ledgers. Used by the calendar. */
  createdAt?: string;
};

export type Ledger = {
  /** Set when the ledger came from Supabase; absent for fixture ledgers. */
  householdId?: string;
  householdName: string;
  /** The signed-in user's member id. Absent on fixture ledgers, which pick a demo user instead. */
  viewerId?: string;
  members: Member[];
  expenses: Expense[];
  exemptions: Exemption[];
  /** Settled payments. Absent on older saved ledgers, which means none. */
  payments?: Payment[];
  /** True when the bill payments couldn't be read, so expenses from bills show without their label. */
  billLabelsMissing?: boolean;
};

export type PersonTotals = {
  memberId: string;
  /** Expenses this person paid for. Settlement payments are not counted here. */
  paidCents: number;
  /** This person's share of all expenses. */
  owedCents: number;
  /** Settlement payments this person has sent / received. Forgiven balances aren't money, so they're not counted here. */
  sentCents: number;
  receivedCents: number;
  /** Debts others forgave this person, minus debts this person forgave others. */
  forgivenCents: number;
  /** paid - owed + sent - received + forgiven: positive means the household still owes this person */
  netCents: number;
};

export type Transfer = { fromId: string; toId: string; cents: number };

export type SettlementResult =
  | { status: "ok"; totals: PersonTotals[]; transfers: Transfer[]; monthsCovered: number }
  | { status: "empty" }
  | { status: "insufficient-history"; monthsCovered: number; weeksCovered: number }
  | { status: "error"; message: string };
