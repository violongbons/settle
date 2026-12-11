import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { safeNext, errorText, forUsers } from "@/lib/supabase/env";
import { getSignedInUser } from "@/lib/supabase/server";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

export const metadata = { title: "Sign In · Settle" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Settle</h1>
      <Suspense
        fallback={
          <p className={styles.meta} role="status">
            Loading…
          </p>
        }
      >
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const one = (k: string) => (typeof params[k] === "string" ? (params[k] as string) : undefined);
  const next = safeNext(one("next"));

  let configError: string | null = null;
  let signedIn = false;
  try {
    signedIn = !!(await getSignedInUser());
  } catch (e) {
    configError = errorText(e, "Settle can't reach its sign-in service right now. Try again in a few minutes.");
  }
  // Outside the try: redirect() works by throwing.
  if (signedIn) redirect(next);

  if (configError) {
    return (
      <div className={`${styles.state} ${styles.error}`} role="alert" data-state="config-error">
        <span className={styles.stateLabel}>{forUsers("Sign-in isn't working", "Sign-in isn't set up")}</span>
        {configError}
      </div>
    );
  }

  // Chose "sign in first" on an invite (0012): they go straight back to it afterwards.
  const fromInvite = next.startsWith("/join/");

  return (
    <>
      {fromInvite ? (
        <p className={styles.sub} data-state="invite">
          Sign in with your email, then you&apos;ll go straight back to the invite.
        </p>
      ) : (
        <p className={styles.sub}>Your household&apos;s shared ledger. Sign in with your email, no password needed.</p>
      )}
      {one("error") === "link" && (
        <div className={`${styles.state} ${styles.warn}`} role="alert" data-state="link-error">
          <span className={styles.stateLabel}>That link didn&apos;t work</span>
          It may have expired, been used already, or been opened in a different browser from the one you
          signed in on. Enter your email for a new one, or type the 6-digit code from the email instead.
        </div>
      )}
      {one("signout") === "partial" && (
        <div className={`${styles.state} ${styles.warn}`} role="status" data-state="signout-partial">
          <span className={styles.stateLabel}>Signed out on this device</span>
          Settle couldn&apos;t reach the server to end the session there too. It will expire on its own.
        </div>
      )}
      <LoginForm next={next} />
      {!fromInvite && (
        <p className={styles.note} data-state="code-entry">
          Got a code from your household? <Link href="/join">Enter it here</Link>, no email needed.
        </p>
      )}
    </>
  );
}
