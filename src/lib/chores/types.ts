import type { Member } from "../settlement/types";

export type { Member };

/** rotating: passes to the next person on completion. fixed: always the same person (Story 7, AC6). */
export type ChoreKind = "rotating" | "fixed";

export type Chore = {
  id: string;
  title: string;
  kind: ChoreKind;
  /** Days between turns: 1 daily, 7 weekly, 14 every two weeks. */
  intervalDays: number;
  /** Member ids in turn order. Rotating: 2 or more, no repeats. Fixed: exactly one. */
  order: string[];
  /** Index into `order` of whoever is up now. */
  currentIndex: number;
  /** ISO date, YYYY-MM-DD: when the current turn is due. */
  dueDate: string;
  /** Who set it up. They (or an Admin) can edit or delete it. */
  createdBy: string;
};

/** One finished turn. Append-only history. */
export type Completion = {
  id: string;
  choreId: string;
  memberId: string;
  /** ISO date, YYYY-MM-DD */
  completedOn: string;
  /** Optional proof, up to NOTE_MAX characters. */
  note?: string;
};

/** In-app only for now; email delivery comes later (see PRD 7.5). */
export type ChoreNotification = {
  id: string;
  kind: "your_turn" | "chore_done";
  choreId?: string;
  body: string;
  read: boolean;
  /** ISO timestamp */
  createdAt: string;
};

export type ChoreBoard = {
  /** Set when the board came from Supabase; absent for fixtures. */
  householdId?: string;
  householdName: string;
  /** The signed-in user's member id. Absent on fixtures, which pick a demo user instead. */
  viewerId?: string;
  members: Member[];
  chores: Chore[];
  /** Newest first. */
  completions: Completion[];
  /** The viewer's own notifications, newest first. */
  notifications: ChoreNotification[];
};
