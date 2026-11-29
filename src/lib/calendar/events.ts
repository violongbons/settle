import { dueDatesBetween, statusText } from "../bills/schedule";
import type { BillBoard } from "../bills/types";
import { advance, assigneeOf, checkChore } from "../chores/rotation";
import type { ChoreBoard } from "../chores/types";
import { formatUSD } from "../settlement/format";
import type { Ledger } from "../settlement/types";

// Pure calendar rules (Story 9, simple version): every dated thing the other features already store,
// laid out by day. Read-only; nothing here is saved. Future chore turns and bill due dates are projected
// from each one's current schedule.

export type EventType = "chore" | "bill" | "expense" | "settlement";

export const EVENT_TYPES: { type: EventType; label: string; href: string }[] = [
  { type: "chore", label: "Chores", href: "/responsibilities" },
  { type: "bill", label: "Bills", href: "/bills" },
  { type: "expense", label: "Expenses", href: "/settlement" },
  { type: "settlement", label: "Settle-ups", href: "/settlement" },
];

export type CalEvent = {
  id: string;
  type: EventType;
  /** ISO date, YYYY-MM-DD */
  date: string;
  /** Short, for the month grid: "Dishes · Devon". */
  title: string;
  /** The rest, for hover and the day panel: who's responsible, amounts. */
  detail: string;
  /** overdue: still not done. done: finished, paid or skipped. Absent: upcoming or a plain record. */
  tone?: "overdue" | "done";
};

export type Sources = { ledger?: Ledger; chores?: ChoreBoard; bills?: BillBoard };

/** "2026-11" for the month containing `iso`. */
export const monthOf = (iso: string) => iso.slice(0, 7);

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "2026-11" -> "November 2026" */
export function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

/** The month `by` months from `month`. */
export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + by;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** The month's days, Sunday-first, with nulls before the 1st so the grid lines up. */
export function monthGrid(month: string): (string | null)[] {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const days: (string | null)[] = Array(first).fill(null);
  for (let d = 1; d <= count; d++) days.push(`${month}-${String(d).padStart(2, "0")}`);
  return days;
}

export const monthRange = (month: string) => {
  const days = monthGrid(month).filter((d): d is string => d !== null);
  return { from: days[0], to: days[days.length - 1] };
};

/** An ISO timestamp's date on this device's calendar. */
export function localDate(timestamp: string): string {
  const d = new Date(timestamp);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Everything from `from` to `to` (inclusive), sorted by date. Sources that didn't load are left out.
 * `dateOf` turns a settle-up's timestamp into a date (the device's own, once the page has loaded).
 */
export function buildEvents(src: Sources, from: string, to: string, today: string, dateOf: (timestamp: string) => string = localDate): CalEvent[] {
  const events: CalEvent[] = [];
  const inRange = (d: string) => d >= from && d <= to;

  if (src.chores) {
    const board = src.chores;
    const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone who left";
    const titles = new Map(board.chores.map((c) => [c.id, c.title]));
    for (const c of board.chores) {
      // A chore with bad data is the Responsibilities page's to explain; it can't be projected.
      if (!checkChore(board, c).ok) continue;
      let cur = c;
      for (let i = 0; i < 400 && cur.dueDate <= to; i++) {
        if (inRange(cur.dueDate)) {
          const overdue = i === 0 && cur.dueDate < today;
          events.push({
            id: `chore-${c.id}-${cur.dueDate}`,
            type: "chore",
            date: cur.dueDate,
            title: `${c.title} · ${name(assigneeOf(cur))}`,
            detail: `${name(assigneeOf(cur))}'s turn${c.kind === "fixed" ? " (fixed duty)" : ""}${overdue ? ", overdue" : ""}.`,
            ...(overdue ? { tone: "overdue" as const } : {}),
          });
        }
        cur = advance(cur, cur.dueDate);
      }
    }
    // Only the history that was loaded (the most recent turns), so older months may be missing some.
    for (const x of board.completions) {
      if (!inRange(x.completedOn)) continue;
      const title = titles.get(x.choreId) ?? "A deleted chore";
      const skipped = x.kind === "skipped";
      events.push({
        id: `done-${x.id}`,
        type: "chore",
        date: x.completedOn,
        title: `${title} ${skipped ? "skipped" : "done"} · ${name(x.memberId)}`,
        detail: skipped
          ? `${name(x.memberId)}'s turn was skipped${x.recordedBy ? ` by ${name(x.recordedBy)}` : ""}.`
          : `Done by ${name(x.memberId)}${x.note ? `: “${x.note}”` : "."}`,
        tone: "done",
      });
    }
  }

  if (src.bills) {
    const board = src.bills;
    const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone who left";
    for (const b of board.bills) {
      if (b.paidOn) {
        if (inRange(b.dueDate)) {
          events.push({ id: `bill-${b.id}`, type: "bill", date: b.dueDate, title: `${b.title} (paid)`, detail: `${statusText(b, today)} by ${name(b.ownerId)}. ${formatUSD(b.amountCents)}.`, tone: "done" });
        }
        continue;
      }
      // Projected from the current due date; earlier ones are paid (and show as expenses).
      dueDatesBetween(b, from, to).forEach((d) => {
        const overdue = d === b.dueDate && d < today;
        events.push({
          id: `bill-${b.id}-${d}`,
          type: "bill",
          date: d,
          title: `${b.title} ${formatUSD(b.amountCents)}`,
          detail: `${name(b.ownerId)} pays${overdue ? `; ${statusText(b, today)}` : ""}. ${formatUSD(b.amountCents)}${b.repeatMonths ? " usually" : ""}.`,
          ...(overdue ? { tone: "overdue" as const } : {}),
        });
      });
    }
  }

  if (src.ledger) {
    const ledger = src.ledger;
    const name = (id: string) => ledger.members.find((m) => m.id === id)?.name ?? "Someone who left";
    for (const e of ledger.expenses) {
      if (!inRange(e.date)) continue;
      events.push({
        id: `expense-${e.id}`,
        type: "expense",
        date: e.date,
        title: `${e.title} ${formatUSD(e.amountCents)}`,
        detail: `${name(e.payerId)} paid ${formatUSD(e.amountCents)} (${e.category}).`,
      });
    }
    for (const p of ledger.payments ?? []) {
      if (!p.createdAt) continue;
      const date = dateOf(p.createdAt);
      if (!inRange(date)) continue;
      const forgiven = p.kind === "forgiven";
      events.push({
        id: `settle-${p.id}`,
        type: "settlement",
        date,
        title: forgiven ? `${name(p.toId)} forgave ${name(p.fromId)}` : `${name(p.fromId)} paid ${name(p.toId)}`,
        detail: forgiven
          ? `${name(p.toId)} forgave ${name(p.fromId)}'s ${formatUSD(p.cents)} balance.`
          : `${name(p.fromId)} paid ${name(p.toId)} ${formatUSD(p.cents)} outside Settle; ${name(p.toId)} marked it settled.`,
      });
    }
  }

  return events.sort((a, b) => a.date.localeCompare(b.date));
}

/** False when no feature has anything dated yet: the calendar shows its empty state, not an empty month. */
export const hasAnything = (src: Sources) =>
  !!(
    src.chores?.chores.length ||
    src.chores?.completions.length ||
    src.bills?.bills.length ||
    src.ledger?.expenses.length ||
    src.ledger?.payments?.length
  );
