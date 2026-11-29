"use client";

import { useEffect, useRef, useState } from "react";
import { completeChore, deleteChore, insertChore, loadChoreBoard, markNotificationsRead, skipTurn, updateChore } from "@/lib/chores/remote";
import { advance, applyEdit, assigneeOf, canComplete, canSkip, localToday, skip, validateDraft, type ChoreDraft, type DraftErrors } from "@/lib/chores/rotation";
import type { Chore, ChoreBoard } from "@/lib/chores/types";
import { createClient } from "@/lib/supabase/client";
import base from "../settlement/settlement.module.css";
import ChoreForm from "./ChoreForm";
import FixedDuties from "./FixedDuties";
import History from "./History";
import Notifications from "./Notifications";
import RotationCard from "./RotationCard";
import styles from "./responsibilities.module.css";

export type Result = { ok: true } | { ok: false; error: string };
export type SaveResult = Result | { ok: false; error: string; fieldErrors: DraftErrors };

/** Where changes go: Supabase, or (for dev fixtures) this tab's memory. Each returns once the screen is up to date. */
type Store = {
  complete: (c: Chore, actingId: string, today: string, note: string) => Promise<Result>;
  skip: (c: Chore, actingId: string, today: string) => Promise<Result>;
  save: (draft: ChoreDraft, actingId: string, editing?: Chore) => Promise<Result>;
  remove: (c: Chore) => Promise<Result>;
  markRead: (ids: string[]) => Promise<Result>;
};

type Notice = { label: string; text: string; dataState: string };

