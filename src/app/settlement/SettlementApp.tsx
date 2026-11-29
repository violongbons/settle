"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { calculateSettlement } from "@/lib/settlement/calculate";
import {
  createExpense,
  deleteExpense,
  updateExpense,
  type ExpenseDraft,
  type OpResult,
} from "@/lib/settlement/expenses";
import { deleteExpenseRow, insertExpense, insertPayment, loadLedger, updateExpenseRow } from "@/lib/settlement/remote";
import { createClient } from "@/lib/supabase/client";
import { recordForgiveness, recordSettlement } from "@/lib/settlement/payments";
import type { Expense, Ledger, Payment, Transfer } from "@/lib/settlement/types";
import { useLocalLedger } from "@/lib/settlement/useLocalLedger";
import ExpenseForm from "./ExpenseForm";
import ExpenseList from "./ExpenseList";
import MySummary from "./MySummary";
import ResultState from "./ResultState";
import SettlementView from "./SettlementView";
import styles from "./settlement.module.css";

type FormMode = { kind: "create" } | { kind: "edit"; id: string } | null;

/** What just changed, so a store can persist it. `next` already includes the change. */
type Change =
  | { kind: "create"; next: Ledger }
  | { kind: "update"; next: Ledger; expense: Expense }
  | { kind: "delete"; next: Ledger; id: string }
  | { kind: "settle"; next: Ledger; payment: Payment };

/** A store persists a change made by `actorId` and returns the ledger to show (ids may be assigned by the database). */
type Persist = (change: Change, actorId: string) => Promise<{ ok: true; ledger: Ledger } | { ok: false; error: string }>;

/** A banner above the tabs: a problem that doesn't block using what's already on screen. */
type Notice = { label: string; text: string; dataState: string };

export default function SettlementApp({
  source,
  fixtureKey,
  seed,
}: {
  source: "fixture" | "supabase";
  fixtureKey: string;
  seed: Ledger;
}) {
  return source === "supabase" ? <RemoteApp seed={seed} /> : <LocalApp fixtureKey={fixtureKey} seed={seed} />;
}

/** Dev fixtures: pure in-browser data, kept in localStorage. */
function LocalApp({ fixtureKey, seed }: { fixtureKey: string; seed: Ledger }) {
  const { ledger, storageError, save, resetSample } = useLocalLedger(fixtureKey, seed);
  const persist: Persist = async (c) => {
    save(c.next);
    return { ok: true, ledger: c.next };
  };
  return (
    <Settlement
      ledger={ledger}
      persist={persist}
      notice={storageError ? { label: "Storage problem", text: storageError, dataState: "storage-error" } : null}
      note="Sample data for testing; pick any member above. Expenses are stored on this device only."
      onReset={resetSample}
    />
  );
}

