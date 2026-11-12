"use client";

import { useState } from "react";
import { canForgive, FORGIVE_THRESHOLD_CENTS, isForgivable } from "@/lib/settlement/calculate";
import { describeTransfer, formatUSD } from "@/lib/settlement/format";
import type { Member, PersonTotals, Transfer } from "@/lib/settlement/types";
import SettleAction from "./SettleAction";
import styles from "./settlement.module.css";

// "Settled" isn't tracked here: it's a recorded payment, so a settled balance leaves `transfers` entirely.
type Resolution = "open" | "forgiven";

export default function SettlementView({
  actingId,
  members,
  totals,
  transfers,
  monthsCovered,
  onSettle,
}: {
  actingId: string;
  members: Member[];
  totals: PersonTotals[];
  transfers: Transfer[];
  monthsCovered: number;
  onSettle: (t: Transfer) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const [resolved, setResolved] = useState<Resolution[]>(() => transfers.map(() => "open"));
  const [didReset, setDidReset] = useState(false);

  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Unknown";
  const allResolved = resolved.every((r) => r !== "open");
  const resolve = (i: number, r: Resolution) => {
    if (r === "forgiven" && !canForgive(transfers[i], actingId)) return;
    // (forgiving is still local to this screen; only settling is recorded)
    setResolved((prev) => prev.map((p, idx) => (idx === i ? r : p)));
  };

  if (didReset || transfers.length === 0) {
    return (
      <div className={`${styles.state} ${styles.ok}`} role="status" data-state="all-settled">
        <span className={styles.stateLabel}>All squared up</span>
        {didReset
          ? "Balances reset. Everyone is settled for the period shown."
          : "Nobody owes anybody. Every balance is paid or was never owed."}
        {didReset && (
          <p className={styles.note}>Reset isn&apos;t saved to a server yet, so it clears when you reload the page.</p>
        )}
      </div>
    );
  }

  return (
    <>
      <p className={styles.meta}>
        Based on {monthsCovered} months of shared expenses and exemptions.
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
        <h2 className={styles.h2}>Who owes who</h2>
        <ul className={styles.list}>
          {transfers.map((t, i) => {
            const forgivable = isForgivable(t);
            const mayForgive = canForgive(t, actingId);
            const r = resolved[i];
            return (
              <li key={`${t.fromId}-${t.toId}`} className={styles.row} data-resolution={r}>
                <span
                  className={`${styles.line} ${r !== "open" ? styles.done : ""}`}
                  data-testid="transfer"
                >
                  {describeTransfer(t, members)}
                </span>
                <span className={styles.actions}>
                  {r === "open" && forgivable && (
                    <>
                      <span className={`${styles.badge} ${styles.badgeOk}`}>Forgivable</span>
                      {mayForgive ? (
                        <button type="button" className={styles.btn} onClick={() => resolve(i, "forgiven")}>
                          Forgive
                        </button>
                      ) : (
                        <span className={styles.note}>Only {name(t.toId)} can forgive this</span>
                      )}
                    </>
                  )}
                  {r === "open" && (
                    <SettleAction transfer={t} actingId={actingId} members={members} onSettle={onSettle} />
                  )}
                  {r === "forgiven" && <span className={`${styles.badge} ${styles.badgeOk}`}>Forgiven</span>}
                </span>
              </li>
            );
          })}
        </ul>
        <p className={styles.note}>
          Balances of {formatUSD(FORGIVE_THRESHOLD_CENTS)} or less can be forgiven, but only by the person they&apos;re owed to. Larger balances
          are paid outside Settle (cash, Venmo, …) and then marked settled by the person who was paid.
        </p>
      </section>

      <div className={styles.footer}>
        <button
          type="button"
          className={`${styles.btn} ${styles.btnPrimary}`}
          disabled={!allResolved}
          onClick={() => setDidReset(true)}
        >
          Reset balances
        </button>
        {!allResolved && (
          <span className={styles.note}>
            Available once every balance is settled or forgiven.
          </span>
        )}
      </div>
    </>
  );
}
