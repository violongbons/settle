import { formatDate } from "@/lib/settlement/format";
import { daysLate } from "@/lib/chores/rotation";
import type { ChoreBoard, Completion } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";
import styles from "./responsibilities.module.css";

/** Who did what, when, how late, and with what note; skipped turns too. Newest first. */
export default function History({ board }: { board: ChoreBoard }) {
  const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "A former member";
  const title = (id: string) => board.chores.find((c) => c.id === id)?.title ?? "A deleted chore";

  if (board.completions.length === 0) {
    return (
      <div className={base.state} role="status" data-state="no-history">
        <span className={base.stateLabel}>Nothing done yet</span>
        When someone marks a chore complete, it shows up here with the date and any note they left.
      </div>
    );
  }

  const lateness = (x: Completion) => {
    const n = daysLate(x);
    return n > 0 ? `${n} day${n === 1 ? "" : "s"} late` : null;
  };

  return (
    <ul className={`${base.card} ${base.list}`} aria-label="Completion history">
      {board.completions.map((c) => {
        const late = lateness(c);
        const skipped = c.kind === "skipped";
        return (
          <li key={c.id} className={base.row} data-testid="completion" data-kind={c.kind ?? "done"}>
            <div>
              <div className={base.expenseTitle}>
                {name(c.memberId)} — {title(c.choreId)}{" "}
                {skipped && <span className={`${base.badge} ${styles.neutral}`}>Skipped</span>}
                {late && <span className={`${base.badge} ${styles.overdue}`}>{late}</span>}
              </div>
              <div className={base.meta}>
                {skipped
                  ? `Turn skipped by ${c.recordedBy ? name(c.recordedBy) : "someone"} on ${formatDate(c.completedOn)}`
                  : formatDate(c.completedOn)}
                {c.dueOn && (skipped || late) ? ` (was due ${formatDate(c.dueOn)})` : ""}
                {c.note ? <>, with a note: “{c.note}”</> : ""}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
