"use client";

import { formatDate } from "@/lib/settlement/format";
import { assigneeOf, checkChore, dueStatus, formatDay, lastCompletion } from "@/lib/chores/rotation";
import type { Chore } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";
import { ChoreActions, CompleteControl, type CardProps } from "./ChoreControls";
import { cadence, STATUS_LABEL } from "./RotationCard";
import styles from "./responsibilities.module.css";

/** Duties that always land on the same person: completion is tracked, nobody rotates in (AC6). */
export default function FixedDuties({ chores, ...props }: { chores: Chore[] } & CardProps) {
  const { board, actingId, today } = props;
  const name = (id: string) => (id === actingId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Unknown");

  if (chores.length === 0) {
    return <p className={base.note}>No fixed duties. Add one for a chore that always belongs to the same person.</p>;
  }

  return (
    <ul className={`${base.card} ${base.list}`} aria-label="Fixed duties">
      {chores.map((c) => {
        const check = checkChore(board, c);
        if (!check.ok) {
          return (
            <li key={c.id} className={base.row} role="alert" data-state="chore-error">
              <span className={base.neg}>{check.error}</span>
              <ChoreActions chore={c} {...props} />
            </li>
          );
        }
        const last = lastCompletion(board, c.id);
        const status = dueStatus(c, today);
        return (
          <li key={c.id} className={styles.fixed} data-testid="fixed-duty" data-chore-id={c.id}>
            <div className={base.expenseMain}>
              <div className={base.expenseTitle}>
                {c.title}{" "}
                <span className={`${base.badge} ${styles.neutral}`}>Fixed · assigned to {name(assigneeOf(c))}</span>
              </div>
              <div className={base.meta}>
                {cadence(c.intervalDays)}, doesn&apos;t rotate. {last ? `Last done ${formatDate(last.completedOn)}.` : "Not done yet."}{" "}
                Next: {formatDay(c.dueDate)}
                {status !== "upcoming" ? ` (${STATUS_LABEL[status].toLowerCase()})` : ""}.
              </div>
            </div>
            <div className={styles.fixedSide}>
              <CompleteControl chore={c} {...props} />
              <ChoreActions chore={c} {...props} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
