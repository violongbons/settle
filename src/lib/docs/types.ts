import type { Member } from "../settlement/types";

export type { Member };

/** A shared text note: lease dates, the landlord's number, wifi details, house rules. */
export type Note = {
  id: string;
  title: string;
  /** Plain text, shown with its line breaks. */
  body: string;
  /** Who wrote it. They (or an Admin) can edit or delete it. */
  createdBy: string;
  /** ISO timestamps */
  createdAt: string;
  updatedAt: string;
};

/** An uploaded PDF. The file is in Supabase Storage; `url` is a short-lived link to it. */
export type Doc = {
  id: string;
  title: string;
  /** <household id>/<random id>.pdf in the "documents" bucket. */
  path: string;
  sizeBytes: number;
  /** They (or an Admin) can delete it. */
  uploadedBy: string;
  /** ISO timestamp */
  createdAt: string;
  /** Signed link for viewing. Absent when one couldn't be made (or for fixtures without a file). */
  url?: string;
};

export type DocsBoard = {
  /** Set when the board came from Supabase; absent for fixtures. */
  householdId?: string;
  householdName: string;
  /** The signed-in user's member id. Absent on fixtures, which pick a demo user instead. */
  viewerId?: string;
  members: Member[];
  /** Most recently changed first. */
  notes: Note[];
  /** Newest first. */
  documents: Doc[];
  /** Set when the files' links couldn't be made: the list still shows, without View links. */
  linkError?: string;
};
