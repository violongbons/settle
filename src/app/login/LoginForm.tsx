"use client";

import { useEffect, useState } from "react";
import type { AuthError } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import styles from "./login.module.css";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Supabase allows one sign-in email per address per 60 seconds by default. */
const RESEND_SECONDS = 60;

function sendError(e: AuthError | Error): string {
  if ("code" in e && e.code === "over_email_send_rate_limit") {
    // Supabase's built-in sender allows only a few emails per hour per project, not per person.
    return "Too many sign-in emails were sent recently. If you got a Settle email in the last hour, its link still works. Otherwise, try again in up to an hour.";
  }
  return `Couldn't send the email: ${e.message}`;
}

function codeError(e: AuthError | Error): string {
  if ("code" in e && e.code === "otp_expired") {
    return "That code has expired or doesn't match. Check you're using the code from the latest email, or send a new one.";
  }
  return `Couldn't check the code: ${e.message}`;
}

/**
 * One form, two steps: email, then "check your inbox". The email has both a link and a code.
 * The code matters on phones: an installed app opens email links in the browser, not in the app.
 */
export default function LoginForm({ next }: { next: string }) {
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const send = async () => {
    const address = email.trim();
    if (!EMAIL_RE.test(address)) {
      setError("Enter a full email address, like alex@example.com.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error } = await createClient().auth.signInWithOtp({
        email: address,
        options: { emailRedirectTo: `${location.origin}/auth/confirm?next=${encodeURIComponent(next)}` },
      });
      if (error) {
        setError(sendError(error));
      } else {
        setStep("code");
        setCode("");
        setCooldown(RESEND_SECONDS);
      }
    } catch (e) {
      setError(sendError(e instanceof Error ? e : new Error("network error")));
    }
    setBusy(false);
  };

  const verify = async () => {
    const token = code.replace(/\s/g, "");
    if (!/^\d{6,10}$/.test(token)) {
      setError("Enter the code from the email. It's 6 digits.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { error } = await createClient().auth.verifyOtp({ email: email.trim(), token, type: "email" });
      if (error) {
        setError(codeError(error));
        setBusy(false);
        return;
      }
      // Full navigation so server components render with the new session cookie.
      location.assign(next);
    } catch (e) {
      setError(codeError(e instanceof Error ? e : new Error("network error")));
      setBusy(false);
    }
  };

  if (step === "email") {
    return (
      <form
        className={styles.form}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <label className={styles.field}>
          Email
          <input
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            autoFocus
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!error}
            aria-describedby={error ? "login-error" : undefined}
          />
        </label>
        {error && (
          <p id="login-error" className={styles.fieldError} role="alert">
            {error}
          </p>
        )}
        <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
          {busy ? "Sending…" : "Email me a sign-in link"}
        </button>
        <p className={styles.note}>New to Settle? The same link creates your account.</p>
      </form>
    );
  }

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        verify();
      }}
    >
      <div className={`${styles.state} ${styles.ok}`} role="status" data-state="email-sent">
        <span className={styles.stateLabel}>Check your inbox</span>
        We sent a sign-in link and code to <strong>{email.trim()}</strong>. Open the link on this device, or
        type the code below.
      </div>
      <label className={styles.field}>
        6-digit code
        <input
          name="code"
          autoComplete="one-time-code"
          inputMode="numeric"
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? "login-error" : undefined}
        />
      </label>
      {error && (
        <p id="login-error" className={styles.fieldError} role="alert">
          {error}
        </p>
      )}
      <button type="submit" className={`${styles.btn} ${styles.btnPrimary}`} disabled={busy}>
        {busy ? "Checking…" : "Sign in"}
      </button>
      <div className={styles.actions}>
        <button type="button" className={styles.btn} onClick={send} disabled={busy || cooldown > 0}>
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Send a new email"}
        </button>
        <button
          type="button"
          className={styles.linkBtn}
          onClick={() => {
            setStep("email");
            setError(null);
          }}
        >
          Use a different email
        </button>
      </div>
    </form>
  );
}
