"use client";

import { useState } from "react";
import { reminderActive, snoozeUntil, statusText } from "@/lib/bills/schedule";
import type { Bill, BillBoard } from "@/lib/bills/types";
import { formatDay } from "@/lib/chores/rotation";
import { formatUSD } from "@/lib/settlement/format";
import base from "../settlement/settlement.module.css";
import type { Result } from "./BillsApp";
import styles from "./bills.module.css";

/**
 * Bills the viewer pays that are inside their reminder window (AC3), each with a snooze (AC4).
 * In-app only: there's no scheduler or email yet, so the reminder is worked out when the page loads.
 */
export default function Reminders({
  board,
  actingId,
  today,
  onSnooze,
}: {
  board: BillBoard;
  actingId: string;
  today: string;
  onSnooze: (b: Bill, until: string) => Promise<Result>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);
  const due = board.bills.filter((b) => reminderActive(b, actingId, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  if (due.length === 0) return null;

  return (
    <section className={`${base.state} ${base.warn} ${styles.reminders}`} aria-label="Bill reminders" data-state="bill-reminders">
      <span className={base.stateLabel}>Bills to pay</span>
      <ul className={styles.reminderList}>
        {due.map((b) => {
          const until = snoozeUntil(b, today);
          return (
            <li key={b.id} className={styles.reminder}>
              <span>
                <strong>{b.title}</strong> ({formatUSD(b.amountCents)}): {statusText(b, today).toLowerCase()}.
              </span>
              <button
                type="button"
                className={`${base.btn} ${styles.small}`}
                disabled={saving !== null}
                onClick={async () => {
                  setSaving(b.id);
                  const r = await onSnooze(b, until);
                  setSaving(null);
                  setError(r.ok ? null : r.error);
                }}
              >
                {saving === b.id ? "Saving…" : `Snooze until ${formatDay(until)}`}
              </button>
            </li>
          );
        })}
      </ul>
      {error && (
        <p className={base.fieldError} role="alert" data-state="snooze-error">
          {error}
        </p>
      )}
    </section>
  );
}
