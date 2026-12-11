import { participantsFor, splitCents } from "./calculate";
import type { Category, Expense, Ledger } from "./types";

export const CATEGORIES: Category[] = ["rent", "utilities", "groceries", "internet", "streaming"];

/** What the form holds: raw strings, before validation. */
export type ExpenseDraft = {
  title: string;
  /** Dollars as typed, e.g. "24.50" */
  amount: string;
  /** YYYY-MM-DD */
  date: string;
  category: Category;
  payerId: string;
  /** Omit for "equal among everyone not exempt from the category". */
  splitAmong?: string[];
};

export type FieldErrors = Partial<Record<"title" | "amount" | "date" | "payerId" | "splitAmong", string>>;

export type OpResult =
  | { ok: true; ledger: Ledger }
  | { ok: false; error: string; fieldErrors?: FieldErrors };

const DOLLARS = /^\$?(\d{1,7})(?:\.(\d{1,2}))?$/;

export function parseDollarsToCents(input: string): number | null {
  const m = DOLLARS.exec(input.trim());
  if (!m) return null;
  const cents = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

function isRealDate(iso: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

type Validated = { ok: true; fields: Omit<Expense, "id" | "enteredBy"> } | { ok: false; fieldErrors: FieldErrors };

export function validateDraft(ledger: Ledger, draft: ExpenseDraft): Validated {
  const fieldErrors: FieldErrors = {};
  const title = draft.title.trim();
  if (!title) fieldErrors.title = "Give the expense a label.";

  const amountCents = parseDollarsToCents(draft.amount);
  if (amountCents === null) {
    fieldErrors.amount = "Enter an amount above $0 with at most 2 decimals, like 24.50.";
  }
  if (!isRealDate(draft.date)) fieldErrors.date = "Pick a valid date.";

  const memberIds = new Set(ledger.members.map((m) => m.id));
  if (!memberIds.has(draft.payerId)) fieldErrors.payerId = "Pick who paid.";

  if (draft.splitAmong) {
    if (draft.splitAmong.length === 0) fieldErrors.splitAmong = "Pick at least one person to split with.";
    else if (draft.splitAmong.some((id) => !memberIds.has(id))) fieldErrors.splitAmong = "Unknown person in the split.";
  } else if (participantsFor({ category: draft.category }, ledger.members, ledger.exemptions).length === 0) {
    fieldErrors.splitAmong = `Everyone is exempt from ${draft.category}. Pick people to split with.`;
  }

  if (Object.keys(fieldErrors).length > 0 || amountCents === null) return { ok: false, fieldErrors };
  return {
    ok: true,
    fields: {
      title,
      date: draft.date,
      category: draft.category,
      payerId: draft.payerId,
      amountCents,
      ...(draft.splitAmong ? { splitAmong: draft.splitAmong } : {}),
    },
  };
}

const nameOf = (ledger: Ledger, id: string) => ledger.members.find((m) => m.id === id)?.name ?? "someone else";

export function newId(prefix = "e"): string {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function createExpense(ledger: Ledger, actorId: string, draft: ExpenseDraft): OpResult {
  if (!ledger.members.some((m) => m.id === actorId)) {
    return { ok: false, error: "Pick who you are before adding an expense." };
  }
  const v = validateDraft(ledger, draft);
  if (!v.ok) return { ok: false, error: "Fix the highlighted fields.", fieldErrors: v.fieldErrors };
  const expense: Expense = { ...v.fields, id: newId(), enteredBy: actorId };
  return { ok: true, ledger: { ...ledger, expenses: [...ledger.expenses, expense] } };
}

function ownedBy(ledger: Ledger, actorId: string, id: string, verb: "edit" | "delete"): OpResult | Expense {
  const e = ledger.expenses.find((x) => x.id === id);
  if (!e) return { ok: false, error: "That expense no longer exists." };
  if (e.enteredBy !== actorId) {
    return { ok: false, error: `Only ${nameOf(ledger, e.enteredBy)} can ${verb} this expense.` };
  }
  return e;
}

export function updateExpense(ledger: Ledger, actorId: string, id: string, draft: ExpenseDraft): OpResult {
  const owned = ownedBy(ledger, actorId, id, "edit");
  if (!("id" in owned)) return owned;
  const v = validateDraft(ledger, draft);
  if (!v.ok) return { ok: false, error: "Fix the highlighted fields.", fieldErrors: v.fieldErrors };
  // enteredBy and id are never taken from the draft; an expense from a bill stays labelled after an edit.
  const updated: Expense = { ...v.fields, id: owned.id, enteredBy: owned.enteredBy, ...(owned.fromBill ? { fromBill: true } : {}) };
  return { ok: true, ledger: { ...ledger, expenses: ledger.expenses.map((x) => (x.id === id ? updated : x)) } };
}

export function deleteExpense(ledger: Ledger, actorId: string, id: string): OpResult {
  const owned = ownedBy(ledger, actorId, id, "delete");
  if (!("id" in owned)) return owned;
  return { ok: true, ledger: { ...ledger, expenses: ledger.expenses.filter((x) => x.id !== id) } };
}

export type Share = { memberId: string; cents: number };

/** Per-person shares for an expense (or an in-progress draft), using the same rule as the settlement calc. */
export function sharesFor(
  ledger: Ledger,
  e: { category: Category; amountCents: number; splitAmong?: string[] },
): Share[] {
  const people = participantsFor(e, ledger.members, ledger.exemptions);
  if (people.length === 0 || e.amountCents <= 0) return [];
  const cents = splitCents(e.amountCents, people.length);
  return people.map((m, i) => ({ memberId: m.id, cents: cents[i] }));
}