/** Real data: every change is written to Supabase before the screen updates. */
function RemoteApp({ seed }: { seed: Ledger }) {
  const [ledger, setLedger] = useState(seed);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const householdId = seed.householdId!;
  // Bumped on every local write, so a refresh that started before it can't overwrite it with older data.
  const writes = useRef(0);

  // Other members' changes show up when this tab regains focus, no reload needed.
  useEffect(() => {
    let busy = false;
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      const startedAt = writes.current;
      const r = await loadLedger(createClient);
      busy = false;
      if (r.status === "ok") {
        if (writes.current === startedAt) setLedger(r.ledger);
        setRefreshError(null);
      } else {
        setRefreshError(
          r.status === "error"
            ? r.message
            : r.status === "signed-out"
              ? "You've been signed out. Reload to sign in again; changes won't save until you do."
              : "You're no longer a member of this household.",
        );
      }
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const persist: Persist = async (c, actorId) => {
    let next = c.next;
    if (c.kind === "create") {
      const draft = c.next.expenses[c.next.expenses.length - 1];
      // The draft's temporary id is dropped: the database assigns the real one.
      const r = await insertExpense(householdId, draft);
      if (!r.ok) return r;
      next = { ...c.next, expenses: [...c.next.expenses.slice(0, -1), r.value] };
    } else if (c.kind === "update") {
      const r = await updateExpenseRow(householdId, c.expense, actorId);
      if (!r.ok) return r;
    } else if (c.kind === "settle") {
      // Same as create: the database assigns the real id.
      const r = await insertPayment(householdId, c.payment);
      if (!r.ok) return r;
      next = { ...c.next, payments: [...(c.next.payments ?? []).slice(0, -1), r.value] };
    } else {
      const r = await deleteExpenseRow(c.id, actorId);
      if (!r.ok) return r;
    }
    writes.current += 1;
    setLedger(next);
    return { ok: true, ledger: next };
  };

  return (
    <Settlement
      ledger={ledger}
      persist={persist}
      notice={
        refreshError
          ? {
              label: "Couldn't refresh",
              text: `${refreshError} Showing what was loaded earlier; other people's changes may be missing.`,
              dataState: "refresh-error",
            }
          : null
      }
      note="Changes are saved to the shared database; other people's changes appear when you return to this tab."
    />
  );
}

function Settlement({
  ledger,
  persist,
  notice,
  note,
  onReset,
}: {
  ledger: Ledger;
  persist: Persist;
  notice: Notice | null;
  note: string;
  onReset?: () => void;
}) {
  // Signed in: you are your own member. Fixtures have no account, so they keep a demo-user picker.
  const [pickedId, setPickedId] = useState(ledger.members[0]?.id ?? "");
  const actingId = ledger.viewerId ?? pickedId;
  const viewerName = ledger.members.find((m) => m.id === ledger.viewerId)?.name;
  const [tab, setTab] = useState<"household" | "mine">("household");
  const [form, setForm] = useState<FormMode>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const result = useMemo(() => calculateSettlement(ledger), [ledger]);

  /** Validate + check ownership (pure), then persist. Failures leave the screen unchanged. */
  const apply = async (r: OpResult, toChange: (next: Ledger) => Change): Promise<OpResult> => {
    if (!r.ok) return r;
    const saved = await persist(toChange(r.ledger), actingId);
    if (!saved.ok) return { ok: false, error: saved.error };
    setActionError(null);
    return { ok: true, ledger: saved.ledger };
  };

  /**
   * The payee confirms they were paid, or forgives a small balance. Either is saved as a settlements
   * row, so the balance clears for everyone and stays cleared after a reload.
   */
  const clear =
    (op: typeof recordSettlement) =>
    async (t: Transfer): Promise<{ ok: true } | { ok: false; error: string }> => {
      const r = await apply(op(ledger, actingId, t), (next) => ({
        kind: "settle",
        next,
        payment: next.payments![next.payments!.length - 1],
      }));
      return r.ok ? { ok: true } : { ok: false, error: r.error };
    };
  const settle = clear(recordSettlement);
  const forgive = clear(recordForgiveness);

  const editing = form?.kind === "edit" ? ledger.expenses.find((e) => e.id === form.id) : undefined;

  return (
    <>
      <p className={styles.sub}>{ledger.householdName}</p>

      <div className={styles.picker}>
        {ledger.viewerId ? (
          <span>
            Signed in as <strong>{viewerName ?? "a former member"}</strong>.
          </span>
        ) : (
          <label>
            Demo user{" "}
            <select
              value={actingId}
              onChange={(e) => {
                setPickedId(e.target.value);
                setForm(null);
                setActionError(null);
              }}
            >
              {ledger.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className={styles.note}>{note}</span>
      </div>

      {notice && (
        <div className={`${styles.state} ${styles.warn}`} role="alert" data-state={notice.dataState}>
          <span className={styles.stateLabel}>{notice.label}</span>
          {notice.text}
        </div>
      )}

      <div role="tablist" className={styles.tabs}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "household"}
          className={styles.tab}
          onClick={() => setTab("household")}
        >
          Household summary
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "mine"}
          className={styles.tab}
          onClick={() => setTab("mine")}
        >
          My summary
        </button>
      </div>

      {tab === "household" ? (
        result.status === "ok" ? (
          <SettlementView
            key={JSON.stringify(result.transfers)}
            actingId={actingId}
            members={ledger.members}
            totals={result.totals}
            transfers={result.transfers}
            monthsCovered={result.monthsCovered}
            onSettle={settle}
            onForgive={forgive}
          />
        ) : (
          <ResultState result={result} householdName={ledger.householdName} />
        )
      ) : (
        <MySummary ledger={ledger} actingId={actingId} onSettle={settle} />
      )}

      <div className={styles.sectionHead}>
        <h2 className={styles.h2}>Expenses</h2>
        {form === null && (
          <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => setForm({ kind: "create" })}>
            Add expense
          </button>
        )}
      </div>

      {actionError && (
        <div className={`${styles.state} ${styles.error}`} role="alert" data-state="action-error">
          {actionError}
        </div>
      )}

      {form?.kind === "create" && (
        <ExpenseForm
          ledger={ledger}
          actingId={actingId}
          onCancel={() => setForm(null)}
          onSubmit={async (draft: ExpenseDraft) => {
            const r = await apply(createExpense(ledger, actingId, draft), (next) => ({ kind: "create", next }));
            if (r.ok) setForm(null);
            return r;
          }}
        />
      )}
      {form?.kind === "edit" && editing && (
        <ExpenseForm
          key={editing.id}
          ledger={ledger}
          actingId={actingId}
          initial={editing}
          onCancel={() => setForm(null)}
          onSubmit={async (draft: ExpenseDraft) => {
            const r = await apply(updateExpense(ledger, actingId, editing.id, draft), (next) => ({
              kind: "update",
              next,
              expense: next.expenses.find((e) => e.id === editing.id)!,
            }));
            if (r.ok) setForm(null);
            return r;
          }}
        />
      )}

      <ExpenseList
        ledger={ledger}
        actingId={actingId}
        onEdit={(id) => setForm({ kind: "edit", id })}
        onDelete={async (id) => {
          const r = await apply(deleteExpense(ledger, actingId, id), (next) => ({ kind: "delete", next, id }));
          if (!r.ok) setActionError(r.error);
        }}
      />

      {onReset && (
        <div className={styles.footer}>
          <button type="button" className={styles.btn} onClick={onReset}>
            Reset sample data
          </button>
          <span className={styles.note}>Discards changes made on this device.</span>
        </div>
      )}
    </>
  );
}
