"use client";

import { useEffect, useRef, useState } from "react";
import { deleteBill, insertBill, loadBillBoard, payBill, snoozeBill, updateBill } from "@/lib/bills/remote";
import { afterPayment, canEdit, canPay, validateDraft, type BillDraft, type BillFields, type DraftErrors } from "@/lib/bills/schedule";
import type { Bill, BillBoard } from "@/lib/bills/types";
import { localToday } from "@/lib/chores/rotation";
import { markNotificationsRead } from "@/lib/chores/remote";
import { formatUSD } from "@/lib/settlement/format";
import { createClient } from "@/lib/supabase/client";
import Notifications from "../responsibilities/Notifications";
import base from "../settlement/settlement.module.css";
import BillForm from "./BillForm";
import BillList, { PaymentHistory } from "./BillList";
import Reminders from "./Reminders";

export type Result = { ok: true } | { ok: false; error: string };
export type SaveResult = Result | { ok: false; error: string; fieldErrors: DraftErrors };

/** Where changes go: Supabase, or (for dev fixtures) this tab's memory. Each returns once the screen is up to date. */
type Store = {
  pay: (b: Bill, actingId: string, today: string, amountCents: number) => Promise<Result>;
  snooze: (b: Bill, until: string) => Promise<Result>;
  save: (fields: BillFields, actingId: string, editing?: Bill) => Promise<Result>;
  remove: (b: Bill) => Promise<Result>;
  markRead: (ids: string[]) => Promise<Result>;
};

type Notice = { label: string; text: string; dataState: string };

export default function BillsApp({
  source,
  seed,
  serverToday,
}: {
  source: "fixture" | "supabase";
  seed: BillBoard;
  serverToday: string;
}) {
  // The server's date renders first (so the HTML matches), then this device's own calendar takes over.
  const [today, setToday] = useState(serverToday);
  useEffect(() => {
    const sync = () => setToday(localToday());
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  return source === "supabase" ? <RemoteApp seed={seed} today={today} /> : <LocalApp seed={seed} today={today} />;
}

/** Dev fixtures: changes live in this tab only and reset on reload. Paying doesn't reach the sample ledger. */
function LocalApp({ seed, today }: { seed: BillBoard; today: string }) {
  const [board, setBoard] = useState(seed);
  const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone";
  const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

  const store: Store = {
    async pay(b, actingId, today, amountCents) {
      setBoard((x) => ({
        ...x,
        bills: x.bills.map((y) => (y.id === b.id ? afterPayment(b, today) : y)),
        payments: [{ id: id("p"), billId: b.id, title: b.title, paidBy: actingId, amountCents, dueOn: b.dueDate, paidOn: today }, ...x.payments],
        notifications: [
          {
            id: id("n"),
            kind: "bill_paid",
            billId: b.id,
            body: `${name(actingId)} paid ${b.title} (${formatUSD(amountCents)}); it's in expenses now.`,
            read: false,
            createdAt: new Date().toISOString(),
          },
          ...x.notifications,
        ],
      }));
      return { ok: true };
    },
    async snooze(b, until) {
      setBoard((x) => ({ ...x, bills: x.bills.map((y) => (y.id === b.id ? { ...y, snoozedUntil: until } : y)) }));
      return { ok: true };
    },
    async save(fields, actingId, editing) {
      const bill: Bill = editing ? { ...editing, ...fields } : { id: id("bill"), ...fields, createdBy: actingId };
      setBoard((x) => ({ ...x, bills: editing ? x.bills.map((y) => (y.id === bill.id ? bill : y)) : [...x.bills, bill] }));
      return { ok: true };
    },
    async remove(b) {
      setBoard((x) => ({ ...x, bills: x.bills.filter((y) => y.id !== b.id) }));
      return { ok: true };
    },
    async markRead(ids) {
      setBoard((x) => ({ ...x, notifications: x.notifications.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)) }));
      return { ok: true };
    },
  };

  return (
    <Board
      board={board}
      today={today}
      store={store}
      notice={null}
      note="Sample data for testing; pick any member above. Changes stay in this tab and reset when you reload, and paying doesn't add to the sample expenses."
    />
  );
}

