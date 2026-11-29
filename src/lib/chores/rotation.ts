import type { Chore, ChoreBoard, ChoreKind, Completion } from "./types";

// Pure chore rules (Story 7). The database repeats the ones that matter for trust (whose turn it is,
// no early completion, how the rotation advances) in complete_chore(), 0008_chores.sql.

export const NOTE_MAX = 500;
export const TITLE_MAX = 60;
export const INTERVALS = [
  { days: 1, label: "Daily" },
  { days: 7, label: "Weekly" },
  { days: 14, label: "Every 2 weeks" },
] as const;

// ---- dates (ISO YYYY-MM-DD strings, done in UTC so no timezone shifts) ----

const toUTC = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const fromUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

export const addDays = (iso: string, days: number) => fromUTC(toUTC(iso) + days * DAY);
export const daysBetween = (from: string, to: string) => Math.round((toUTC(to) - toUTC(from)) / DAY);
export const isISODate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && fromUTC(toUTC(s)) === s;

/** Today on this device's calendar, not UTC's. */
export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-10-03" -> "Fri, Oct 3". Matches the SQL's to_char(..., 'Dy, Mon FMDD'). */
export function formatDay(iso: string): string {
  const d = new Date(toUTC(iso));
  return `${WEEKDAYS[d.getUTCDay()]}, ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

// ---- turns ----

export const assigneeOf = (c: Chore) => c.order[c.currentIndex];

/** The most recent turn of this chore someone actually did (skips don't count), if any. */
export const lastCompletion = (board: ChoreBoard, choreId: string): Completion | undefined =>
  board.completions.find((x) => x.choreId === choreId && x.kind !== "skipped");

/** How many days after its due date a turn was done or skipped; 0 when on time or the due date wasn't saved. */
export const daysLate = (x: Completion) => (x.dueOn ? Math.max(0, daysBetween(x.dueOn, x.completedOn)) : 0);

export type DueStatus = "upcoming" | "due" | "overdue";

export function dueStatus(c: Chore, today: string): DueStatus {
  const d = daysBetween(today, c.dueDate);
  return d > 0 ? "upcoming" : d === 0 ? "due" : "overdue";
}

/**
 * The next due date after a turn finished on `completedOn`: the first scheduled date after it, so a
 * weekly Friday chore stays on Fridays even when a turn runs late.
 */
export function nextDue(c: Chore, completedOn: string): string {
  const late = daysBetween(c.dueDate, completedOn);
  const steps = Math.max(1, Math.ceil((late + 1) / c.intervalDays));
  return addDays(c.dueDate, steps * c.intervalDays);
}

/** The chore after a turn is done: rotating chores pass to the next person; fixed ones keep theirs. */
export function advance(c: Chore, completedOn: string): Chore {
  return {
    ...c,
    currentIndex: c.kind === "rotating" ? (c.currentIndex + 1) % c.order.length : c.currentIndex,
    dueDate: nextDue(c, completedOn),
  };
}

/**
 * Skipping a turn (creator or Admin) passes it to the next person without anyone doing it. Not due yet:
 * the next person takes the same date. Overdue: the next scheduled date on or after today.
 */
export function skip(c: Chore, today: string): Chore {
  const late = daysBetween(c.dueDate, today);
  const steps = Math.max(0, Math.ceil(late / c.intervalDays));
  return { ...c, currentIndex: (c.currentIndex + 1) % c.order.length, dueDate: addDays(c.dueDate, steps * c.intervalDays) };
}

/** The next `n` turns, starting with the current one, assuming each is done on its due date. */
export function upcoming(c: Chore, n = 4): { memberId: string; date: string }[] {
  const turns = [];
  let cur = c;
  for (let i = 0; i < n; i++) {
    turns.push({ memberId: assigneeOf(cur), date: cur.dueDate });
    cur = advance(cur, cur.dueDate);
  }
  return turns;
}

export type Check = { ok: true } | { ok: false; error: string };

/** Only the person who's up can mark it done, and a rotating turn not before its due date (AC3). */
export function canComplete(board: ChoreBoard, c: Chore, actingId: string, today: string): Check {
  if (assigneeOf(c) !== actingId) {
    const who = board.members.find((m) => m.id === assigneeOf(c))?.name ?? "someone else";
    return { ok: false, error: `You're not up for ${c.title}; it's ${who}'s turn.` };
  }
  if (c.kind === "rotating" && today < c.dueDate) {
    return { ok: false, error: `${c.title} isn't due until ${formatDay(c.dueDate)}. It can't be marked complete before then.` };
  }
  return { ok: true };
}

