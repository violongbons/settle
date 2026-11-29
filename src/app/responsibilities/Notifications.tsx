"use client";

import { useState } from "react";
import base from "../settlement/settlement.module.css";
import type { Result } from "./ResponsibilitiesApp";
import styles from "./responsibilities.module.css";

/**
 * Unread "It's your turn" / "X finished …" messages (AC2, AC4). In-app only for now; email comes later.
 * The Bills page uses it too, with its own `urgent` kinds and label.
 */
export default function Notifications({
  notifications,
  onMarkRead,
  urgent = { kinds: ["your_turn"], label: "It's your turn" },
}: {
  notifications: { id: string; kind: string; body: string; read: boolean }[];
  onMarkRead: (ids: string[]) => Promise<Result>;
  /** Messages of these kinds make the banner a warning, with this label. */
  urgent?: { kinds: string[]; label: string };
}) {
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return null;

  const turn = unread.some((n) => urgent.kinds.includes(n.kind));
  return (
    <section
      className={`${base.state} ${turn ? base.warn : base.ok} ${styles.notices}`}
      aria-label="Notifications"
      data-state="notifications"
    >
      <span className={base.stateLabel}>{turn ? urgent.label : "Updates"}</span>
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
