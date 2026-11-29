import type { Category, Exemption, Member } from "../settlement/types";

export type { Category, Exemption, Member };

/** Months between due dates. Null means a one-time bill. */
export type RepeatMonths = 1 | 3 | 12;

export type Bill = {
  id: string;
  title: string;
  /** Same categories as expenses, so exemptions apply when it's paid. */
  category: Category;
  /** The usual amount. Whoever pays enters what it actually came to. */
  amountCents: number;
  repeatMonths: RepeatMonths | null;
  /** ISO date, YYYY-MM-DD: when the next (or only) payment is due. */
  dueDate: string;
  /** Day of the month it's due, so the 31st comes back after a short month. */
  dueDay: number;
  /** Who pays it and gets the reminders. */
  ownerId: string;
  /** Explicit participants. When omitted, everyone not exempt from the category shares it. */
  splitAmong?: string[];
  /** Days before the due date the reminder starts (any of 7, 3, 1, 0). Empty: no reminders. */
  remindDays: number[];
  /** ISO date: the owner snoozed the reminder until this day. */
  snoozedUntil?: string;
  /** One-time bills only: when it was paid. */
  paidOn?: string;
  /** Who added it. They (or an Admin) can edit or delete it. */
  createdBy: string;
};

/** One payment. Append-only history; each one also logged an expense. */
export type BillPayment = {
  id: string;
  /** Absent once the bill is deleted; `title` keeps the history readable. */
  billId?: string;
  title: string;
  paidBy: string;
  amountCents: number;
  /** ISO dates */
  dueOn: string;
  paidOn: string;
};

/** In-app only, like chore notifications (PRD 7.6). */
export type BillNotification = {
  id: string;
  kind: "bill_assigned" | "bill_paid";
  billId?: string;
  body: string;
  read: boolean;
  /** ISO timestamp */
  createdAt: string;
};

export type BillBoard = {
  /** Set when the board came from Supabase; absent for fixtures. */
  householdId?: string;
  householdName: string;
  /** The signed-in user's member id. Absent on fixtures, which pick a demo user instead. */
  viewerId?: string;
  members: Member[];
  /** For the split preview: a bill splits like an expense in its category. */
  exemptions: Exemption[];
  bills: Bill[];
  /** Newest first. */
  payments: BillPayment[];
  /** The viewer's own bill notifications, newest first. */
  notifications: BillNotification[];
};
