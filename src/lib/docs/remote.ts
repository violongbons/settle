import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "../supabase/client";
import { errorText, forUsers, isConfigProblem } from "../supabase/env";
import { failed, type WriteResult } from "../supabase/writes";
import type { Role } from "../settlement/types";
import type { NoteDraft } from "./rules";
import type { Doc, DocsBoard, Note } from "./types";

// Supabase-backed notes and documents (0011_notes_documents.sql). This is the only file in docs/ that
// talks to the database or to Storage.

async function client() {
  return createClient();
}

const BUCKET = "documents";
/** How long a View link works. The page refreshes them when the tab regains focus. */
const LINK_SECONDS = 60 * 60;
const MIGRATION = "supabase/migrations/0011_notes_documents.sql";

export type LoadResult =
  | { status: "ok"; board: DocsBoard }
  | { status: "no-household" }
  | { status: "signed-out" }
  | { status: "error"; message: string; config: boolean };

/** Pass the server client from server components, or the browser client from the browser. */
export async function loadDocsBoard(getDb: () => SupabaseClient | Promise<SupabaseClient>): Promise<LoadResult> {
  try {
    const db = await getDb();

    const { data: auth } = await db.auth.getClaims();
    const userId = auth?.claims.sub;
    if (!userId) return { status: "signed-out" };

    // Same household choice as loadLedger: the user's oldest membership.
    const { data: me, error: meErr } = await db
      .from("members")
      .select("id, household_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (meErr) throw meErr;
    if (!me) return { status: "no-household" };

    const h = me.household_id;
    const [household, members, notes, documents] = await Promise.all([
      db.from("households").select("id, name").eq("id", h).single(),
      db.from("members").select("id, name, role, user_id").eq("household_id", h).order("created_at"),
      db.from("notes").select("id, title, body, created_by, created_at, updated_at").eq("household_id", h).order("updated_at", { ascending: false }),
      db.from("documents").select("id, title, file_path, size_bytes, uploaded_by, created_at").eq("household_id", h).order("created_at", { ascending: false }),
    ]);
    if (notes.error?.code === "PGRST205" || documents.error?.code === "PGRST205") {
      throw new Error(forUsers("Settle isn't fully set up yet. Try again later.", `The notes and documents tables are missing. Run ${MIGRATION} in the Supabase SQL editor.`));
    }
    for (const r of [household, members, notes, documents]) if (r.error) throw r.error;

    // One call for every link. If it fails the list still shows, just without View links.
    const paths = documents.data!.map((d) => d.file_path);
    const links = new Map<string, string>();
    let linkError: string | undefined;
    if (paths.length) {
      const { data, error } = await db.storage.from(BUCKET).createSignedUrls(paths, LINK_SECONDS);
      if (error) linkError = storageMessage(error);
      else for (const l of data) if (l.path && l.signedUrl) links.set(l.path, l.signedUrl);
    }

    return {
      status: "ok",
      board: {
        householdId: h,
        householdName: household.data!.name,
        viewerId: me.id,
        members: members.data!.map((m) => ({ id: m.id, name: m.name, role: m.role as Role, joined: m.user_id !== null })),
        notes: notes.data!.map(
          (n): Note => ({ id: n.id, title: n.title, body: n.body, createdBy: n.created_by, createdAt: n.created_at, updatedAt: n.updated_at }),
        ),
        documents: documents.data!.map(
          (d): Doc => ({
            id: d.id,
            title: d.title,
            path: d.file_path,
            sizeBytes: d.size_bytes,
            uploadedBy: d.uploaded_by,
            createdAt: d.created_at,
            ...(links.has(d.file_path) ? { url: links.get(d.file_path) } : {}),
          }),
        ),
        ...(linkError ? { linkError } : {}),
      },
    };
  } catch (e) {
    const message = errorText(e, "Something went wrong on Settle's end.");
    return { status: "error", message, config: isConfigProblem(e) };
  }
}

function storageMessage(e: { message?: string }): string {
  if (/bucket not found/i.test(e.message ?? "")) {
    return forUsers("Settle isn't fully set up yet. Try again later.", `The documents storage bucket is missing. Run ${MIGRATION} in the Supabase SQL editor.`);
  }
  return errorText(e, "File storage didn't answer. Try again in a few minutes.");
}

function docsError(what: string, e: unknown): { ok: false; error: string } {
  const err = e as { code?: string; message?: string };
  if (err?.code === "PGRST205") return { ok: false, error: `Couldn't ${what}: ${forUsers("Settle isn't fully set up yet. Try again later.", `run ${MIGRATION} in the Supabase SQL editor first.`)}` };
  return failed(what, e);
}

const GONE = (what: string) =>
  `That ${what} no longer exists, or only the person who added it (or an Admin) can change it. Reload to see the latest.`;

export async function insertNote(householdId: string, createdBy: string, n: NoteDraft): Promise<WriteResult> {
  try {
    const { error } = await (await client()).from("notes").insert({ household_id: householdId, created_by: createdBy, title: n.title, body: n.body });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    return docsError("save the note", err);
  }
}

export async function updateNote(id: string, n: NoteDraft): Promise<WriteResult> {
  try {
    const { data, error } = await (await client()).from("notes").update({ title: n.title, body: n.body }).eq("id", id).select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE("note") };
    return { ok: true, value: undefined };
  } catch (err) {
    return docsError("save the note", err);
  }
}

export async function deleteNote(id: string): Promise<WriteResult> {
  try {
    const { data, error } = await (await client()).from("notes").delete().eq("id", id).select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE("note") };
    return { ok: true, value: undefined };
  } catch (err) {
    return docsError("delete the note", err);
  }
}

/** Uploads the file, then saves its row. If the row can't be saved, the file is removed again. */
export async function uploadDocument(householdId: string, uploadedBy: string, file: File, title: string): Promise<WriteResult> {
  const path = `${householdId}/${crypto.randomUUID()}.pdf`;
  let uploaded = false;
  try {
    const db = await client();
    const { error: upErr } = await db.storage.from(BUCKET).upload(path, file, { contentType: "application/pdf", upsert: false });
    if (upErr) return { ok: false, error: `Couldn't upload ${file.name}: ${storageMessage(upErr)}` };
    uploaded = true;
    const { error } = await db.from("documents").insert({ household_id: householdId, title, file_path: path, size_bytes: file.size, uploaded_by: uploadedBy });
    if (error) throw error;
    return { ok: true, value: undefined };
  } catch (err) {
    if (uploaded) await (await client()).storage.from(BUCKET).remove([path]);
    return docsError("save the document", err);
  }
}

/** Deletes the row (the permission check), then the file. A file left behind is unreachable, so that part can fail quietly. */
export async function deleteDocument(d: Doc): Promise<WriteResult> {
  try {
    const db = await client();
    const { data, error } = await db.from("documents").delete().eq("id", d.id).select("id");
    if (error) throw error;
    if (data.length === 0) return { ok: false, error: GONE("document") };
    await db.storage.from(BUCKET).remove([d.path]);
    return { ok: true, value: undefined };
  } catch (err) {
    return docsError("delete the document", err);
  }
}
