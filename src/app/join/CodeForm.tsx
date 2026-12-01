"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { formatCode, isCode, normalizeCode } from "@/lib/settlement/codes";
import styles from "../login/login.module.css";

/** Checks the shape only, then opens /join/<code>, which says whether it works and what it's for. */
export default function CodeForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = () => {
    if (!isCode(code)) {
      setError("Codes are 8 letters and numbers, like ABCD-1234. Check for a missing character.");
      return;
    }
    setError(null);
    setBusy(true);
    router.push(`/join/${normalizeCode(code)}`);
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
      <label className={`${styles.field} ${styles.codeInput}`}>
        Code
        <input
          name="code"
          autoFocus
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          placeholder="ABCD-1234"
          maxLength={12}
          value={code}
          // Show the dash as soon as there are enough characters.
          onChange={(e) => setCode(isCode(e.target.value) ? formatCode(e.target.value) : e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? "code-error" : undefined}
        />
      </label>
      {error && (
        <p id="code-error" className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
        {busy ? "Checking…" : "Continue"}
      </button>
    </form>
  );
}
