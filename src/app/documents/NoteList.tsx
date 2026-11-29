"use client";

import { useState } from "react";
import { canChange, NOTE_BODY_MAX, NOTE_TITLE_MAX, type NoteDraft, type NoteErrors } from "@/lib/docs/rules";
import type { DocsBoard, Note } from "@/lib/docs/types";
import { formatDate } from "@/lib/settlement/format";
import { useDateOf } from "@/lib/useHydrated";
import base from "../settlement/settlement.module.css";
import { Field } from "../settlement/ExpenseForm";
import type { NoteSaveResult } from "./DocumentsApp";
import styles from "./documents.module.css";

/** Shared notes, most recently changed first. Everyone reads them; the author or an Admin can change them. */
export default function NoteList({
  board,
  actingId,
  hide,
  onEdit,
  onDelete,
}: {
  board: DocsBoard;
  actingId: string;
  /** The note being edited, shown as the form instead. */
  hide?: string;
  onEdit: (id: string) => void;
  onDelete: (n: Note) => void;
}) {
  const name = (id: string) => (id === actingId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Someone who left");
  const dateOf = useDateOf();
  const notes = board.notes.filter((n) => n.id !== hide);
  if (board.notes.length === 0) return <p className={base.note}>No notes yet. Lease dates, contacts and house rules are good ones to start with.</p>;

  return (
    <ul className={styles.notes} aria-label="Notes">
      {notes.map((n) => (
        <li key={n.id} className={base.card} data-testid="note">
          <div className={styles.head}>
            <h3 className={styles.noteTitle}>{n.title}</h3>
            {canChange(board, n.createdBy, actingId) && <ChangeActions what="note" onEdit={() => onEdit(n.id)} onDelete={() => onDelete(n)} />}
          </div>
          {n.body && <p className={styles.body}>{n.body}</p>}
          <p className={base.meta}>
            {name(n.createdBy)} · {n.updatedAt !== n.createdAt ? "updated " : ""}
            {formatDate(dateOf(n.updatedAt))}
          </p>
        </li>
      ))}
    </ul>
  );
}

/** Edit / Delete, with Delete asking first. Also used for documents (no Edit). */
export function ChangeActions({ what, onEdit, onDelete }: { what: string; onEdit?: () => void; onDelete: () => void }) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <span className={base.actions}>
        <button
          type="button"
          className={`${base.btn} ${base.btnDanger} ${styles.small}`}
          onClick={() => {
            setConfirming(false);
            onDelete();
          }}
        >
          Delete {what}
        </button>
        <button type="button" className={`${base.btn} ${styles.small}`} onClick={() => setConfirming(false)}>
          Keep
        </button>
      </span>
    );
  }
  return (
    <span className={base.actions}>
      {onEdit && (
        <button type="button" className={`${base.btn} ${styles.small}`} onClick={onEdit}>
          Edit
        </button>
      )}
      <button type="button" className={`${base.btn} ${styles.small}`} onClick={() => setConfirming(true)}>
        Delete
      </button>
    </span>
  );
}

export function NoteForm({ initial, onSubmit, onCancel }: { initial?: Note; onSubmit: (d: NoteDraft) => Promise<NoteSaveResult>; onCancel: () => void }) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [errors, setErrors] = useState<NoteErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const r = await onSubmit({ title, body });
    // On success the parent closes (unmounts) this form, so only failures need handling here.
    if (!r.ok) {
      setSaving(false);
      setErrors("fieldErrors" in r ? r.fieldErrors : {});
      setFormError(r.error);
    }
  }

  return (
    <form className={`${base.card} ${base.form}`} onSubmit={submit} noValidate aria-label={initial ? "Edit note" : "Write a note"}>
      <Field label="Title" error={errors.title}>
        {(f) => <input {...f} value={title} maxLength={NOTE_TITLE_MAX + 20} onChange={(e) => setTitle(e.target.value)} placeholder="Lease and landlord" />}
      </Field>
      <Field label="Note" error={errors.body}>
        {(f) => (
          <textarea
            {...f}
            className={styles.textarea}
            value={body}
            rows={6}
            onChange={(e) => setBody(e.target.value)}
            placeholder={"Lease ends Jul 31.\nLandlord: Dana, (555) 014-2290."}
          />
        )}
      </Field>
      <p className={base.note}>
        {body.length.toLocaleString("en-US")} / {NOTE_BODY_MAX.toLocaleString("en-US")} characters. Everyone in the household can read
        this, so leave passwords out.
      </p>
      {formError && (
        <p className={base.fieldError} role="alert">
          {formError}
        </p>
      )}
      <div className={base.footer}>
        <button type="submit" disabled={saving} className={`${base.btn} ${base.btnPrimary}`}>
          {saving ? "Saving…" : initial ? "Save changes" : "Save note"}
        </button>
        <button type="button" className={base.btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
