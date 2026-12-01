"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { acceptInvite } from "@/lib/settlement/remote";
import { nameFromEmail } from "@/lib/settlement/format";
import styles from "../../login/login.module.css";

const NEW = "new";

/**
 * Pick which placeholder you are (an admin may already be logging expenses under your name),
 * or join as someone new. With no placeholders it's just a name field.
 */
export default function JoinForm({
  code,
  placeholders,
  email,
  signedIn,
}: {
  code: string;
  placeholders: { id: string; name: string }[];
  email: string | null;
  /** Signed out: pressing Join signs this browser in without an email first (acceptInvite). */
  signedIn: boolean;
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<string>(placeholders.length > 0 ? "" : NEW);
  const [newName, setNewName] = useState(nameFromEmail(email));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!choice) {
      setError("Pick your name, or choose “I'm not on this list”.");
      return;
    }
    if (choice === NEW && !newName.trim()) {
      setError("Enter your name.");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await acceptInvite(code, choice === NEW ? { newName: newName.trim() } : { claimMemberId: choice });
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      // Someone else may have just claimed a name; refresh the list.
      router.refresh();
      return;
    }
    // refresh() so the dashboard re-renders on the server with the new membership.
    router.replace("/");
    router.refresh();
  };

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {placeholders.length > 0 && (
        <fieldset className={styles.choices}>
          <legend className={styles.legend}>Which one is you?</legend>
          {placeholders.map((p) => (
            <label key={p.id} className={styles.choice}>
              <input
                type="radio"
                name="who"
                value={p.id}
                checked={choice === p.id}
                onChange={() => setChoice(p.id)}
              />
              {p.name}
            </label>
          ))}
          <label className={styles.choice}>
            <input type="radio" name="who" value={NEW} checked={choice === NEW} onChange={() => setChoice(NEW)} />
            I&apos;m not on this list
          </label>
        </fieldset>
      )}
      {choice === NEW && (
        <label className={styles.field}>
          Your name, as roommates know you
          <input
            value={newName}
            maxLength={40}
            autoComplete="given-name"
            onChange={(e) => setNewName(e.target.value)}
          />
        </label>
      )}
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
        {busy ? "Joining…" : signedIn ? "Join household" : "Join without an email"}
      </button>
      {placeholders.length > 0 && (
        <p className={styles.note}>
          Picking your name links you to any expenses already logged for you.
        </p>
      )}
    </form>
  );
}
