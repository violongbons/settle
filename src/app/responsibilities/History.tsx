import { formatDate } from "@/lib/settlement/format";
import type { ChoreBoard } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";

/** Who did what, when, with their note. Newest first. */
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

  return (
    <ul className={`${base.card} ${base.list}`} aria-label="Completion history">
      {board.completions.map((c) => (
        <li key={c.id} className={base.row} data-testid="completion">
          <div>
            <div className={base.expenseTitle}>
              {name(c.memberId)} — {title(c.choreId)}
            </div>
            <div className={base.meta}>
              {formatDate(c.completedOn)}
              {c.note ? <>, with a note: “{c.note}”</> : ""}
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
