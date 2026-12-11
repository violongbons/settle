"use client";

import { useId, useState } from "react";
import {
  CATEGORIES,
  parseDollarsToCents,
  sharesFor,
  type ExpenseDraft,
  type FieldErrors,
  type OpResult,
} from "@/lib/settlement/expenses";
import { formatUSD } from "@/lib/settlement/format";
import type { Category, Expense, Ledger } from "@/lib/settlement/types";
import styles from "./settlement.module.css";

/** Label + control + inline error; the error stays outside the <label> so it doesn't become part of the field's name. */
export function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: (props: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => React.ReactNode;
}) {
  const id = useId();
  const errId = `${id}-err`;
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{label}</label>
      {children({ id, "aria-invalid": !!error, "aria-describedby": error ? errId : undefined })}
      {error && (
        <span id={errId} className={styles.fieldError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Used for both "add" (no `initial`) and "edit". */
export default function ExpenseForm({
  ledger,
  actingId,
  initial,
  onSubmit,
  onCancel,
}: {
  ledger: Ledger;
  actingId: string;
  initial?: Expense;
  onSubmit: (draft: ExpenseDraft) => Promise<OpResult>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [amount, setAmount] = useState(initial ? (initial.amountCents / 100).toFixed(2) : "");
  const [date, setDate] = useState(initial?.date ?? today());
  const [category, setCategory] = useState<Category>(initial?.category ?? "groceries");
  const [payerId, setPayerId] = useState(initial?.payerId ?? actingId);
  const [custom, setCustom] = useState(!!initial?.splitAmong);
  const [picked, setPicked] = useState<string[]>(initial?.splitAmong ?? ledger.members.map((m) => m.id));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const name = (id: string) => ledger.members.find((m) => m.id === id)?.name ?? id;
  const exemptNames = ledger.exemptions
    .filter((x) => x.category === category)
    .map((x) => name(x.memberId));

  const cents = parseDollarsToCents(amount) ?? 0;
  const preview = sharesFor(ledger, { category, amountCents: cents, splitAmong: custom ? picked : undefined });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const result = await onSubmit({ title, amount, date, category, payerId, splitAmong: custom ? picked : undefined });
    // On success the parent closes (unmounts) this form, so only failures need handling here.
    if (!result.ok) {
      setSaving(false);
      setErrors(result.fieldErrors ?? {});
      setFormError(result.error);
    }
  }

  return (
    <form className={`${styles.card} ${styles.form}`} onSubmit={submit} noValidate aria-label={initial ? "Edit expense" : "Add expense"}>
      <h2 className={styles.h2}>{initial ? "Edit Expense" : "Add an Expense"}</h2>

      <Field label="Label" error={errors.title}>
        {(f) => <input {...f} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Printer paper" />}
      </Field>

      <div className={styles.fieldRow}>
        <Field label="Amount ($)" error={errors.amount}>
          {(f) => (
            <input {...f} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="24.50" />
          )}
        </Field>
        <Field label="Date" error={errors.date}>
          {(f) => <input {...f} type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
        </Field>
      </div>

      <div className={styles.fieldRow}>
        <Field label="Category">
          {(f) => (
            <select {...f} value={category} onChange={(e) => setCategory(e.target.value as Category)}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label="Paid by" error={errors.payerId}>
          {(f) => (
            <select {...f} value={payerId} onChange={(e) => setPayerId(e.target.value)}>
              {ledger.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <fieldset className={styles.fieldset}>
        <legend>Split</legend>
        <label className={styles.check}>
          <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} />
          Choose who splits this
        </label>
        {custom ? (
          <div className={styles.checks}>
            {ledger.members.map((m) => (
              <label key={m.id} className={styles.check}>
                <input
                  type="checkbox"
                  checked={picked.includes(m.id)}
                  onChange={(e) =>
                    setPicked((p) => (e.target.checked ? [...p, m.id] : p.filter((id) => id !== m.id)))
                  }
                />
                {m.name}
              </label>
            ))}
          </div>
        ) : (
          <p className={styles.note}>
            Split equally among everyone
            {exemptNames.length > 0 ? ` except ${exemptNames.join(", ")} (exempt from ${category})` : ""}.
          </p>
        )}
        {errors.splitAmong && (
          <span className={styles.fieldError} role="alert">
            {errors.splitAmong}
          </span>
        )}
        {preview.length > 0 && (
          <p className={styles.preview} data-testid="share-preview">
            {preview.map((s) => `${name(s.memberId)} ${formatUSD(s.cents)}`).join(" · ")}
          </p>
        )}
      </fieldset>

      {formError && (
        <p className={styles.fieldError} role="alert">
          {formError}
        </p>
      )}

      <div className={styles.footer}>
        <button type="submit" disabled={saving} className={`${styles.btn} ${styles.btnPrimary}`}>
          {saving ? "Saving…" : initial ? "Save changes" : "Add expense"}
        </button>
        <button type="button" className={styles.btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
