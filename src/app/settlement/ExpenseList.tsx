"use client";

import { useState } from "react";
import { sharesFor } from "@/lib/settlement/expenses";
import { formatDate, formatUSD } from "@/lib/settlement/format";
import type { Expense, Ledger } from "@/lib/settlement/types";
import styles from "./settlement.module.css";

export default function ExpenseList({
  ledger,
  actingId,
  onEdit,
  onDelete,
}: {
  ledger: Ledger;
  actingId: string;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const name = (id: string) => ledger.members.find((m) => m.id === id)?.name ?? "Unknown";

  if (ledger.expenses.length === 0) {
    return (
      <div className={styles.state} role="status" data-state="no-expenses">
        <span className={styles.stateLabel}>No expenses yet</span>
        Add the first shared expense — rent, groceries, a utility bill — and everyone in the
        household will see it here.
      </div>
    );
  }

  const sorted = [...ledger.expenses].sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));

  return (
    <>
      {ledger.billLabelsMissing && (
        <p className={styles.note} role="status" data-state="bill-labels-missing">
          Couldn&apos;t check which expenses came from bills, so they aren&apos;t labelled. They still count. Reload to try again.
        </p>
      )}
      <ul className={`${styles.card} ${styles.list}`} aria-label="Expenses">
        {sorted.map((e: Expense) => {
          const mine = e.enteredBy === actingId;
          const split = sharesFor(ledger, e)
            .map((s) => `${name(s.memberId)} ${formatUSD(s.cents)}`)
            .join(" · ");
          return (
            <li key={e.id} className={styles.expense} data-testid="expense" data-expense-id={e.id}>
              <div className={styles.expenseMain}>
                <div className={styles.expenseTitle}>
                  {e.title}
                  {e.fromBill && (
                    <span className={`${styles.badge} ${styles.billBadge}`} data-testid="from-bill">
                      Bill
                    </span>
                  )}
                </div>
                <div className={styles.meta}>
                  {formatDate(e.date)} · {e.category} · paid by {name(e.payerId)} · entered by {name(e.enteredBy)}
                </div>
                <div className={styles.meta}>Split: {split || "—"}</div>
              </div>
              <div className={styles.expenseSide}>
                <div className={styles.amount}>{formatUSD(e.amountCents)}</div>
                {mine &&
                  (confirmId === e.id ? (
                    <span className={styles.actions}>
                      <button
                        type="button"
                        className={`${styles.btn} ${styles.btnDanger}`}
                        onClick={() => {
                          setConfirmId(null);
                          onDelete(e.id);
                        }}
                      >
                        Confirm delete
                      </button>
                      <button type="button" className={styles.btn} onClick={() => setConfirmId(null)}>
                        Keep
                      </button>
                    </span>
                  ) : (
                    <span className={styles.actions}>
                      <button type="button" className={styles.btn} onClick={() => onEdit(e.id)}>
                        Edit
                      </button>
                      <button type="button" className={styles.btn} onClick={() => setConfirmId(e.id)}>
                        Delete
                      </button>
                    </span>
                  ))}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}
