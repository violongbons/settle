import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getLedger } from "@/lib/settlement/data";
import SettlementApp from "./SettlementApp";
import styles from "./settlement.module.css";

export const metadata = { title: "Settlement summary · Settle" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function SettlementPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={styles.page}>
      <Link href="/" className={styles.back}>
        ← Home
      </Link>
      <h1 className={styles.title}>Expenses &amp; settlement</h1>
      <Suspense
        fallback={
          <p className={styles.meta} role="status">
            Loading…
          </p>
        }
      >
        <SettlementContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function SettlementContent({ searchParams }: { searchParams: SearchParams }) {
  const { ledger: ledgerKey } = await searchParams;
  const result = await getLedger(typeof ledgerKey === "string" ? ledgerKey : undefined);

  if (result.status === "error") {
    return (
      <div className={`${styles.state} ${styles.error}`} role="alert" data-state="load-error">
        <span className={styles.stateLabel}>Couldn&apos;t load your household</span>
        {result.message}{" "}
        {result.config ? "Check that .env.local has your Supabase URL and key, then stop and restart npm run dev." : "Reload to try again."}
      </div>
    );
  }
  // proxy.ts normally redirects first; this covers a session that expired mid-request.
  if (result.status === "signed-out") redirect("/login?next=%2Fsettlement");
  if (result.status === "no-household") {
    return (
      <div className={styles.state} role="status" data-state="no-household">
        <span className={styles.stateLabel}>No household yet</span>
        You&apos;re not in a household yet. <Link href="/">Set one up</Link> on the home page, then
        come back to log expenses.
      </div>
    );
  }
  return <SettlementApp source={result.source} fixtureKey={result.key} seed={result.ledger} />;
}
