import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getBillBoard } from "@/lib/bills/data";
import base from "../settlement/settlement.module.css";
import BillsApp from "./BillsApp";

export const metadata = { title: "Bills & subscriptions · Settle" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function BillsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={base.page}>
      <Link href="/" className={base.back}>
        ← Home
      </Link>
      <h1 className={base.title}>Bills &amp; subscriptions</h1>
      <Suspense
        fallback={
          <p className={base.meta} role="status">
            Loading…
          </p>
        }
      >
        <BillsContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function BillsContent({ searchParams }: { searchParams: SearchParams }) {
  const { bills: fixtureKey } = await searchParams;
  const result = await getBillBoard(typeof fixtureKey === "string" ? fixtureKey : undefined);

  if (result.status === "error") {
    return (
      <div className={`${base.state} ${base.error}`} role="alert" data-state="load-error">
        <span className={base.stateLabel}>Couldn&apos;t load bills</span>
        {result.message}{" "}
        {result.config ? "Check that .env.local has your Supabase URL and key, then stop and restart npm run dev." : "Reload to try again."}
      </div>
    );
  }
  // proxy.ts normally redirects first; this covers a session that expired mid-request.
  if (result.status === "signed-out") redirect("/login?next=%2Fbills");
  if (result.status === "no-household") {
    return (
      <div className={base.state} role="status" data-state="no-household">
        <span className={base.stateLabel}>No household yet</span>
        You&apos;re not in a household yet. <Link href="/">Set one up</Link> on the home page, then
        come back to add bills.
      </div>
    );
  }
  return <BillsApp source={result.source} seed={result.board} serverToday={result.today} />;
}
