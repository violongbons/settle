import { computeTotals, FORGIVE_THRESHOLD_CENTS, simplify } from "./calculate";
import { newId, type OpResult } from "./expenses";
import { formatUSD } from "./format";
import type { Ledger, Transfer } from "./types";

/**
 * Record that `transfer` was paid. Only the person who was paid (the payee) can do this, and only
 * for a balance that is still open at the amount shown, so a stale screen can't settle the wrong sum.
 */
export function recordSettlement(ledger: Ledger, actorId: string, transfer: Transfer): OpResult {
  return clearBalance(ledger, actorId, transfer, "paid");
}

/**
 * Forgive a small balance (PRD 7.4): same rules as settling, plus it must be within the forgive threshold.
 * Saved like a payment, so it clears the balance for everyone and survives a reload.
 */
export function recordForgiveness(ledger: Ledger, actorId: string, transfer: Transfer): OpResult {
  return clearBalance(ledger, actorId, transfer, "forgiven");
}

function clearBalance(ledger: Ledger, actorId: string, transfer: Transfer, kind: "paid" | "forgiven"): OpResult {
  const verb = kind === "paid" ? "mark this settled, because they're the one who was paid" : "forgive this, because it's owed to them";
  const nameOf = (id: string) => ledger.members.find((m) => m.id === id)?.name ?? "someone else";
  if (!ledger.members.some((m) => m.id === actorId)) {
    return { ok: false, error: `Pick who you are before ${kind === "paid" ? "marking something settled" : "forgiving a balance"}.` };
  }
  const totals = computeTotals(ledger);
  if (totals.status !== "ok") return { ok: false, error: `There's nothing to ${kind === "paid" ? "settle" : "forgive"} right now.` };

  const open = simplify(totals.totals).find((t) => t.fromId === transfer.fromId && t.toId === transfer.toId);
  if (!open) {
    return { ok: false, error: "That balance was already settled, forgiven, or has changed. Reload to see the latest." };
  }
  if (open.toId !== actorId) {
    return { ok: false, error: `Only ${nameOf(open.toId)} can ${verb}.` };
  }
  if (open.cents !== transfer.cents) {
    return {
      ok: false,
      error: `That balance is now ${formatUSD(open.cents)}, not ${formatUSD(transfer.cents)}. Check it and try again.`,
    };
  }

  if (kind === "forgiven" && open.cents > FORGIVE_THRESHOLD_CENTS) {
    return { ok: false, error: `Only balances of ${formatUSD(FORGIVE_THRESHOLD_CENTS)} or less can be forgiven. Settle this one instead.` };
  }

  const payment = { id: newId("p"), fromId: open.fromId, toId: open.toId, cents: open.cents, recordedBy: actorId, kind };
  return { ok: true, ledger: { ...ledger, payments: [...(ledger.payments ?? []), payment] } };
}
