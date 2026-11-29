"use client";

import { useEffect, useRef, useState } from "react";
import { deleteDocument, deleteNote, insertNote, loadDocsBoard, updateNote, uploadDocument } from "@/lib/docs/remote";
import { canChange, validateNote, validateUpload, type NoteDraft, type NoteErrors, type UploadErrors } from "@/lib/docs/rules";
import type { Doc, DocsBoard, Note } from "@/lib/docs/types";
import { createClient } from "@/lib/supabase/client";
import base from "../settlement/settlement.module.css";
import DocumentList, { UploadForm } from "./DocumentList";
import NoteList, { NoteForm } from "./NoteList";

export type Result = { ok: true } | { ok: false; error: string };
export type NoteSaveResult = Result | { ok: false; error: string; fieldErrors: NoteErrors };
export type UploadResult = Result | { ok: false; error: string; fieldErrors: UploadErrors };

/** Where changes go: Supabase, or (for dev fixtures) this tab's memory. Each returns once the screen is up to date. */
type Store = {
  saveNote: (n: NoteDraft, actingId: string, editing?: Note) => Promise<Result>;
  removeNote: (n: Note) => Promise<Result>;
  upload: (file: File, title: string, actingId: string) => Promise<Result>;
  removeDoc: (d: Doc) => Promise<Result>;
};

type Notice = { label: string; text: string; dataState: string };

export default function DocumentsApp({ source, seed }: { source: "fixture" | "supabase"; seed: DocsBoard }) {
  return source === "supabase" ? <RemoteApp seed={seed} /> : <LocalApp seed={seed} />;
}

/** Dev fixtures: changes live in this tab only and reset on reload. Uploaded files open from memory. */
function LocalApp({ seed }: { seed: DocsBoard }) {
  const [board, setBoard] = useState(seed);
  const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
  const now = () => new Date().toISOString();

  const store: Store = {
    async saveNote(n, actingId, editing) {
      const note: Note = editing
        ? { ...editing, ...n, updatedAt: now() }
        : { id: id("note"), ...n, createdBy: actingId, createdAt: now(), updatedAt: now() };
      setBoard((b) => ({ ...b, notes: [note, ...b.notes.filter((x) => x.id !== note.id)] }));
      return { ok: true };
    },
    async removeNote(n) {
      setBoard((b) => ({ ...b, notes: b.notes.filter((x) => x.id !== n.id) }));
      return { ok: true };
    },
    async upload(file, title, actingId) {
      const doc: Doc = { id: id("doc"), title, path: `local/${file.name}`, sizeBytes: file.size, uploadedBy: actingId, createdAt: now(), url: URL.createObjectURL(file) };
      setBoard((b) => ({ ...b, documents: [doc, ...b.documents] }));
      return { ok: true };
    },
    async removeDoc(d) {
      if (d.url?.startsWith("blob:")) URL.revokeObjectURL(d.url);
      setBoard((b) => ({ ...b, documents: b.documents.filter((x) => x.id !== d.id) }));
      return { ok: true };
    },
  };

  return (
    <Board
      board={board}
      store={store}
      notice={null}
      note="Sample data for testing; pick any member above. Changes stay in this tab and reset when you reload. The sample PDFs have no file behind them; ones you upload here open."
    />
  );
}

/** Real data: each change is written to Supabase, then the board is reloaded (which also renews the View links). */
function RemoteApp({ seed }: { seed: DocsBoard }) {
  const [board, setBoard] = useState(seed);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const householdId = seed.householdId!;
  // Bumped on every local write, so a refresh that started before it can't overwrite it with older data.
  const writes = useRef(0);

  const reload = async (): Promise<Result> => {
    const startedAt = writes.current;
    const r = await loadDocsBoard(createClient);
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

  // Other members' changes show up, and View links are renewed, when this tab regains focus.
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
    saveNote: (n, actingId, editing) => thenReload(editing ? updateNote(editing.id, n) : insertNote(householdId, actingId, n)),
    removeNote: (n) => thenReload(deleteNote(n.id)),
    upload: (file, title, actingId) => thenReload(uploadDocument(householdId, actingId, file, title)),
    removeDoc: (d) => thenReload(deleteDocument(d)),
  };

  return (
    <Board
      board={board}
      store={store}
      notice={
        refreshError
          ? {
              label: "Couldn't refresh",
              text: `${refreshError} Showing what was loaded earlier; other people's changes may be missing and View links may have expired.`,
              dataState: "refresh-error",
            }
          : null
      }
      note="Everyone in the household can read these. Other people's changes appear when you return to this tab."
    />
  );
}

