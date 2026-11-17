"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createHousehold } from "@/lib/settlement/remote";
import { nameFromEmail } from "@/lib/settlement/format";
import styles from "./dashboard.module.css";

/**
 * First run after sign-in. One form, not a wizard (Story 1): both fields are prefilled, and
 * equal splits plus Admin/Member roles apply automatically (Story 10).
 */
export default function CreateHousehold({ email }: { email: string | null }) {
  const router = useRouter();
  const [householdName, setHouseholdName] = useState("Our household");
  const [yourName, setYourName] = useState(nameFromEmail(email));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!householdName.trim() || !yourName.trim()) {
      setError("Fill in both names.");
      return;
    }
    setBusy(true);
    setError(null);
    const r = await createHousehold(householdName.trim(), yourName.trim());
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      return;
    }
    // Re-render the server page, which now finds your household.
    router.refresh();
  };

  return (
    <section className={styles.onboard} data-state="no-household">
      <p className={styles.eyebrow}>Welcome to Settle</p>
      <h1 className={styles.title}>Set up your household</h1>
      <p className={styles.meta}>
        Splits are equal and you&apos;ll be the Admin. You can add roommates and change any of this
        later.
      </p>
      <form
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <label className={styles.field}>
          Household name
          <input value={householdName} maxLength={60} onChange={(e) => setHouseholdName(e.target.value)} />
        </label>
        <label className={styles.field}>
          Your name, as roommates know you
          <input
            value={yourName}
            maxLength={40}
            autoComplete="given-name"
            autoFocus={!yourName}
            onChange={(e) => setYourName(e.target.value)}
          />
        </label>
        {error && (
          <p className={styles.fieldError} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
          {busy ? "Creating…" : "Create household"}
        </button>
      </form>
    </section>
  );
}
