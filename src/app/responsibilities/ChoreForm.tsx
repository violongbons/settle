"use client";

import { useState } from "react";
import { assigneeOf, INTERVALS, TITLE_MAX, type ChoreDraft, type DraftErrors } from "@/lib/chores/rotation";
import type { Chore, ChoreBoard, ChoreKind } from "@/lib/chores/types";
import base from "../settlement/settlement.module.css";
import { Field } from "../settlement/ExpenseForm";
import type { SaveResult } from "./ResponsibilitiesApp";
import styles from "./responsibilities.module.css";

/** Add (no `initial`) or edit a chore. Rotating: pick people and put them in order. Fixed: pick one person. */
export default function ChoreForm({
  board,
  actingId,
  today,
  initial,
  onSubmit,
  onCancel,
}: {
  board: ChoreBoard;
  actingId: string;
  today: string;
  initial?: Chore;
  onSubmit: (draft: ChoreDraft) => Promise<SaveResult>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [kind, setKind] = useState<ChoreKind>(initial?.kind ?? "rotating");
  const [intervalDays, setIntervalDays] = useState(initial?.intervalDays ?? 7);
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? today);
  // Rotating order. Starts with everyone, in the order they joined.
  const [order, setOrder] = useState<string[]>(
    initial?.kind === "rotating" ? initial.order : board.members.map((m) => m.id),
  );
  const [assignee, setAssignee] = useState(initial?.kind === "fixed" ? assigneeOf(initial) : actingId);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone who left";
  const left = board.members.filter((m) => !order.includes(m.id));
  const move = (i: number, by: -1 | 1) =>
    setOrder((o) => {
      const next = [...o];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const r = await onSubmit({ title, kind, intervalDays, dueDate, order: kind === "rotating" ? order : [assignee] });
    // On success the parent closes (unmounts) this form, so only failures need handling here.
    if (!r.ok) {
      setSaving(false);
      setErrors("fieldErrors" in r ? r.fieldErrors : {});
      setFormError(r.error);
    }
  }

  return (
    <form className={`${base.card} ${base.form}`} onSubmit={submit} noValidate aria-label={initial ? "Edit chore" : "Add chore"}>
      <h2 className={base.h2}>{initial ? "Edit chore" : "Add a chore"}</h2>

      <Field label="Chore" error={errors.title}>
        {(f) => <input {...f} value={title} maxLength={TITLE_MAX + 20} onChange={(e) => setTitle(e.target.value)} placeholder="Dishes" />}
      </Field>

      <fieldset className={base.fieldset}>
        <legend>Type</legend>
        <div className={base.checks}>
          <label className={base.check}>
            <input type="radio" name="kind" checked={kind === "rotating"} onChange={() => setKind("rotating")} />
            Rotating: takes turns
          </label>
          <label className={base.check}>
            <input type="radio" name="kind" checked={kind === "fixed"} onChange={() => setKind("fixed")} />
            Fixed: always the same person
          </label>
        </div>
      </fieldset>

      <div className={base.fieldRow}>
        <Field label="How often" error={errors.intervalDays}>
          {(f) => (
            <select {...f} value={intervalDays} onChange={(e) => setIntervalDays(Number(e.target.value))}>
              {INTERVALS.map((i) => (
                <option key={i.days} value={i.days}>
                  {i.label}
                </option>
              ))}
              {!INTERVALS.some((i) => i.days === intervalDays) && <option value={intervalDays}>Every {intervalDays} days</option>}
            </select>
          )}
        </Field>
        <Field label={initial ? "Current turn due" : "First turn due"} error={errors.dueDate}>
          {(f) => <input {...f} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />}
        </Field>
      </div>

      {kind === "rotating" ? (
        <fieldset className={base.fieldset}>
          <legend>Turn order</legend>
          {order.length > 0 && (
            <ol className={styles.orderList}>
              {order.map((id, i) => (
                <li key={id} className={styles.orderRow}>
                  <span>
                    {i + 1}. {name(id)}
                    {initial && id === assigneeOf(initial) ? <span className={base.note}> (up now)</span> : null}
                  </span>
                  <span className={base.actions}>
                    <button type="button" className={`${base.btn} ${styles.small}`} disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${name(id)} earlier`}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className={`${base.btn} ${styles.small}`}
                      disabled={i === order.length - 1}
                      onClick={() => move(i, 1)}
                      aria-label={`Move ${name(id)} later`}
                    >
                      ↓
                    </button>
                    <button type="button" className={`${base.btn} ${styles.small}`} onClick={() => setOrder((o) => o.filter((x) => x !== id))} aria-label={`Take ${name(id)} out of the rotation`}>
                      Remove
                    </button>
                  </span>
                </li>
              ))}
            </ol>
          )}
          {left.length > 0 && (
            <div className={base.checks}>
              {left.map((m) => (
                <button key={m.id} type="button" className={`${base.btn} ${styles.small}`} onClick={() => setOrder((o) => [...o, m.id])}>
                  + {m.name}
                </button>
              ))}
            </div>
          )}
          {errors.order && (
            <span className={base.fieldError} role="alert">
              {errors.order}
            </span>
          )}
          <p className={base.note}>
            {initial ? "Whoever is up now stays up if they're still in the list; otherwise the first person is." : "The first person is up first."}
          </p>
        </fieldset>
      ) : (
        <Field label="Assigned to" error={errors.order}>
          {(f) => (
            <select {...f} value={assignee} onChange={(e) => setAssignee(e.target.value)}>
              {board.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}

      {formError && (
        <p className={base.fieldError} role="alert">
          {formError}
        </p>
      )}

      <div className={base.footer}>
        <button type="submit" disabled={saving} className={`${base.btn} ${base.btnPrimary}`}>
          {saving ? "Saving…" : initial ? "Save changes" : "Add chore"}
        </button>
        <button type="button" className={base.btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