type Form = { kind: "note" } | { kind: "edit-note"; id: string } | { kind: "upload" } | null;

function Board({ board, store, notice, note }: { board: DocsBoard; store: Store; notice: Notice | null; note: string }) {
  // Signed in: you are your own member. Fixtures have no account, so they keep a demo-user picker.
  const [pickedId, setPickedId] = useState(board.members[0]?.id ?? "");
  const actingId = board.viewerId ?? pickedId;
  const viewerName = board.members.find((m) => m.id === board.viewerId)?.name;
  const [form, setForm] = useState<Form>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const editing = form?.kind === "edit-note" ? board.notes.find((n) => n.id === form.id) : undefined;

  const saveNote = async (draft: NoteDraft): Promise<NoteSaveResult> => {
    const v = validateNote(draft);
    if (!v.ok) return { ok: false, error: "Fix the highlighted fields.", fieldErrors: v.errors };
    if (editing && !canChange(board, editing.createdBy, actingId)) {
      return { ok: false, error: "Only the person who wrote this note, or an Admin, can change it." };
    }
    const r = await store.saveNote(v.note, actingId, editing);
    if (r.ok) {
      setForm(null);
      setActionError(null);
    }
    return r;
  };

  const upload = async (file: File | null, title: string): Promise<UploadResult> => {
    const v = validateUpload(file, title);
    if (!v.ok) return { ok: false, error: "Fix the highlighted fields.", fieldErrors: v.errors };
    const r = await store.upload(file!, v.title, actingId);
    if (r.ok) {
      setForm(null);
      setActionError(null);
    }
    return r;
  };

  const run = async (write: Promise<Result>) => {
    const r = await write;
    setActionError(r.ok ? null : r.error);
  };

  const empty = board.notes.length === 0 && board.documents.length === 0;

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

      {actionError && (
        <div className={`${base.state} ${base.error}`} role="alert" data-state="action-error">
          {actionError}
        </div>
      )}

      {empty && form === null && (
        <div className={base.state} role="status" data-state="nothing-yet">
          <span className={base.stateLabel}>Nothing here yet</span>
          Write down what everyone keeps asking about (lease dates, the landlord&apos;s number, how
          the heating works) and upload the PDFs worth keeping, like the lease or an insurance policy.
          Don&apos;t store passwords here.
        </div>
      )}

      <div className={base.sectionHead}>
        <h2 className={base.h2}>Notes</h2>
        {form === null && (
          <button type="button" className={`${base.btn} ${base.btnPrimary}`} onClick={() => setForm({ kind: "note" })}>
            Write a note
          </button>
        )}
      </div>
      {form?.kind === "note" && <NoteForm onSubmit={saveNote} onCancel={() => setForm(null)} />}
      {form?.kind === "edit-note" && editing && <NoteForm key={editing.id} initial={editing} onSubmit={saveNote} onCancel={() => setForm(null)} />}
      <NoteList
        board={board}
        actingId={actingId}
        hide={editing?.id}
        onEdit={(id) => setForm({ kind: "edit-note", id })}
        onDelete={(n) => run(store.removeNote(n))}
      />

      <div className={base.sectionHead}>
        <h2 className={base.h2}>Documents</h2>
        {form === null && (
          <button type="button" className={`${base.btn} ${base.btnPrimary}`} onClick={() => setForm({ kind: "upload" })}>
            Upload a PDF
          </button>
        )}
      </div>
      {form?.kind === "upload" && <UploadForm onSubmit={upload} onCancel={() => setForm(null)} />}
      {board.linkError && board.documents.length > 0 && (
        <div className={`${base.state} ${base.error}`} role="alert" data-state="link-error">
          <span className={base.stateLabel}>Couldn&apos;t get links to the files</span>
          {board.linkError} The list below is still right; reload to try again.
        </div>
      )}
      <DocumentList board={board} actingId={actingId} onDelete={(d) => run(store.removeDoc(d))} />
    </>
  );
}