/** Real data: each change is written to Supabase, then the board is reloaded so the server's version is what shows. */
function RemoteApp({ seed, today }: { seed: BillBoard; today: string }) {
  const [board, setBoard] = useState(seed);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const householdId = seed.householdId!;
  // Bumped on every local write, so a refresh that started before it can't overwrite it with older data.
  const writes = useRef(0);

  const reload = async (): Promise<Result> => {
    const startedAt = writes.current;
    const r = await loadBillBoard(createClient);
    if (r.status === "ok") {
      if (writes.current === startedAt) setBoard(r.board);
      setRefreshError(null);
      return { ok: true };
    }
    const message =
      r.status === "error"
        ? r.message
        : r.status === "signed-out"
          ? "You've been signed out. Reload to sign in again; changes won't save until you do."
          : "You're no longer a member of this household.";
    setRefreshError(message);
    return { ok: false, error: message };
  };

  // Other members' changes show up when this tab regains focus.
  useEffect(() => {
    let busy = false;
    const refresh = async () => {
      if (busy || document.visibilityState !== "visible") return;
      busy = true;
      await reload();
      busy = false;
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  /** Write, then show the server's version. A failed reload after a good write still counts as saved. */
  const thenReload = async (write: Promise<Result>): Promise<Result> => {
    const r = await write;
    if (!r.ok) return r;
    writes.current += 1;
    await reload();
    return { ok: true };
  };

  const store: Store = {
    pay: (b, _actingId, today, amountCents) => thenReload(payBill(b.id, today, amountCents)),
    snooze: (b, until) => thenReload(snoozeBill(b.id, until)),
    save: (fields, actingId, editing) =>
      thenReload(editing ? updateBill(editing.id, fields) : insertBill(householdId, actingId, fields)),
    remove: (b) => thenReload(deleteBill(b.id)),
    markRead: (ids) => thenReload(markNotificationsRead(ids)),
  };

  return (
    <Board
      board={board}
      today={today}
      store={store}
      notice={
        refreshError
          ? {
              label: "Couldn't refresh",
              text: `${refreshError} Showing what was loaded earlier; other people's changes may be missing.`,
              dataState: "refresh-error",
            }
          : null
      }
      note="Changes are saved for the whole household; other people's changes appear when you return to this tab."
    />
  );
}

type FormMode = { kind: "create" } | { kind: "edit"; id: string } | null;

function Board({
  board,
  today,
  store,
  notice,
  note,
}: {
  board: BillBoard;
  today: string;
  store: Store;
  notice: Notice | null;
  note: string;
}) {
  // Signed in: you are your own member. Fixtures have no account, so they keep a demo-user picker.
  const [pickedId, setPickedId] = useState(board.members[0]?.id ?? "");
  const actingId = board.viewerId ?? pickedId;
  const viewerName = board.members.find((m) => m.id === board.viewerId)?.name;
  const [form, setForm] = useState<FormMode>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const editing = form?.kind === "edit" ? board.bills.find((b) => b.id === form.id) : undefined;
  const open = board.bills.filter((b) => !b.paidOn).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const paid = board.bills.filter((b) => b.paidOn).sort((a, b) => b.paidOn!.localeCompare(a.paidOn!));

  /** The pure check runs first (same rules as the database), so most mistakes never reach the server. */
  const pay = async (b: Bill, amountCents: number): Promise<Result> => {
    const check = canPay(board, b, actingId);
    if (!check.ok) return check;
    const r = await store.pay(b, actingId, today, amountCents);
    if (r.ok) setActionError(null);
    return r;
  };

  const save = async (draft: BillDraft): Promise<SaveResult> => {
    const v = validateDraft(board, draft);
    if (!v.ok) return { ok: false, error: "Fix the highlighted fields.", fieldErrors: v.errors };
    if (editing && !canEdit(board, editing, actingId)) {
      return { ok: false, error: "Only the person who added this bill, or an Admin, can change it." };
    }
    const r = await store.save(v.fields, actingId, editing);
    if (r.ok) {
      setForm(null);
      setActionError(null);
    }
    return r;
  };

  const remove = async (b: Bill) => {
    const r = await store.remove(b);
    setActionError(r.ok ? null : r.error);
  };

  const listProps = {
    board,
    actingId,
    today,
    onPay: pay,
    onEdit: (id: string) => setForm({ kind: "edit", id }),
    onDelete: remove,
  };

  return (
    <>
      <p className={base.sub}>{board.householdName}</p>

      <div className={base.picker}>
        {board.viewerId ? (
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
              {board.members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <span className={base.note}>{note}</span>
      </div>

      {notice && (
        <div className={`${base.state} ${base.warn}`} role="alert" data-state={notice.dataState}>
          <span className={base.stateLabel}>{notice.label}</span>
          {notice.text}
        </div>
      )}

      <Reminders board={board} actingId={actingId} today={today} onSnooze={store.snooze} />
      <Notifications notifications={board.notifications} onMarkRead={store.markRead} urgent={{ kinds: ["bill_assigned"], label: "New for you" }} />

      <div className={base.sectionHead}>
        <h2 className={base.h2}>Coming up</h2>
        {form === null && (
          <button type="button" className={`${base.btn} ${base.btnPrimary}`} onClick={() => setForm({ kind: "create" })}>
            Add a bill
          </button>
        )}
      </div>

      {actionError && (
        <div className={`${base.state} ${base.error}`} role="alert" data-state="action-error">
          {actionError}
        </div>
      )}

      {form?.kind === "create" && <BillForm board={board} actingId={actingId} today={today} onSubmit={save} onCancel={() => setForm(null)} />}
      {form?.kind === "edit" && editing && (
        <BillForm key={editing.id} board={board} actingId={actingId} today={today} initial={editing} onSubmit={save} onCancel={() => setForm(null)} />
      )}

      {board.bills.length === 0 ? (
        <div className={base.state} role="status" data-state="no-bills">
          <span className={base.stateLabel}>No bills added yet</span>
          Add rent, utilities or subscriptions to track due dates and get reminded before they&apos;re
          due. Marking one paid adds it to the shared expenses, split the way the bill says.
        </div>
      ) : (
        <>
          {open.length === 0 ? (
            <p className={base.note}>Nothing coming up. One-time bills that are paid are listed below.</p>
          ) : (
            <BillList bills={open} label="Bills coming up" {...listProps} />
          )}
          {paid.length > 0 && (
            <>
              <h2 className={`${base.h2} ${base.sectionHead}`}>Paid one-time bills</h2>
              <BillList bills={paid} label="Paid one-time bills" {...listProps} />
            </>
          )}
          <h2 className={`${base.h2} ${base.sectionHead}`}>Payment history</h2>
          <PaymentHistory board={board} actingId={actingId} />
        </>
      )}
    </>
  );
}
