"use client";

import { useState, useSyncExternalStore } from "react";
import { createInvite, revokeInvites, type Invite } from "@/lib/settlement/remote";
import { formatDate } from "@/lib/settlement/format";
import styles from "./dashboard.module.css";

const noop = () => () => {};
/** location.origin, or "" while rendering on the server (avoids a hydration mismatch). */
const useOrigin = () => useSyncExternalStore(noop, () => location.origin, () => "");

/** Admin only. One shareable link for the household; roommates open it on any device. */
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
  const [copied, setCopied] = useState(false);

  const url = invite ? `${origin}/join/${invite.token}` : "";
  const canShare = typeof navigator !== "undefined" && "share" in navigator;

  const make = async () => {
    if (invite && !confirm("Make a new link? The current one will stop working.")) return;
    setBusy(true);
    setError(null);
    const r = await createInvite(householdId);
    setBusy(false);
    if (r.ok) setInvite(r.value);
    else setError(r.error);
  };

  const turnOff = async () => {
    if (!confirm("Turn off the invite link? Anyone who hasn't joined yet will need a new one.")) return;
    setBusy(true);
    setError(null);
    const r = await revokeInvites(householdId);
    setBusy(false);
    if (r.ok) setInvite(null);
    else setError(r.error);
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy automatically. Select the link and copy it yourself.");
    }
  };

  const share = async () => {
    try {
      await navigator.share({ title: "Join our household on Settle", url });
    } catch {
      // Closing the share sheet also rejects; nothing to report.
    }
  };

  return (
    <div className={styles.invite} data-state={invite ? "invite-active" : "invite-none"}>
      {invite ? (
        <>
          <label className={styles.field}>
            Invite link
            <input readOnly value={url} onFocus={(e) => e.target.select()} />
          </label>
          <div className={styles.formActions}>
            <button type="button" className={`${styles.btn} ${styles.btnPrimary}`} onClick={copy} disabled={!origin}>
              {copied ? "Copied" : "Copy link"}
            </button>
            {canShare && (
              <button type="button" className={styles.btn} onClick={share} disabled={!origin}>
                Share
              </button>
            )}
          </div>
          <p className={styles.meta}>
            Anyone with this link can join until {formatDate(invite.expiresAt.slice(0, 10))}.{" "}
            <button type="button" className={styles.linkBtn} onClick={make} disabled={busy}>
              New link
            </button>{" "}
            ·{" "}
            <button type="button" className={styles.linkBtn} onClick={turnOff} disabled={busy}>
              Turn off
            </button>
          </p>
        </>
      ) : (
        <>
          <p className={styles.meta}>Share a link in your group chat; roommates join from any device.</p>
          <button type="button" className={styles.btn} onClick={make} disabled={busy}>
            {busy ? "Making link…" : "Create invite link"}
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