// ---- creating and editing ----

export type ChoreDraft = {
  title: string;
  kind: ChoreKind;
  intervalDays: number;
  order: string[];
  /** When the first (or, when editing, the current) turn is due. */
  dueDate: string;
};

export type DraftErrors = Partial<Record<"title" | "intervalDays" | "order" | "dueDate", string>>;

export function validateDraft(board: ChoreBoard, d: ChoreDraft): { ok: true } | { ok: false; errors: DraftErrors } {
  const errors: DraftErrors = {};
  const title = d.title.trim();
  if (!title) errors.title = "Give the chore a name.";
  else if (title.length > TITLE_MAX) errors.title = `Keep it to ${TITLE_MAX} characters.`;
  if (!Number.isInteger(d.intervalDays) || d.intervalDays < 1 || d.intervalDays > 90) {
    errors.intervalDays = "Pick how often it comes around.";
  }
  if (!isISODate(d.dueDate)) errors.dueDate = "Pick a due date.";
  const ids = new Set(board.members.map((m) => m.id));
  if (d.order.some((id) => !ids.has(id))) errors.order = "Someone in this list isn't in the household any more.";
  else if (new Set(d.order).size !== d.order.length) errors.order = "Each person can only be in the rotation once.";
  else if (d.kind === "rotating" && d.order.length < 2) errors.order = "A rotation needs at least two people.";
  else if (d.kind === "fixed" && d.order.length !== 1) errors.order = "Pick who this is assigned to.";
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true };
}

/** Applies an edit, keeping the current person up if they're still in the rotation. */
export function applyEdit(c: Chore, d: ChoreDraft): Chore {
  const keep = d.order.indexOf(assigneeOf(c));
  return {
    ...c,
    title: d.title.trim(),
    kind: d.kind,
    intervalDays: d.intervalDays,
    order: d.order,
    currentIndex: keep >= 0 ? keep : 0,
    dueDate: d.dueDate,
  };
}

/** Creator or Admin. Fixtures have no roles: the first member counts as Admin, as on the home page. */
export function canEdit(board: ChoreBoard, c: Chore, actingId: string): boolean {
  if (c.createdBy === actingId) return true;
  const i = board.members.findIndex((m) => m.id === actingId);
  return i >= 0 && (board.members[i].role ?? (i === 0 ? "admin" : "member")) === "admin";
}

/** A chore with bad data shows as an error card rather than a half-drawn rotation; the others still show. */
export function checkChore(board: ChoreBoard, c: Chore): Check {
  const ids = new Set(board.members.map((m) => m.id));
  if (c.order.length === 0 || c.currentIndex < 0 || c.currentIndex >= c.order.length) {
    return { ok: false, error: `${c.title} has no one to assign it to. Edit it to pick people again.` };
  }
  if (c.order.some((id) => !ids.has(id))) {
    return { ok: false, error: `${c.title} lists someone who isn't in the household any more. Edit it to fix the rotation.` };
  }
  return { ok: true };
}

/** Only rotating chores can be skipped, and only by whoever can edit them. */
export function canSkip(board: ChoreBoard, c: Chore, actingId: string): Check {
  if (c.kind !== "rotating") return { ok: false, error: "Fixed duties don't rotate, so there's no one to skip to." };
  if (!canEdit(board, c, actingId)) return { ok: false, error: "Only the person who added this chore, or an Admin, can skip a turn." };
  return { ok: true };
}
