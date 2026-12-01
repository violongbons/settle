"use client";

import { useState, useSyncExternalStore } from "react";
import { formatCode } from "@/lib/settlement/codes";
import { createDeviceCode, type Invite } from "@/lib/settlement/remote";
import styles from "./dashboard.module.css";

const noop = () => () => {};
const useOrigin = () => useSyncExternalStore(noop, () => location.origin, () => "");

/**
 * People who joined with a code have no email, so their account lives in one browser. This makes a
 * single-use, 24-hour code that moves a member onto a new device (0012). Shown to:
 * - someone who joined without an email, for themselves (`forSelf`), and
 * - Admins, for anyone in `others` (members who joined; the database refuses email accounts).
 */
export default function DeviceCodePanel({
  forSelf,
  others,
}: {
  forSelf: { id: string } | null;
  others: { id: string; name: string }[];
}) {
  const origin = useOrigin();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(forSelf?.id ?? "");
  const [made, setMade] = useState<(Invite & { memberId: string }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!forSelf && others.length === 0) return null;

  if (!open) {
    return (
      <button type="button" className={styles.linkBtn} onClick={() => setOpen(true)}>
        {forSelf ? "Use Settle on another device" : "Help someone move to a new phone"}
      </button>
    );
  }

  const make = async () => {
    if (!target) {
      setError("Pick who the code is for.");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await createDeviceCode(target);
    setBusy(false);
    if (r.ok) setMade({ ...r.value, memberId: target });
    else setError(r.error);
  };

  const madeFor = made && (made.memberId === forSelf?.id ? "you" : others.find((o) => o.id === made.memberId)?.name);

  return (
    <div className={styles.invite} data-state={made ? "device-code-made" : "device-code-none"}>
      {!forSelf && (
        <label className={styles.field}>
          Who&apos;s moving?
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Pick someone</option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {made ? (
        <>
          <p className={styles.meta}>
            New device code for {madeFor}: <strong className={styles.code}>{formatCode(made.code)}</strong>
          </p>
          <p className={styles.meta}>
            On the new device, open {origin ? `${origin}/join` : "/join"} and enter it. It works once, for 24
            hours. {madeFor === "you" ? "This device" : "Their old device"} will no longer be in the household
            after it&apos;s used.
          </p>
        </>
      ) : (
        <p className={styles.meta}>
          {forSelf
            ? "You joined without an email, so your account lives in this browser. Make a code to move it to a new phone or browser."
            : "For roommates who joined without an email and lost their phone or cleared their browser."}
        </p>
      )}
      <div className={styles.formActions}>
        <button type="button" className={`${styles.btn} ${made ? "" : styles.btnPrimary}`} onClick={make} disabled={busy}>
          {busy ? "Making code…" : made ? "Make another" : "Make a code"}
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            setOpen(false);
            setMade(null);
            setError(null);
          }}
        >
          Close
        </button>
      </div>
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
