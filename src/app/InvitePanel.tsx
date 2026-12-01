"use client";

import { useState, useSyncExternalStore } from "react";
import { createInvite, revokeInvites, type Invite } from "@/lib/settlement/remote";
import { formatCode } from "@/lib/settlement/codes";
import { formatDate } from "@/lib/settlement/format";
import styles from "./dashboard.module.css";

const noop = () => () => {};
/** location.origin, or "" while rendering on the server (avoids a hydration mismatch). */
const useOrigin = () => useSyncExternalStore(noop, () => location.origin, () => "");

/**
 * Admin only. One invite code for the household, shared as a link (opens the join page with the code
 * filled in) or as the code itself (typed at /join, e.g. inside the installed app). No email needed (0012).
 */
export default function InvitePanel({
  householdId,
  initial,
}: {
  householdId: string;
  initial: { ok: true; value: Invite | null } | { ok: false; error: string };
}) {
  const origin = useOrigin();
  const [invite, setInvite] = useState(initial.ok ? initial.value : null);
  const [error, setError] = useState(initial.ok ? null : initial.error);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<"link" | "code" | null>(null);

  const code = invite ? formatCode(invite.code) : "";
  const url = invite ? `${origin}/join/${invite.code}` : "";
  const message = `Join our household on Settle: ${url}\nOr open ${origin}/join and enter the code ${code}`;
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  const make = async () => {
    if (invite && !confirm("Make a new code? The current code and link will stop working.")) return;
    setBusy(true);
    setError(null);
    const r = await createInvite(householdId);
    setBusy(false);
    if (r.ok) setInvite(r.value);
    else setError(r.error);
  };

  const turnOff = async () => {
    if (!confirm("Turn off the invite code? Anyone who hasn't joined yet will need a new one.")) return;
    setBusy(true);
    setError(null);
    const r = await revokeInvites(householdId);
    setBusy(false);
    if (r.ok) setInvite(null);
    else setError(r.error);
  };

  const copy = async (what: "link" | "code") => {
    try {
      await navigator.clipboard.writeText(what === "link" ? message : code);
      setCopied(what);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setError(`Couldn't copy automatically. Select the ${what} and copy it yourself.`);
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: "Join our household on Settle", text: message });
    } catch {
      // Closing the share sheet also rejects; nothing to report.
    }
  };

  return (
    <div className={styles.invite} data-state={invite ? "invite-active" : "invite-none"}>
      {invite ? (
        <>
          <p className={styles.meta}>
            Invite code <strong className={styles.code}>{code}</strong>
          </p>
          <label className={styles.field}>
            Invite link
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <div className={styles.formActions}>
            <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={() => copy("link")} disabled={!origin}>
              {copied === "link" ? "Copied" : "Copy invite message"}
            </button>
            <button type="button" className={styles.btn} onClick={() => copy("code")}>
              {copied === "code" ? "Copied" : "Copy code"}
            </button>
            {canShare && (
              <button type="button" className={styles.btn} onClick={share} disabled={!origin}>
                Share
              </button>
            )}
          </div>
          <p className={styles.meta}>
            Anyone with the code or link can join until {formatDate(invite.expiresAt.slice(0, 10))}, no email
            needed.{" "}
            <button type="button" className={styles.linkBtn} onClick={make} disabled={busy}>
              New code
            </button>{" "}
            ·{" "}
            <button type="button" className={styles.linkBtn} onClick={turnOff} disabled={busy}>
              Turn off
            </button>
          </p>
        </>
      ) : (
        <>
          <p className={styles.meta}>
            Make a code to paste in your group chat. Roommates join with it, no email needed.
          </p>
          <button type="button" className={styles.btn} onClick={make} disabled={busy}>
            {busy ? "Making code…" : "Create invite code"}
          </button>
        </>
      )}
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
