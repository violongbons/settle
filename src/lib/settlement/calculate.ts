import type { Expense, Exemption, Ledger, Member, PersonTotals, SettlementResult, Transfer } from "./types";

export const MIN_MONTHS = 3;
/** Keep in sync with settlements_forgive_limit in supabase/migrations/0007_forgiveness.sql. */
export const FORGIVE_THRESHOLD_CENTS = 500;

function parseDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

/** Whole calendar months from `from` to `to` (a month counts once its day-of-month is reached). */
function wholeMonthsBetween(from: Date, to: Date): number {
  let months =
    (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + (to.getUTCMonth() - from.getUTCMonth());
  if (to.getUTCDate() < from.getUTCDate()) months -= 1;
  return Math.max(months, 0);
}

/** Who shares this expense: the explicit split if given, else everyone not exempt from its category. */
export function participantsFor(
  e: Pick<Expense, "category" | "splitAmong">,
  members: Member[],
  exemptions: Exemption[],
): Member[] {
  if (e.splitAmong) return members.filter((m) => e.splitAmong!.includes(m.id));
  const exemptIds = new Set(exemptions.filter((x) => x.category === e.category).map((x) => x.memberId));
  return members.filter((m) => !exemptIds.has(m.id));
}

/** Integer-cent shares in participant order; the remainder cents go to the first participants. */
export function splitCents(amountCents: number, count: number): number[] {
  const base = Math.floor(amountCents / count);
  const extra = amountCents % count;
  return Array.from({ length: count }, (_, i) => base + (i < extra ? 1 : 0));
}

export type TotalsResult =
  | { status: "ok"; totals: PersonTotals[] }
  | { status: "empty" }
  | { status: "error"; message: string };

/** Paid / owed / net per member. No history requirement: this is what each person's own summary shows. */
export function computeTotals(ledger: Ledger): TotalsResult {
  const { members, expenses, exemptions } = ledger;
  if (expenses.length === 0) return { status: "empty" };

  const memberIds = new Set(members.map((m) => m.id));
  const paid = new Map(members.map((m) => [m.id, 0]));
  const owed = new Map(members.map((m) => [m.id, 0]));

  for (const e of expenses) {
    if (!memberIds.has(e.payerId)) {
      return { status: "error", message: `"${e.title}" has a payer who isn't in this household.` };
    }
    if (!Number.isInteger(e.amountCents) || e.amountCents <= 0) {
      return { status: "error", message: `"${e.title}" has an invalid amount.` };
    }
    const participants = participantsFor(e, members, exemptions);
    if (participants.length === 0) {
      return {
        status: "error",
        message: e.splitAmong
          ? `"${e.title}" is missing a split — fix that expense and try again.`
          : `"${e.title}" has everyone exempt from ${e.category}. At least one member has to stay in a category for it to split.`,
      };
    }

    const shares = splitCents(e.amountCents, participants.length);
    participants.forEach((m, i) => {
      owed.set(m.id, owed.get(m.id)! + shares[i]);
    });
    paid.set(e.payerId, paid.get(e.payerId)! + e.amountCents);
  }

  // Settled payments move money from payer to payee, so they reduce what's still owed.
  // A forgiven balance clears the debt the same way, without money changing hands.
  const sent = new Map(members.map((m) => [m.id, 0]));
  const received = new Map(members.map((m) => [m.id, 0]));
  const forgiven = new Map(members.map((m) => [m.id, 0]));
  for (const p of ledger.payments ?? []) {
    if (!memberIds.has(p.fromId) || !memberIds.has(p.toId)) {
      return { status: "error", message: "A recorded payment involves someone who isn't in this household." };
    }
    if (p.kind === "forgiven") {
      forgiven.set(p.fromId, forgiven.get(p.fromId)! + p.cents);
      forgiven.set(p.toId, forgiven.get(p.toId)! - p.cents);
    } else {
      sent.set(p.fromId, sent.get(p.fromId)! + p.cents);
      received.set(p.toId, received.get(p.toId)! + p.cents);
    }
  }

  const totals: PersonTotals[] = members.map((m) => ({
    memberId: m.id,
    paidCents: paid.get(m.id)!,
    owedCents: owed.get(m.id)!,
    sentCents: sent.get(m.id)!,
    receivedCents: received.get(m.id)!,
    forgivenCents: forgiven.get(m.id)!,
    netCents: paid.get(m.id)! - owed.get(m.id)! + sent.get(m.id)! - received.get(m.id)! + forgiven.get(m.id)!,
  }));
  return { status: "ok", totals };
}

/** The household settlement: totals plus who-pays-whom, but only once there are MIN_MONTHS of history. */
export function calculateSettlement(ledger: Ledger): SettlementResult {
  const t = computeTotals(ledger);
  if (t.status !== "ok") return t;

  const dates = ledger.expenses.map((e) => parseDate(e.date)).sort((a, b) => a.getTime() - b.getTime());
  const first = dates[0];
  const last = dates[dates.length - 1];
  const monthsCovered = wholeMonthsBetween(first, last);
  if (monthsCovered < MIN_MONTHS) {
    const weeksCovered = Math.max(Math.round((last.getTime() - first.getTime()) / (7 * 86_400_000)), 1);
    return { status: "insufficient-history", monthsCovered, weeksCovered };
  }

  return { status: "ok", totals: t.totals, transfers: simplify(t.totals), monthsCovered };
}

/** Greedy: largest debtor pays largest creditor. Yields at most n-1 transfers. */
export function simplify(totals: PersonTotals[]): Transfer[] {
  const creditors = totals
    .filter((t) => t.netCents > 0)
    .map((t) => ({ id: t.memberId, cents: t.netCents }));
  const debtors = totals
    .filter((t) => t.netCents < 0)
    .map((t) => ({ id: t.memberId, cents: -t.netCents }));
  const transfers: Transfer[] = [];

  while (creditors.length && debtors.length) {
    creditors.sort((a, b) => b.cents - a.cents);
    debtors.sort((a, b) => b.cents - a.cents);
    const c = creditors[0];
    const d = debtors[0];
    const cents = Math.min(c.cents, d.cents);
    transfers.push({ fromId: d.id, toId: c.id, cents });
    c.cents -= cents;
    d.cents -= cents;
    if (c.cents === 0) creditors.shift();
    if (d.cents === 0) debtors.shift();
  }
  return transfers;
}

export function isForgivable(t: Transfer): boolean {
  return t.cents <= FORGIVE_THRESHOLD_CENTS;
}

/** Only the person owed the money can forgive it. */
export function canForgive(t: Transfer, actorId: string): boolean {
  return isForgivable(t) && t.toId === actorId;
}