export default function ResponsibilitiesApp({
  source,
  seed,
  serverToday,
}: {
  source: "fixture" | "supabase";
  seed: ChoreBoard;
  serverToday: string;
}) {
  // The server's date renders first (so the HTML matches), then this device's own calendar takes over:
  // due dates and the early-completion block go by the roommate's local day, not the server's.
  const [today, setToday] = useState(serverToday);
  useEffect(() => {
    const sync = () => setToday(localToday());
    sync();
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  return source === "supabase" ? <RemoteApp seed={seed} today={today} /> : <LocalApp seed={seed} today={today} />;
}

/** Dev fixtures: changes live in this tab only and reset on reload. */
function LocalApp({ seed, today }: { seed: ChoreBoard; today: string }) {
  const [board, setBoard] = useState(seed);
  const name = (id: string) => board.members.find((m) => m.id === id)?.name ?? "Someone";
  const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;

  const store: Store = {
    async complete(c, actingId, today, note) {
      const next = advance(c, today);
      setBoard((b) => ({
        ...b,
        chores: b.chores.map((x) => (x.id === c.id ? next : x)),
        completions: [{ id: id("c"), choreId: c.id, memberId: actingId, completedOn: today, ...(note ? { note } : {}) }, ...b.completions],
        notifications:
          c.kind === "rotating"
            ? [
                {
                  id: id("n"),
                  kind: "chore_done",
                  choreId: c.id,
                  body: `${name(actingId)} finished ${c.title}; ${name(assigneeOf(next))} is up next.`,
                  read: false,
                  createdAt: new Date().toISOString(),
                },
                ...b.notifications,
              ]
            : b.notifications,
      }));
      return { ok: true };
    },
    async skip(c, actingId, today) {
      const next = skip(c, today);
      const skipped = assigneeOf(c);
      setBoard((b) => ({
        ...b,
        chores: b.chores.map((x) => (x.id === c.id ? next : x)),
        completions: [
          { id: id("c"), choreId: c.id, memberId: skipped, completedOn: today, kind: "skipped", dueOn: c.dueDate, recordedBy: actingId },
          ...b.completions,
        ],
        notifications:
          skipped === actingId
            ? b.notifications
            : [
                {
                  id: id("n"),
                  kind: "turn_skipped",
                  choreId: c.id,
                  body: `${name(actingId)} skipped ${name(skipped)}'s turn on ${c.title}; ${name(assigneeOf(next))} is up now.`,
                  read: false,
                  createdAt: new Date().toISOString(),
                },
                ...b.notifications,
              ],
      }));
      return { ok: true };
    },
    async save(draft, actingId, editing) {
      const chore: Chore = editing
        ? applyEdit(editing, draft)
        : { id: id("chore"), ...draft, title: draft.title.trim(), currentIndex: 0, createdBy: actingId };
      setBoard((b) => ({ ...b, chores: editing ? b.chores.map((x) => (x.id === chore.id ? chore : x)) : [...b.chores, chore] }));
      return { ok: true };
    },
    async remove(c) {
      setBoard((b) => ({ ...b, chores: b.chores.filter((x) => x.id !== c.id), completions: b.completions.filter((x) => x.choreId !== c.id) }));
      return { ok: true };
    },
    async markRead(ids) {
      setBoard((b) => ({ ...b, notifications: b.notifications.map((n) => (ids.includes(n.id) ? { ...n, read: true } : n)) }));
      return { ok: true };
    },
  };

  return (
    <Board
      board={board}
      today={today}
      store={store}
      notice={null}
      note="Sample data for testing; pick any member above. Changes stay in this tab and reset when you reload."
    />
  );
}

/** Real data: each change is written to Supabase, then the board is reloaded so the server's rotation is what shows. */
function RemoteApp({ seed, today }: { seed: ChoreBoard; today: string }) {
  const [board, setBoard] = useState(seed);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const householdId = seed.householdId!;
  // Bumped on every local write, so a refresh that started before it can't overwrite it with older data.
  const writes = useRef(0);

  const reload = async (): Promise<Result> => {
    const startedAt = writes.current;
    const r = await loadChoreBoard(createClient);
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

  // Other members' changes (and new notifications) show up when this tab regains focus.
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
    complete: (c, _actingId, today, note) => thenReload(completeChore(c.id, today, note)),
    skip: (c, _actingId, today) => thenReload(skipTurn(c.id, today)),
    save: (draft, actingId, editing) =>
      thenReload(editing ? updateChore(applyEdit(editing, draft)) : insertChore(householdId, actingId, draft)),
    remove: (c) => thenReload(deleteChore(c.id)),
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
  board: ChoreBoard;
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

  const rotating = board.chores.filter((c) => c.kind === "rotating");
  const fixed = board.chores.filter((c) => c.kind === "fixed");
  const editing = form?.kind === "edit" ? board.chores.find((c) => c.id === form.id) : undefined;

  /** The pure check runs first (same rules as the database), so most mistakes never reach the server. */
  const complete = async (c: Chore, noteText: string): Promise<Result> => {
    const check = canComplete(board, c, actingId, today);
    if (!check.ok) return check;
    const r = await store.complete(c, actingId, today, noteText.trim());
    if (r.ok) setActionError(null);
    return r;
  };

  /** Creator or Admin moves a stalled turn on. Errors show in the banner above the chores. */
  const skipTurnOf = async (c: Chore) => {
    const check = canSkip(board, c, actingId);
    const r = check.ok ? await store.skip(c, actingId, today) : check;
    setActionError(r.ok ? null : r.error);
  };

  const save = async (draft: ChoreDraft): Promise<SaveResult> => {
    const v = validateDraft(board, draft);
    if (!v.ok) return { ok: false, error: "Fix the highlighted fields.", fieldErrors: v.errors };
    const r = await store.save(draft, actingId, editing);
    if (r.ok) {
      setForm(null);
      setActionError(null);
    }
    return r;
  };

  const remove = async (c: Chore) => {
    const r = await store.remove(c);
    setActionError(r.ok ? null : r.error);
  };

  const cardProps = {
    board,
    actingId,
    today,
    onComplete: complete,
    onEdit: (id: string) => setForm({ kind: "edit", id }),
    onDelete: remove,
    onSkip: skipTurnOf,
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

      <Notifications notifications={board.notifications} onMarkRead={store.markRead} />

      <div className={base.sectionHead}>
        <h2 className={base.h2}>Rotating chores</h2>
        {form === null && (
          <button type="button" className={`${base.btn} ${base.btnPrimary}`} onClick={() => setForm({ kind: "create" })}>
            Add a chore
          </button>
        )}
      </div>

      {actionError && (
        <div className={`${base.state} ${base.error}`} role="alert" data-state="action-error">
          {actionError}
        </div>
      )}

      {form?.kind === "create" && <ChoreForm board={board} actingId={actingId} today={today} onSubmit={save} onCancel={() => setForm(null)} />}
      {form?.kind === "edit" && editing && (
        <ChoreForm key={editing.id} board={board} actingId={actingId} today={today} initial={editing} onSubmit={save} onCancel={() => setForm(null)} />
      )}

      {board.chores.length === 0 ? (
        <div className={base.state} role="status" data-state="no-chores">
          <span className={base.stateLabel}>No responsibilities set up yet</span>
          Add a chore to start a rotation, or a fixed duty for something that always lands on the
          same person. Everyone in the household will see whose turn it is.
        </div>
      ) : (
        <>
          {rotating.length === 0 ? (
            <p className={base.note}>No rotating chores yet. Add one to share a chore in turns.</p>
          ) : (
            <div className={styles.cards}>
              {rotating.map((c) => (
                <RotationCard key={c.id} chore={c} {...cardProps} />
              ))}
            </div>
          )}

          <h2 className={`${base.h2} ${styles.sectionGap}`}>Fixed duties</h2>
          <FixedDuties chores={fixed} {...cardProps} />

          <h2 className={`${base.h2} ${styles.sectionGap}`}>Completion history</h2>
          <History board={board} />
        </>
      )}
    </>
  );
}
