import { computeTotals, simplify } from "./calculate";
import { newId, type OpResult } from "./expenses";
import { formatUSD } from "./format";
import type { Ledger, Transfer } from "./types";

/**
 * Record that `transfer` was paid. Only the person who was paid (the payee) can do this, and only
 * for a balance that is still open at the amount shown, so a stale screen can't settle the wrong sum.
 */
export function recordSettlement(ledger: Ledger, actorId: string, transfer: Transfer): OpResult {
  const nameOf = (id: string) => ledger.members.find((m) => m.id === id)?.name ?? "someone else";
  if (!ledger.members.some((m) => m.id === actorId)) {
    return { ok: false, error: "Pick who you are before marking something settled." };
  }
  const totals = computeTotals(ledger);
  if (totals.status !== "ok") return { ok: false, error: "There's nothing to settle right now." };

  const open = simplify(totals.totals).find((t) => t.fromId === transfer.fromId && t.toId === transfer.toId);
  if (!open) {
    return { ok: false, error: "That balance was already settled or has changed. Reload to see the latest." };
  }
  if (open.toId !== actorId) {
    return { ok: false, error: `Only ${nameOf(open.toId)} can mark this settled, because they're the one who was paid.` };
  }
  if (open.cents !== transfer.cents) {
    return {
      ok: false,
      error: `That balance is now ${formatUSD(open.cents)}, not ${formatUSD(transfer.cents)}. Check it and try again.`,
    };
  }

  const payment = { id: newId("p"), fromId: open.fromId, toId: open.toId, cents: open.cents, recordedBy: actorId };
  return { ok: true, ledger: { ...ledger, payments: [...(ledger.payments ?? []), payment] } };
}
