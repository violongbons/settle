"use client";

import { useId, useState } from "react";
import { assigneeOf, canComplete, canEdit, canSkip, formatDay, NOTE_MAX } from "@/lib/chores/rotation";
import type { Chore, ChoreBoard } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";
import type { Result } from "./ResponsibilitiesApp";
import styles from "./responsibilities.module.css";

export type CardProps = {
  board: ChoreBoard;
  actingId: string;
  today: string;
  onComplete: (c: Chore, note: string) => Promise<Result>;
  onEdit: (id: string) => void;
  onDelete: (c: Chore) => void;
  /** Creator or Admin, rotating chores only: pass the turn on without it being done. */
  onSkip: (c: Chore) => void;
};

/**
 * "Mark complete" with an optional note (AC5). Only the person who's up sees the button; before a
 * rotating chore's due date it's disabled with the reason next to it (AC3).
 */
export function CompleteControl({ chore, board, actingId, today, onComplete }: { chore: Chore } & CardProps) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const noteId = useId();

  if (assigneeOf(chore) !== actingId) return null;

  const check = canComplete(board, chore, actingId, today);
  if (!check.ok) {
    return (
      <div className={styles.complete}>
        <button type="button" className={`${base.btn} ${base.btnPrimary}`} disabled aria-describedby={`${noteId}-why`}>
          Mark complete
        </button>
        <span id={`${noteId}-why`} className={base.note} data-state="not-due">
          Available starting {formatDay(chore.dueDate)}. It can&apos;t be marked done ahead of the due date.
        </span>
      </div>
    );
  }

  if (!open) {
    return (
      <div className={styles.complete}>
        <button type="button" className={`${base.btn} ${base.btnPrimary}`} onClick={() => setOpen(true)}>
          Mark complete
        </button>
      </div>
    );
  }

  const tooLong = note.trim().length > NOTE_MAX;
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving || tooLong) return;
    setSaving(true);
    const r = await onComplete(chore, note);
    setSaving(false);
    if (r.ok) {
      setOpen(false);
      setNote("");
      setError(null);
    } else {
      setError(r.error);
    }
  }

  return (
    <form className={`${base.form} ${styles.completeForm}`} onSubmit={submit} aria-label={`Mark ${chore.title} complete`}>
      <div className={base.field}>
        <label htmlFor={noteId}>Note (optional)</label>
        <textarea
          id={noteId}
          className={styles.textarea}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          rows={2}
          placeholder="Anything others should know, e.g. “swapped with Devon this week”"
          aria-invalid={tooLong}
        />
        {tooLong && (
          <span className={base.fieldError} role="alert">
            Keep the note to {NOTE_MAX} characters.
          </span>
        )}
      </div>
      {error && (
        <p className={base.fieldError} role="alert" data-state="complete-error">
          {error}
        </p>
      )}
      <div className={base.footer}>
        <button type="submit" disabled={saving || tooLong} className={`${base.btn} ${base.btnPrimary}`}>
          {saving ? "Saving…" : "Done"}
        </button>
        <button type="button" className={base.btn} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/**
 * Skip turn / edit / delete, for whoever added the chore or an Admin. Skip and delete ask first, like
 * deleting an expense.
 */
export function ChoreActions({ chore, board, actingId, onEdit, onDelete, onSkip }: { chore: Chore } & CardProps) {
  const [confirming, setConfirming] = useState<"skip" | "delete" | null>(null);
  if (!canEdit(board, chore, actingId)) return null;
  const upName = board.members.find((m) => m.id === assigneeOf(chore))?.name ?? "this person";
  const whose = assigneeOf(chore) === actingId ? "your" : `${upName}'s`;

  if (confirming === "skip") {
    return (
      <span className={base.actions}>
        <button
          type="button"
          className={`${base.btn} ${base.btnPrimary}`}
          onClick={() => {
            setConfirming(null);
            onSkip(chore);
          }}
        >
          Skip {whose} turn
        </button>
        <button type="button" className={base.btn} onClick={() => setConfirming(null)}>
          Cancel
        </button>
      </span>
    );
  }
  if (confirming === "delete") {
    return (
      <span className={base.actions}>
        <button
          type="button"
          className={`${base.btn} ${base.btnDanger}`}
          onClick={() => {
            setConfirming(null);
            onDelete(chore);
          }}
        >
          Delete chore and its history
        </button>
        <button type="button" className={base.btn} onClick={() => setConfirming(null)}>
          Keep
        </button>
      </span>
    );
  }
  return (
    <span className={base.actions}>
      {canSkip(board, chore, actingId).ok && (
        <button type="button" className={base.btn} onClick={() => setConfirming("skip")}>
          Skip turn
        </button>
      )}
      <button type="button" className={base.btn} onClick={() => onEdit(chore.id)}>
        Edit
      </button>
      <button type="button" className={base.btn} onClick={() => setConfirming("delete")}>
        Delete
      </button>
    </span>
  );
}
