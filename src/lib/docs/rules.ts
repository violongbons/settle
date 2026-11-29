import type { DocsBoard } from "./types";

// Pure rules for notes and documents. The database repeats them: column checks on notes/documents and the
// "documents" bucket's size and type limits (0011_notes_documents.sql).

export const NOTE_TITLE_MAX = 80;
export const NOTE_BODY_MAX = 5000;
export const DOC_TITLE_MAX = 80;
/** 10 MB, the bucket's file_size_limit. */
export const DOC_MAX_BYTES = 10 * 1024 * 1024;

export type NoteDraft = { title: string; body: string };
export type NoteErrors = Partial<Record<"title" | "body", string>>;

export function validateNote(d: NoteDraft): { ok: true; note: NoteDraft } | { ok: false; errors: NoteErrors } {
  const errors: NoteErrors = {};
  const title = d.title.trim();
  if (!title) errors.title = "Give the note a title.";
  else if (title.length > NOTE_TITLE_MAX) errors.title = `Keep the title to ${NOTE_TITLE_MAX} characters.`;
  if (d.body.length > NOTE_BODY_MAX) errors.body = `Keep the note to ${NOTE_BODY_MAX.toLocaleString("en-US")} characters.`;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, note: { title, body: d.body.replace(/\s+$/, "") } };
}

export type UploadErrors = Partial<Record<"file" | "title", string>>;

/** A PDF of 10 MB or less, with a title (which defaults to the file name). */
export function validateUpload(file: { name: string; type: string; size: number } | null, title: string): { ok: true; title: string } | { ok: false; errors: UploadErrors } {
  const errors: UploadErrors = {};
  if (!file) errors.file = "Choose a PDF to upload.";
  else if (file.type !== "application/pdf" && !/\.pdf$/i.test(file.name)) errors.file = `${file.name} isn't a PDF. Only PDFs can be uploaded for now.`;
  else if (file.size === 0) errors.file = `${file.name} is empty.`;
  else if (file.size > DOC_MAX_BYTES) errors.file = `${file.name} is ${formatBytes(file.size)}. The limit is ${formatBytes(DOC_MAX_BYTES)}.`;
  const t = title.trim();
  if (!t) errors.title = "Give the document a title.";
  else if (t.length > DOC_TITLE_MAX) errors.title = `Keep the title to ${DOC_TITLE_MAX} characters.`;
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, title: t };
}

/** "Lease 2026.pdf" -> "Lease 2026": the starting title for an upload, always editable. */
export const titleFromFileName = (name: string) => name.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim().slice(0, DOC_TITLE_MAX);

/** "2.4 MB", "830 KB" */
export function formatBytes(n: number): string {
  if (n >= 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(1).replace(/\.0$/, "")} MB`;
  return `${Math.max(1, Math.round(n / 1024))} KB`;
}

/** Author/uploader or Admin. Fixtures have no roles: the first member counts as Admin, as on the home page. */
export function canChange(board: DocsBoard, ownerId: string, actingId: string): boolean {
  if (ownerId === actingId) return true;
  const i = board.members.findIndex((m) => m.id === actingId);
  return i >= 0 && (board.members[i].role ?? (i === 0 ? "admin" : "member")) === "admin";
}
