"use client";

import { useState } from "react";
import type { ChoreNotification } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";
import type { Result } from "./ResponsibilitiesApp";
import styles from "./responsibilities.module.css";

/** Unread "It's your turn" / "X finished …" messages (AC2, AC4). In-app only for now; email comes later. */
export default function Notifications({
  notifications,
  onMarkRead,
}: {
  notifications: ChoreNotification[];
  onMarkRead: (ids: string[]) => Promise<Result>;
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return null;

  const turn = unread.some((n) => n.kind === "your_turn");
  return (
    <section
      className={`${base.state} ${turn ? base.warn : base.ok} ${styles.notices}`}
      aria-label="Notifications"
      data-state="notifications"
    >
      <span className={base.stateLabel}>{turn ? "It's your turn" : "Updates"}</span>
      <ul className={styles.noticeList}>
        {unread.map((n) => (
          <li key={n.id} data-kind={n.kind}>
            {n.body}
          </li>
        ))}
      </ul>
      {error && (
        <p className={base.fieldError} role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className={base.btn}
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          const r = await onMarkRead(unread.map((n) => n.id));
          setSaving(false);
          setError(r.ok ? null : r.error);
        }}
      >
        {saving ? "Saving…" : "Mark all read"}
      </button>
    </section>
  );
}
