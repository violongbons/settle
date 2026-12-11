"use client";

import { useState } from "react";
import { REMINDERS, REPEATS, TITLE_MAX, type BillDraft, type DraftErrors } from "@/lib/bills/schedule";
import type { Bill, BillBoard, Category, RepeatMonths } from "@/lib/bills/types";
import { CATEGORIES, parseDollarsToCents, sharesFor } from "@/lib/settlement/expenses";
import { formatUSD } from "@/lib/settlement/format";
import base from "../settlement/settlement.module.css";
import { Field } from "../settlement/ExpenseForm";
import type { SaveResult } from "./BillsApp";

/** Add (no `initial`) or edit a bill. The split works like an expense's, since paying it logs one. */
export default function BillForm({
  board,
  actingId,
  today,
  initial,
  onSubmit,
  onCancel,
}: {
  board: BillBoard;
  actingId: string;
  today: string;
  initial?: Bill;
  onSubmit: (draft: BillDraft) => Promise<SaveResult>;
  onCancel: () => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [amount, setAmount] = useState(initial ? (initial.amountCents / 100).toFixed(2) : "");
  const [category, setCategory] = useState<Category>(initial?.category ?? "utilities");
  const [repeatMonths, setRepeatMonths] = useState<RepeatMonths | null>(initial ? initial.repeatMonths : 1);
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? today);
  const [ownerId, setOwnerId] = useState(initial?.ownerId ?? actingId);
  const [custom, setCustom] = useState(!!initial?.splitAmong);
  const [picked, setPicked] = useState<string[]>(initial?.splitAmong ?? board.members.map((m) => m.id));
  const [remindDays, setRemindDays] = useState<number[]>(initial?.remindDays ?? [7, 1]);
  const [errors, setErrors] = useState<DraftErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone who left";
  const exemptNames = board.exemptions.filter((x) => x.category === category).map((x) => name(x.memberId));
  const preview = sharesFor(
    { householdName: board.householdName, members: board.members, exemptions: board.exemptions, expenses: [] },
    { category, amountCents: parseDollarsToCents(amount) ?? 0, splitAmong: custom ? picked : undefined },
  );

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    const r = await onSubmit({ title, amount, category, repeatMonths, dueDate, ownerId, splitAmong: custom ? picked : undefined, remindDays });
    // On success the parent closes (unmounts) this form, so only failures need handling here.
    if (!r.ok) {
      setSaving(false);
      setErrors("fieldErrors" in r ? r.fieldErrors : {});
      setFormError(r.error);
    }
  }

  return (
    <form className={`${base.card} ${base.form}`} onSubmit={submit} noValidate aria-label={initial ? "Edit bill" : "Add bill"}>
      <h2 className={base.h2}>{initial ? "Edit Bill" : "Add a Bill"}</h2>

      <Field label="Bill" error={errors.title}>
        {(f) => <input {...f} value={title} maxLength={TITLE_MAX + 20} onChange={(e) => setTitle(e.target.value)} placeholder="Internet" />}
      </Field>

      <div className={base.fieldRow}>
        <Field label="Usual amount ($)" error={errors.amount}>
          {(f) => <input {...f} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" placeholder="64.00" />}
        </Field>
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
      </div>

      <div className={base.fieldRow}>
        <Field label="Repeats">
          {(f) => (
            <select
              {...f}
              value={repeatMonths ?? "once"}
              onChange={(e) => setRepeatMonths(e.target.value === "once" ? null : (Number(e.target.value) as RepeatMonths))}
            >
              {REPEATS.map((r) => (
                <option key={r.months} value={r.months}>
                  {r.label}
                </option>
              ))}
              <option value="once">One-time</option>
            </select>
          )}
        </Field>
        <Field label={repeatMonths === null ? "Due" : "Next due"} error={errors.dueDate}>
          {(f) => <input {...f} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />}
        </Field>
      </div>

      <Field label="Who pays it" error={errors.ownerId}>
        {(f) => (
          <select {...f} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
            {board.members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        )}
      </Field>

      <fieldset className={base.fieldset}>
        <legend>Split</legend>
        <label className={base.check}>
          <input type="checkbox" checked={custom} onChange={(e) => setCustom(e.target.checked)} />
          Choose who splits this
        </label>
        {custom ? (
          <div className={base.checks}>
            {board.members.map((m) => (
              <label key={m.id} className={base.check}>
                <input
                  type="checkbox"
                  checked={picked.includes(m.id)}
                  onChange={(e) => setPicked((p) => (e.target.checked ? [...p, m.id] : p.filter((id) => id !== m.id)))}
                />
                {m.name}
              </label>
            ))}
          </div>
        ) : (
          <p className={base.note}>
            Split equally among everyone
            {exemptNames.length > 0 ? ` except ${exemptNames.join(", ")} (exempt from ${category})` : ""}.
          </p>
        )}
        {errors.splitAmong && (
          <span className={base.fieldError} role="alert">
            {errors.splitAmong}
          </span>
        )}
        {preview.length > 0 && (
          <p className={base.preview} data-testid="share-preview">
            {preview.map((s) => `${name(s.memberId)} ${formatUSD(s.cents)}`).join(" · ")}
          </p>
        )}
      </fieldset>

      <fieldset className={base.fieldset}>
        <legend>Remind whoever pays it</legend>
        <div className={base.checks}>
          {REMINDERS.map((r) => (
            <label key={r.days} className={base.check}>
              <input
                type="checkbox"
                checked={remindDays.includes(r.days)}
                onChange={(e) => setRemindDays((d) => (e.target.checked ? [...d, r.days] : d.filter((x) => x !== r.days)))}
              />
              {r.label}
            </label>
          ))}
        </div>
        <p className={base.note}>
          {remindDays.length === 0
            ? "No reminders. It still shows as overdue here if it isn't paid on time."
            : "Reminders show in Settle (there's no email yet) and stay until it's paid or snoozed."}
        </p>
      </fieldset>

      {formError && (
        <p className={base.fieldError} role="alert">
          {formError}
        </p>
      )}

      <div className={base.footer}>
        <button type="submit" disabled={saving} className={`${base.btn} ${base.btnPrimary}`}>
          {saving ? "Saving…" : initial ? "Save changes" : "Add bill"}
        </button>
        <button type="button" className={base.btn} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
