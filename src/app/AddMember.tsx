"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { addMember } from "@/lib/settlement/remote";
import styles from "./dashboard.module.css";

/** Admin only. Adds a roommate by name so expenses can be logged for them before they sign up. */
export default function AddMember({ householdId }: { householdId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) {
    return (
      <button type="button" className={styles.linkBtn} onClick={() => setOpen(true)}>
        + Add a roommate
      </button>
    );
  }

  const submit = async () => {
    if (!name.trim()) {
      setError("Enter their name.");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await addMember(householdId, name.trim());
    setBusy(false);
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setName("");
    setOpen(false);
    router.refresh();
  };

  return (
    <form
      className={styles.inlineForm}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <label className={styles.field}>
        Roommate&apos;s name
        <input value={name} maxLength={40} autoFocus onChange={(e) => setName(e.target.value)} />
      </label>
      <div className={styles.formActions}>
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
          {busy ? "Adding…" : "Add"}
        </button>
        <button
          type="button"
          className={styles.btn}
          onClick={() => {
            setOpen(false);
            setError(null);
          }}
        >
          Cancel
        </button>
      </div>
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      <p className={styles.meta}>
        You can log expenses for them right away. They&apos;ll link their own account when they join.
      </p>
    </form>
  );
}
