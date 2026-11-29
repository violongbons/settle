"use client";

import { Fragment } from "react";
import { formatDate } from "@/lib/settlement/format";
import { assigneeOf, checkChore, dueStatus, formatDay, INTERVALS, lastCompletion, upcoming, type DueStatus } from "@/lib/chores/rotation";
import type { Chore } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";
import { ChoreActions, CompleteControl, type CardProps } from "./ChoreControls";
import styles from "./responsibilities.module.css";

export const STATUS_LABEL: Record<DueStatus, string> = { upcoming: "Upcoming", due: "Due today", overdue: "Overdue" };

const STATUS_CLASS: Record<DueStatus, string> = { upcoming: styles.neutral, due: styles.due, overdue: styles.overdue };

export const cadence = (days: number) => INTERVALS.find((i) => i.days === days)?.label ?? `Every ${days} days`;

/** One rotating chore: the order, who did it last, who's up, and the next few turns (AC1, AC2). */
export default function RotationCard(props: { chore: Chore } & CardProps) {
  const { chore, board, actingId, today } = props;
  const name = (id: string) => (id === actingId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Unknown");

  const check = checkChore(board, chore);
  if (!check.ok) {
    return (
      <section className={`${base.state} ${base.error}`} role="alert" data-state="chore-error" aria-label={chore.title}>
        <span className={base.stateLabel}>Can&apos;t show this rotation</span>
        {check.error}
        <div className={styles.cardFoot}>
          <ChoreActions {...props} />
        </div>
      </section>
    );
  }

  const up = assigneeOf(chore);
  const last = lastCompletion(board, chore.id);
  const status = dueStatus(chore, today);
  const mine = up === actingId;

  return (
    <section className={base.card} aria-label={chore.title} data-testid="rotation" data-chore-id={chore.id}>
      <div className={styles.cardHead}>
        <h3 className={styles.choreTitle}>{chore.title}</h3>
        <span className={`${base.badge} ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>
      </div>
      <p className={base.meta}>{cadence(chore.intervalDays)} rotation</p>

      <ol className={styles.track} aria-label="Rotation order">
        {chore.order.map((id, i) => (
          <Fragment key={id}>
            <li className={`${styles.stop} ${i === chore.currentIndex ? styles.current : ""}`} aria-current={i === chore.currentIndex ? "step" : undefined}>
              {name(id)}
            </li>
            <li className={styles.arrow} aria-hidden="true">
              →
            </li>
          </Fragment>
        ))}
        <li className={styles.again}>{name(chore.order[0])} again</li>
      </ol>

      <p className={styles.status} data-testid="turn-line">
        {last ? `${name(last.memberId)} completed the last turn on ${formatDate(last.completedOn)}. ` : "Nobody has completed a turn yet. "}
        <strong>{mine ? "You're up now" : `${name(up)} is up now`}</strong>, due {formatDay(chore.dueDate)}
        {status === "overdue" ? " (overdue)" : ""}.
      </p>

      <details className={styles.schedule} open>
        <summary>Coming up</summary>
        <ul aria-label={`Upcoming turns for ${chore.title}`}>
          {upcoming(chore).map((t) => (
            <li key={t.date}>
              <span>{formatDay(t.date)}</span> <span>{name(t.memberId)}</span>
            </li>
          ))}
        </ul>
      </details>

      <div className={styles.cardFoot}>
        <CompleteControl {...props} />
        <ChoreActions {...props} />
      </div>
    </section>
  );
}
