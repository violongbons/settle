import { addDays, daysBetween, formatDay, isISODate } from "../chores/rotation";
import { participantsFor } from "../settlement/calculate";
import { parseDollarsToCents } from "../settlement/expenses";
import type { Bill, BillBoard, Category, RepeatMonths } from "./types";

// Pure bill rules (Story 6). The database repeats the ones that matter for trust (who can pay, what
// paying does, how the due date moves on) in pay_bill(), 0010_bills.sql.

export const TITLE_MAX = 60;

export const REPEATS: { months: RepeatMonths; label: string }[] = [
  { months: 1, label: "Monthly" },
  { months: 3, label: "Every 3 months" },
  { months: 12, label: "Yearly" },
];

/** Reminder start points, in days before the due date. Matches the check on bills.remind_days. */
export const REMINDERS = [
  { days: 7, label: "1 week before" },
  { days: 3, label: "3 days before" },
  { days: 1, label: "1 day before" },
  { days: 0, label: "On the day" },
] as const;

export const repeatLabel = (b: Pick<Bill, "repeatMonths">) =>
  b.repeatMonths === null ? "One-time" : (REPEATS.find((r) => r.months === b.repeatMonths)?.label ?? `Every ${b.repeatMonths} months`);

// ---- due dates ----

const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** `months` after `iso`, on `day` (or the month's last day if it's shorter). Matches bill_next_due() in SQL. */
export function nextDue(iso: string, months: number, day: number): string {
  const [y, m] = iso.split("-").map(Number);
  const total = y * 12 + (m - 1) + months;
  const ny = Math.floor(total / 12);
  const nm = (total % 12) + 1;
  const d = Math.min(day, daysInMonth(ny, nm));
  return `${ny}-${String(nm).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Every due date from `from` to `to` (inclusive), starting at the bill's current one: a recurring bill
 * repeats, a one-time bill has just its own date. Earlier, already-paid dates aren't included.
 */
export function dueDatesBetween(b: Bill, from: string, to: string): string[] {
  const out: string[] = [];
  let d = b.dueDate;
  for (let i = 0; i < 400 && d <= to; i++) {
    if (d >= from) out.push(d);
    if (b.repeatMonths === null) break;
    d = nextDue(d, b.repeatMonths, b.dueDay);
  }
  return out;
}

export type BillStatus = "paid" | "upcoming" | "soon" | "due" | "overdue";

/** soon: inside the reminder window (the bill is highlighted). paid: a one-time bill that's done. */
export function billStatus(b: Bill, today: string): BillStatus {
  if (b.paidOn) return "paid";
  const days = daysBetween(today, b.dueDate);
  if (days < 0) return "overdue";
  if (days === 0) return "due";
  return b.remindDays.length > 0 && days <= Math.max(...b.remindDays) ? "soon" : "upcoming";
}

/** "Due in 4 days", "3 days overdue", "Paid Sep 12". */
export function statusText(b: Bill, today: string): string {
  const days = daysBetween(today, b.dueDate);
  switch (billStatus(b, today)) {
    case "paid":
      return `Paid ${formatDay(b.paidOn!)}`;
    case "overdue":
      return `${-days} day${days === -1 ? "" : "s"} overdue`;
    case "due":
      return "Due today";
    case "soon":
      return days === 1 ? "Due tomorrow" : `Due in ${days} days`;
    case "upcoming":
      return `Due ${formatDay(b.dueDate)}`;
  }
}

// ---- reminders (AC2-AC4; in-app only) ----

/** The person who pays it sees a reminder from the first reminder point until it's paid, unless they snoozed it. */
export function reminderActive(b: Bill, viewerId: string | undefined, today: string): boolean {
  if (!viewerId || b.ownerId !== viewerId || b.paidOn || b.remindDays.length === 0) return false;
  if (b.snoozedUntil && today < b.snoozedUntil) return false;
  return daysBetween(today, b.dueDate) <= Math.max(...b.remindDays);
}

/** Snoozing waits for the next reminder point; on or after the due date, until tomorrow. */
export function snoozeUntil(b: Bill, today: string): string {
  const later = b.remindDays.map((d) => addDays(b.dueDate, -d)).filter((d) => d > today);
  return later.length ? later.sort()[0] : addDays(today, 1);
}

// ---- who can do what ----

export type Check = { ok: true } | { ok: false; error: string };

const nameOf = (board: BillBoard, id: string) => board.members.find((m) => m.id === id)?.name ?? "someone else";

/** Only the person who pays it marks it paid, and a one-time bill only once. */
export function canPay(board: BillBoard, b: Bill, actingId: string): Check {
  if (b.ownerId !== actingId) return { ok: false, error: `Only ${nameOf(board, b.ownerId)} can mark ${b.title} paid.` };
  if (b.paidOn) return { ok: false, error: `${b.title} is already paid.` };
  return { ok: true };
}

/** Creator or Admin. Fixtures have no roles: the first member counts as Admin, as on the home page. */
export function canEdit(board: BillBoard, b: Bill, actingId: string): boolean {
  if (b.createdBy === actingId) return true;
  const i = board.members.findIndex((m) => m.id === actingId);
  return i >= 0 && (board.members[i].role ?? (i === 0 ? "admin" : "member")) === "admin";
}

/** A bill with bad data shows as an error row instead of a half-drawn one; the others still show. */
export function checkBill(board: BillBoard, b: Bill): Check {
  const ids = new Set(board.members.map((m) => m.id));
  if (!ids.has(b.ownerId)) return { ok: false, error: `${b.title} is assigned to someone who isn't in the household any more. Edit it to pick who pays.` };
  if (b.splitAmong?.some((id) => !ids.has(id))) {
    return { ok: false, error: `${b.title} is split with someone who isn't in the household any more. Edit it to fix the split.` };
  }
  return { ok: true };
}

