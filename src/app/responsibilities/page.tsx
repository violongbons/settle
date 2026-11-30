import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getChoreBoard } from "@/lib/chores/data";
import base from "../settlement/settlement.module.css";
import ResponsibilitiesApp from "./ResponsibilitiesApp";

export const metadata = { title: "Responsibilities · Settle" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function ResponsibilitiesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={base.page}>
      <Link href="/" className={base.back}>
        ← Home
      </Link>
      <h1 className={base.title}>Responsibilities</h1>
      <Suspense
        fallback={
          <p className={base.meta} role="status">
            Loading…
          </p>
        }
      >
        <ResponsibilitiesContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function ResponsibilitiesContent({ searchParams }: { searchParams: SearchParams }) {
  const { chores: fixtureKey } = await searchParams;
  const result = await getChoreBoard(typeof fixtureKey === "string" ? fixtureKey : undefined);

  if (result.status === "error") {
    return (
      <div className={`${base.state} ${base.error}`} role="alert" data-state="load-error">
        <span className={base.stateLabel}>Couldn&apos;t load chores</span>
        {result.message}{" "}
        {result.config ? "Check that .env.local has your Supabase URL and key, then stop and restart npm run dev." : "Reload to try again."}
      </div>
    );
  }
  // proxy.ts normally redirects first; this covers a session that expired mid-request.
  if (result.status === "signed-out") redirect("/login?next=%2Fresponsibilities");
  if (result.status === "no-household") {
    return (
      <div className={base.state} role="status" data-state="no-household">
        <span className={base.stateLabel}>No household yet</span>
        You&apos;re not in a household yet. <Link href="/">Set one up</Link> on the home page, then
        come back to set up chores.
      </div>
    );
  }
  return <ResponsibilitiesApp source={result.source} seed={result.board} serverToday={result.today} />;
}
