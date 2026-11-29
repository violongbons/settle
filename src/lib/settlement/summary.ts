import { simplify, type TotalsResult } from "./calculate";
import type { Member, PersonTotals, Transfer } from "./types";

/** One payment this person is part of: who owes whom, and how much. */
export type MyLine = { text: string; cents: number; direction: "owe" | "owed"; transfer: Transfer };

export type MySummary =
  | { status: "ok"; totals: PersonTotals; lines: MyLine[] }
  | { status: "not-ok"; result: Exclude<TotalsResult, { status: "ok" }> };

/**
 * One person's slice of the ledger, worded from their side. Nothing here waits on the history
 * minimum; that gate applies to the household settlement only.
 */
export function summaryFor(totalsResult: TotalsResult, memberId: string, members: Member[]): MySummary {
  if (totalsResult.status !== "ok") return { status: "not-ok", result: totalsResult };
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Unknown";
  const self = (id: string) => (id === memberId ? "You" : name(id));

  const totals = totalsResult.totals.find((t) => t.memberId === memberId) ?? {
    memberId,
    paidCents: 0,
    owedCents: 0,
    sentCents: 0,
    receivedCents: 0,
    forgivenCents: 0,
    netCents: 0,
  };
  const lines: MyLine[] = simplify(totalsResult.totals)
    .filter((t) => t.fromId === memberId || t.toId === memberId)
    .map((t) => ({
      // The amount is shown separately, so the text is just "who owes whom".
      text: `${self(t.fromId)} ${t.fromId === memberId ? "owe" : "owes"} ${self(t.toId)}`,
      cents: t.cents,
      direction: t.fromId === memberId ? "owe" : "owed",
      transfer: t,
    }));
  return { status: "ok", totals, lines };
}
