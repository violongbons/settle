import { Suspense } from "react";
import { redirect } from "next/navigation";
import { safeNext } from "@/lib/supabase/env";
import { getSignedInUser } from "@/lib/supabase/server";
import LoginForm from "./LoginForm";
import styles from "./login.module.css";

export const metadata = { title: "Sign in · Settle" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function LoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Settle</h1>
      <p className={styles.sub}>Your household&apos;s shared ledger. Sign in with your email, no password needed.</p>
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
    configError = e instanceof Error ? e.message : "Couldn't reach Supabase.";
  }
  // Outside the try: redirect() works by throwing.
  if (signedIn) redirect(next);

  if (configError) {
    return (
      <div className={`${styles.state} ${styles.error}`} role="alert" data-state="config-error">
        <span className={styles.stateLabel}>Sign-in isn&apos;t set up</span>
        {configError}
      </div>
    );
  }

  return (
    <>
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
    </>
  );
}
