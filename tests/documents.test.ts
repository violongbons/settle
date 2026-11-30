// Story 8: Notes & documents.
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { canChange, DOC_MAX_BYTES, validateNote, validateUpload } from "../src/lib/docs/rules";
import { docsBoard } from "./helpers";

const pdf = (size = 2 * 1024 * 1024) => ({ name: "Lease 2026.pdf", type: "application/pdf", size });

describe("Story 8: Notes & documents", () => {
  test("AC1: a note with a title and text is accepted for the household", () => {
    // Who can read it is enforced by row-level security (0011_notes_documents.sql; supabase/dev/docs-check.sql).
    const r = validateNote({ title: "  Landlord  ", body: "Dana, 555-0100\nLease ends Aug 31\n\n" });
    assert.deepEqual(r, { ok: true, note: { title: "Landlord", body: "Dana, 555-0100\nLease ends Aug 31" } });
  });

  test("AC2: a PDF like the lease can be uploaded", () => {
    // Opening it is a signed Storage link limited to the household (0011_notes_documents.sql).
    assert.deepEqual(validateUpload(pdf(), "Lease 2026"), { ok: true, title: "Lease 2026" });
  });

  test("AC3: the author can edit or delete their own note or document, and an Admin can change anyone's", () => {
    const board = docsBoard();
    assert.equal(canChange(board, "priya", "priya"), true);
    assert.equal(canChange(board, "priya", "alex"), true, "Alex is an Admin");
  });

  test("AC4 (negative): a non-Admin can't change or delete someone else's note", () => {
    assert.equal(canChange(docsBoard(), "priya", "devon"), false);
  });

  test("AC5 (negative): a file that isn't a PDF, or is over 10 MB, is refused with the reason", () => {
    const notPdf = validateUpload({ name: "lease.docx", type: "application/msword", size: 1000 }, "Lease");
    assert.deepEqual(notPdf, { ok: false, errors: { file: "lease.docx isn't a PDF. Only PDFs can be uploaded for now." } });
    const tooBig = validateUpload(pdf(DOC_MAX_BYTES + 1), "Lease");
    assert.deepEqual(tooBig, { ok: false, errors: { file: "Lease 2026.pdf is 10 MB. The limit is 10 MB." } });
  });

  test("AC6 (negative): someone outside the household can't change its notes or files", () => {
    // Reading is blocked by row-level security, which only the SQL check (supabase/dev/docs-check.sql) can test.
    assert.equal(canChange(docsBoard(), "priya", "outsider"), false);
  });
});
