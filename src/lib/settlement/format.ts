import type { Member, Transfer } from "./types";

/** Whole dollars when there are no cents ($247), otherwise $247.50. */
export function formatUSD(cents: number): string {
  const dollars = Math.floor(Math.abs(cents) / 100).toLocaleString("en-US");
  const rem = Math.abs(cents) % 100;
  const sign = cents < 0 ? "-" : "";
  return rem === 0 ? `${sign}$${dollars}` : `${sign}$${dollars}.${String(rem).padStart(2, "0")}`;
}

export function describeTransfer(t: Transfer, members: Member[]): string {
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "Unknown";
  return `${name(t.fromId)} owes ${name(t.toId)} ${formatUSD(t.cents)}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-09-03" -> "Sep 3, 2026" (no Date object, so no timezone shifts). */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}, ${y}`;
}

/** "violet.l+settle@x.com" -> "Violet": a starting point for a name field, always editable. */
export function nameFromEmail(email: string | null): string {
  const first = email?.split("@")[0].split(/[._+\-\d]/).find(Boolean) ?? "";
  return first ? first[0].toUpperCase() + first.slice(1) : "";
}
