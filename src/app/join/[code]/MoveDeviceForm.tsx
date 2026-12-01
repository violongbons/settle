"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { redeemDeviceCode } from "@/lib/settlement/remote";
import styles from "../../login/login.module.css";

/** One button: use a new device code on this browser (signing it in without an email if needed). */
export default function MoveDeviceForm({ code }: { code: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    const r = await redeemDeviceCode(code);
    if (!r.ok) {
      setError(r.error);
      setBusy(false);
      return;
    }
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
      {error && (
        <p className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
        {busy ? "Moving…" : "Use Settle on this device"}
      </button>
      <p className={styles.note}>
        Your old device will be signed out of the household. Everything you logged stays with you.
      </p>
    </form>
  );
}
