"use client";

import { useState } from "react";
import { canForgive, FORGIVE_THRESHOLD_CENTS, isForgivable } from "@/lib/settlement/calculate";
import { describeTransfer, formatUSD } from "@/lib/settlement/format";
import type { Member, PersonTotals, Transfer } from "@/lib/settlement/types";
import SettleAction from "./SettleAction";
import styles from "./settlement.module.css";

type Outcome = { ok: true } | { ok: false; error: string };

// Settled and forgiven balances are saved as settlements rows, so they leave `transfers` entirely.

export default function SettlementView({
  actingId,
  members,
  totals,
  transfers,
  monthsCovered,
  billPayments,
  onSettle,
  onForgive,
}: {
  actingId: string;
  members: Member[];
  totals: PersonTotals[];
  transfers: Transfer[];
  monthsCovered: number;
  /** Expenses that came from marking a bill paid. They're already in the totals; this just says so. */
  billPayments: number;
  onSettle: (t: Transfer) => Promise<Outcome>;
  onForgive: (t: Transfer) => Promise<Outcome>;
}) {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Unknown";

  if (transfers.length === 0) {
    return (
      <div className={`${styles.state} ${styles.ok}`} role="status" data-state="all-settled">
        <span className={styles.stateLabel}>All squared up</span>
        Nobody owes anybody. Every balance is paid, forgiven, or was never owed.
      </div>
    );
  }

  return (
    <>
      <p className={styles.meta}>
        Based on {monthsCovered} months of shared expenses
        {billPayments > 0 && ` (including ${billPayments} paid bill${billPayments === 1 ? "" : "s"})`} and exemptions.
      </p>

      <section className={styles.card} aria-label="Paid versus owed">
        <table className={styles.table}>
          <thead>
            <tr>
              <th>Person</th>
              <th>Paid</th>
              <th>Owed</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            {totals.map((t) => (
              <tr key={t.memberId}>
                <td>{name(t.memberId)}</td>
                <td>{formatUSD(t.paidCents)}</td>
                <td>{formatUSD(t.owedCents)}</td>
                <td className={t.netCents >= 0 ? styles.pos : styles.neg}>
                  {t.netCents > 0 ? "+" : ""}
                  {formatUSD(t.netCents)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className={styles.card} aria-label="Who owes who">
        <h2 className={styles.h2}>Who Owes Who</h2>
        <ul className={styles.list}>
          {transfers.map((t) => (
            <li key={`${t.fromId}-${t.toId}`} className={styles.row}>
              <span className={styles.line} data-testid="transfer">
                {describeTransfer(t, members)}
              </span>
              <span className={styles.actions}>
                {isForgivable(t) && (
                  <>
                    <span className={`${styles.badge} ${styles.badgeOk}`}>Forgivable</span>
                    {canForgive(t, actingId) ? (
                      <ForgiveAction transfer={t} members={members} onForgive={onForgive} />
                    ) : (
                      <span className={styles.note}>Only {name(t.toId)} can forgive this</span>
                    )}
                  </>
                )}
                <SettleAction transfer={t} actingId={actingId} members={members} onSettle={onSettle} />
              </span>
            </li>
          ))}
        </ul>
        <p className={styles.note}>
          Balances of {formatUSD(FORGIVE_THRESHOLD_CENTS)} or less can be forgiven, but only by the person they&apos;re owed to. Larger balances
          are paid outside Settle (cash, Venmo, …) and then marked settled by the person who was paid.
        </p>
      </section>
    </>
  );
}

/** Forgive with a confirm step, like "Mark settled": it is saved for everyone and can't be undone in the app. */
function ForgiveAction({
  transfer,
  members,
  onForgive,
}: {
  transfer: Transfer;
  members: Member[];
  onForgive: (t: Transfer) => Promise<Outcome>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const from = members.find((m) => m.id === transfer.fromId)?.name ?? "them";

  async function confirm() {
    if (saving) return;
    setSaving(true);
    const r = await onForgive(transfer);
    // On success the balance is gone and this row unmounts, so only failures need handling.
    if (!r.ok) {
      setSaving(false);
      setError(r.error);
    }
  }

  return (
    <span className={styles.settle}>
      {confirming ? (
        <span className={styles.actions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnPrimary}`}
            disabled={saving}
            onClick={confirm}
            data-testid="confirm-forgive"
          >
            {saving ? "Saving…" : `Yes, forgive ${from} ${formatUSD(transfer.cents)}`}
          </button>
          <button type="button" className={styles.btn} disabled={saving} onClick={() => setConfirming(false)}>
            Cancel
          </button>
        </span>
      ) : (
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
          data-testid="forgive"
        >
          Forgive
        </button>
      )}
      {error && (
        <span className={styles.fieldError} role="alert" data-state="forgive-error">
          {error}
        </span>
      )}
    </span>
  );
}
