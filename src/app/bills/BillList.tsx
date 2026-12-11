"use client";

import { useId, useState } from "react";
import { billStatus, canEdit, canPay, checkBill, repeatLabel, statusText, type BillStatus } from "@/lib/bills/schedule";
import type { Bill, BillBoard } from "@/lib/bills/types";
import { participantsFor } from "@/lib/settlement/calculate";
import { parseDollarsToCents } from "@/lib/settlement/expenses";
import { formatDate, formatUSD } from "@/lib/settlement/format";
import base from "../settlement/settlement.module.css";
import type { Result } from "./BillsApp";
import styles from "./bills.module.css";

type ListProps = {
  board: BillBoard;
  actingId: string;
  today: string;
  onPay: (b: Bill, amountCents: number) => Promise<Result>;
  onEdit: (id: string) => void;
  onDelete: (b: Bill) => void;
};

const STATUS_CLASS: Record<BillStatus, string> = {
  paid: base.badgeOk,
  upcoming: styles.neutral,
  soon: styles.soon,
  due: styles.soon,
  overdue: styles.overdue,
};

/** Bills by due date, with who pays, how it splits, and when it was last paid (AC1, AC6). */
export default function BillList({ bills, label, ...props }: { bills: Bill[]; label: string } & ListProps) {
  const { board, actingId, today } = props;
  const name = (id: string) => (id === actingId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Unknown");

  const splitText = (b: Bill) => {
    const people = participantsFor(b, board.members, board.exemptions);
    if (!b.splitAmong && people.length === board.members.length) return "split evenly";
    return `split ${people.length} way${people.length === 1 ? "" : "s"} (${people.map((m) => name(m.id)).join(", ")})`;
  };

  return (
    <ul className={`${base.card} ${base.list}`} aria-label={label}>
      {bills.map((b) => {
        const check = checkBill(board, b);
        if (!check.ok) {
          return (
            <li key={b.id} className={base.row} role="alert" data-state="bill-error">
              <span className={base.neg}>{check.error}</span>
              <BillActions bill={b} {...props} />
            </li>
          );
        }
        const status = billStatus(b, today);
        const last = board.payments.find((p) => p.billId === b.id);
        return (
          <li
            key={b.id}
            className={`${styles.bill} ${status === "soon" || status === "due" ? styles.highlight : ""}`}
            data-testid="bill"
            data-bill-id={b.id}
            data-status={status}
          >
            <div className={base.expenseMain}>
              <div className={styles.billHead}>
                <span className={base.expenseTitle}>{b.title}</span>
                <span className={`${base.badge} ${STATUS_CLASS[status]}`}>{statusText(b, today)}</span>
              </div>
              <div className={base.meta}>
                {repeatLabel(b)} · {b.ownerId === actingId ? "you pay" : `${name(b.ownerId)} pays`} · {splitText(b)}
                {b.repeatMonths !== null && last ? `. Last paid ${formatDate(last.paidOn)} by ${name(last.paidBy)} (${formatUSD(last.amountCents)})` : ""}.
              </div>
            </div>
            <div className={styles.side}>
              <span className={base.amount}>{formatUSD(b.amountCents)}</span>
              <PayControl bill={b} {...props} />
              <BillActions bill={b} {...props} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * "Mark paid" for whoever pays the bill. Opens with the usual amount filled in (utilities vary), and
 * says up front that it adds an expense.
 */
function PayControl({ bill, board, actingId, onPay }: { bill: Bill } & ListProps) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState((bill.amountCents / 100).toFixed(2));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const amountId = useId();

  const allowed = canPay(board, bill, actingId);
  if (!allowed.ok) {
    // Someone else pays it: say who, so nobody wonders where the button went. Nothing to say once it's paid.
    if (bill.paidOn) return null;
    return (
      <p className={base.note} data-state="pay-not-allowed">
        {allowed.error}
      </p>
    );
  }

  if (!open) {
    return (
      <button type="button" className={`${base.btn} ${base.btnPrimary}`} onClick={() => setOpen(true)}>
        Mark paid
      </button>
    );
  }

  const cents = parseDollarsToCents(amount);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    if (cents === null) {
      setError("Enter an amount above $0 with at most 2 decimals, like 64.50.");
      return;
    }
    setSaving(true);
    const r = await onPay(bill, cents);
    setSaving(false);
    if (r.ok) {
      setOpen(false);
      setError(null);
    } else {
      setError(r.error);
    }
  }

  return (
    <form className={`${base.form} ${styles.payForm}`} onSubmit={submit} noValidate aria-label={`Mark ${bill.title} paid`}>
      <div className={base.field}>
        <label htmlFor={amountId}>Amount paid ($)</label>
        <input id={amountId} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" aria-invalid={!!error} />
      </div>
      <p className={base.note}>
        Adds a {cents ? formatUSD(cents) : ""} expense paid by you, dated today, split like the bill.
        {bill.repeatMonths !== null ? " The bill then moves to its next due date." : ""}
      </p>
      {error && (
        <p className={base.fieldError} role="alert" data-state="pay-error">
          {error}
        </p>
      )}
      <div className={base.footer}>
        <button type="submit" disabled={saving} className={`${base.btn} ${base.btnPrimary}`}>
          {saving ? "Saving…" : "Mark paid"}
        </button>
        <button type="button" className={base.btn} onClick={() => setOpen(false)}>
          Cancel
        </button>
      </div>
    </form>
  );
}

/** Edit / delete, for whoever added the bill or an Admin. A paid one-time bill can only be deleted. */
function BillActions({ bill, board, actingId, onEdit, onDelete }: { bill: Bill } & ListProps) {
  const [confirming, setConfirming] = useState(false);
  if (!canEdit(board, bill, actingId)) return null;

  if (confirming) {
    return (
      <span className={base.actions}>
        <button
          type="button"
          className={`${base.btn} ${base.btnDanger}`}
          onClick={() => {
            setConfirming(false);
            onDelete(bill);
          }}
        >
          Delete bill
        </button>
        <button type="button" className={base.btn} onClick={() => setConfirming(false)}>
          Keep
        </button>
      </span>
    );
  }
  return (
    <span className={base.actions}>
      {!bill.paidOn && (
        <button type="button" className={base.btn} onClick={() => onEdit(bill.id)}>
          Edit
        </button>
      )}
      <button type="button" className={base.btn} onClick={() => setConfirming(true)} title="Expenses it already added stay in the ledger">
        Delete
      </button>
    </span>
  );
}

/** Recent payments, newest first. Each one is also an expense in the ledger. */
export function PaymentHistory({ board, actingId }: { board: BillBoard; actingId: string }) {
  const name = (id: string) => (id === actingId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Someone who left");
  if (board.payments.length === 0) {
    return <p className={base.note}>No payments yet. When someone marks a bill paid it shows here and in expenses.</p>;
  }
  return (
    <ul className={`${base.card} ${base.list}`} aria-label="Payment history">
      {board.payments.slice(0, 10).map((p) => (
        <li key={p.id} className={base.row}>
          <span>
            {name(p.paidBy)} paid <strong>{p.title}</strong> on {formatDate(p.paidOn)}
            {p.paidOn > p.dueOn ? <span className={base.neg}> ({formatDate(p.dueOn)} due date)</span> : null}
          </span>
          <span className={base.amount}>{formatUSD(p.amountCents)}</span>
        </li>
      ))}
    </ul>
  );
}
