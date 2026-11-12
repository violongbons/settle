"use client";

import { useState } from "react";
import { formatUSD } from "@/lib/settlement/format";
import type { Member, Transfer } from "@/lib/settlement/types";
import styles from "./settlement.module.css";

type Outcome = { ok: true } | { ok: false; error: string };

/**
 * "Mark settled" for one balance. Only the person who was paid gets the button; the payer is told
 * who has to confirm. Confirming records the payment, so the balance drops for everyone.
 */
export default function SettleAction({
  transfer,
  actingId,
  members,
  onSettle,
}: {
  transfer: Transfer;
  actingId: string;
  members: Member[];
  onSettle: (t: Transfer) => Promise<Outcome>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Unknown";

  if (actingId !== transfer.toId) {
    return (
      <span className={styles.note} data-testid="settle-hint">
        {actingId === transfer.fromId
          ? `Once you've paid, ${name(transfer.toId)} marks it settled`
          : `Only ${name(transfer.toId)} can mark this settled`}
      </span>
    );
  }

  async function confirm() {
    if (saving) return;
    setSaving(true);
    const r = await onSettle(transfer);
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
            data-testid="confirm-settle"
          >
            {saving ? "Saving…" : `Yes, ${name(transfer.fromId)} paid me ${formatUSD(transfer.cents)}`}
          </button>
          <button type="button" className={styles.btn} disabled={saving} onClick={() => setConfirming(false)}>
            Not yet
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
          data-testid="mark-settled"
        >
          Mark settled
        </button>
      )}
      {error && (
        <span className={styles.fieldError} role="alert" data-state="settle-error">
          {error}
        </span>
      )}
    </span>
  );
}