// ---- creating and editing ----

/** What the form holds: raw strings, before validation. */
export type BillDraft = {
  title: string;
  /** Dollars as typed, e.g. "64.50" */
  amount: string;
  category: Category;
  repeatMonths: RepeatMonths | null;
  dueDate: string;
  ownerId: string;
  /** Omit for "equal among everyone not exempt from the category". */
  splitAmong?: string[];
  remindDays: number[];
};

/** Validated: what gets saved. */
export type BillFields = Omit<Bill, "id" | "createdBy" | "snoozedUntil" | "paidOn">;

export type DraftErrors = Partial<Record<"title" | "amount" | "dueDate" | "ownerId" | "splitAmong", string>>;

export function validateDraft(board: BillBoard, d: BillDraft): { ok: true; fields: BillFields } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const title = d.title.trim();
  if (!title) errors.title = "Give the bill a name.";
  else if (title.length > TITLE_MAX) errors.title = `Keep it to ${TITLE_MAX} characters.`;
  const amountCents = parseDollarsToCents(d.amount);
  if (amountCents === null) errors.amount = "Enter an amount above $0 with at most 2 decimals, like 64.50.";
  if (!isISODate(d.dueDate)) errors.dueDate = "Pick a due date.";
  const ids = new Set(board.members.map((m) => m.id));
  if (!ids.has(d.ownerId)) errors.ownerId = "Pick who pays it.";
  if (d.splitAmong) {
    if (d.splitAmong.length === 0) errors.splitAmong = "Pick at least one person to split with.";
    else if (d.splitAmong.some((id) => !ids.has(id))) errors.splitAmong = "Someone in the split isn't in the household any more.";
  } else if (participantsFor({ category: d.category }, board.members, board.exemptions).length === 0) {
    errors.splitAmong = `Everyone is exempt from ${d.category}. Pick people to split with.`;
  }
  if (Object.keys(errors).length > 0 || amountCents === null) return { ok: false, errors };
  return {
    ok: true,
    fields: {
      title,
      category: d.category,
      amountCents,
      repeatMonths: d.repeatMonths,
      dueDate: d.dueDate,
      dueDay: Number(d.dueDate.slice(8, 10)),
      ownerId: d.ownerId,
      ...(d.splitAmong ? { splitAmong: d.splitAmong } : {}),
      remindDays: [...new Set(d.remindDays)].sort((a, b) => b - a),
    },
  };
}

/** The bill after a payment: a recurring one moves to its next due date, a one-time one is marked paid. */
export function afterPayment(b: Bill, paidOn: string): Bill {
  const cleared = { ...b, snoozedUntil: undefined };
  return b.repeatMonths === null ? { ...cleared, paidOn } : { ...cleared, dueDate: nextDue(b.dueDate, b.repeatMonths, b.dueDay) };
}
