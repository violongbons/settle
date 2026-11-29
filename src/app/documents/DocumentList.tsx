"use client";

import { useId, useState } from "react";
import { canChange, DOC_MAX_BYTES, DOC_TITLE_MAX, formatBytes, titleFromFileName, type UploadErrors } from "@/lib/docs/rules";
import type { Doc, DocsBoard } from "@/lib/docs/types";
import { useDateOf } from "@/lib/useHydrated";
import { formatDate } from "@/lib/settlement/format";
import base from "../settlement/settlement.module.css";
import { Field } from "../settlement/ExpenseForm";
import type { UploadResult } from "./DocumentsApp";
import { ChangeActions } from "./NoteList";
import styles from "./documents.module.css";

/** Uploaded PDFs, newest first. View opens the file in a new tab (the browser's own PDF viewer). */
export default function DocumentList({ board, actingId, onDelete }: { board: DocsBoard; actingId: string; onDelete: (d: Doc) => void }) {
  const name = (id: string) => (id === actingId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Someone who left");
  const dateOf = useDateOf();
  if (board.documents.length === 0) return <p className={base.note}>No documents yet. Upload a PDF, like the lease, so everyone can find it.</p>;

  return (
    <ul className={`${base.card} ${base.list}`} aria-label="Documents">
      {board.documents.map((d) => (
        <li key={d.id} className={base.row} data-testid="document">
          <div className={base.expenseMain}>
            <div className={base.expenseTitle}>{d.title}</div>
            <div className={base.meta}>
              PDF · {formatBytes(d.sizeBytes)} · {name(d.uploadedBy)} · {formatDate(dateOf(d.createdAt))}
            </div>
          </div>
          <span className={base.actions}>
            {d.url ? (
              <a href={d.url} target="_blank" rel="noopener noreferrer" className={`${base.btn} ${styles.small} ${styles.view}`}>
                View
              </a>
            ) : (
              <span className={base.note}>{board.linkError ? "No link right now" : "Sample, no file"}</span>
            )}
            {canChange(board, d.uploadedBy, actingId) && <ChangeActions what="document" onDelete={() => onDelete(d)} />}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function UploadForm({ onSubmit, onCancel }: { onSubmit: (file: File | null, title: string) => Promise<UploadResult>; onCancel: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState<UploadErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const fileId = useId();

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const r = await onSubmit(file, title);
    // On success the parent closes (unmounts) this form, so only failures need handling here.
    if (!r.ok) {
      setSaving(false);
      setErrors("fieldErrors" in r ? r.fieldErrors : {});
      setFormError(r.error);
    }
  }

  return (
    <form className={`${base.card} ${base.form}`} onSubmit={submit} noValidate aria-label="Upload a PDF">
      <div className={base.field}>
        <label htmlFor={fileId}>PDF (up to {formatBytes(DOC_MAX_BYTES)})</label>
        <input
          id={fileId}
          type="file"
          accept="application/pdf,.pdf"
          aria-invalid={!!errors.file}
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null;
            setFile(f);
            // Start the title from the file name, unless one was already typed.
            if (f && !title.trim()) setTitle(titleFromFileName(f.name));
          }}
        />
        {errors.file && (
          <span className={base.fieldError} role="alert">
            {errors.file}
          </span>
        )}
      </div>
      <Field label="Title" error={errors.title}>
        {(f) => <input {...f} value={title} maxLength={DOC_TITLE_MAX + 20} onChange={(e) => setTitle(e.target.value)} placeholder="Signed lease 2026-27" />}
      </Field>
      {formError && (
        <p className={base.fieldError} role="alert" data-state="upload-error">
          {formError}
        </p>
      )}
      <div className={base.footer}>
        <button type="submit" disabled={saving} className={`${base.btn} ${base.btnPrimary}`}>
          {saving ? "Uploading…" : "Upload"}
        </button>
        <button type="button" className={base.btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
