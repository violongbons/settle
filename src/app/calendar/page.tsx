import { Suspense } from "react";
import { redirect } from "next/navigation";
import Link from "next/link";
import { getBillBoard, type BillSource } from "@/lib/bills/data";
import { getChoreBoard } from "@/lib/chores/data";
import { getLedger } from "@/lib/settlement/data";
import base from "../settlement/settlement.module.css";
import CalendarApp, { type Loaded } from "./CalendarApp";
import styles from "./calendar.module.css";

export const metadata = { title: "Calendar · Settle" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function CalendarPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={`${base.page} ${styles.wide}`}>
      <Link href="/" className={base.back}>
        ← Home
      </Link>
      <h1 className={base.title}>Calendar</h1>
      <Suspense
        fallback={
          <p className={base.meta} role="status">
            Loading…
          </p>
        }
      >
        <CalendarContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

async function CalendarContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  // Dev shortcut: ?calendar=full|empty sets all three fixtures; ?calendar=error also makes bills fail to load.
  const all = process.env.NODE_ENV !== "production" ? str(params.calendar) : undefined;
  const pick = (key: string) => str(params[key]) ?? (all === "error" ? "full" : all);
  const [ledger, chores, loadedBills] = await Promise.all([getLedger(pick("ledger")), getChoreBoard(pick("chores")), getBillBoard(pick("bills"))]);
  const bills: BillSource = all === "error" ? { status: "error", message: "Sample load error: the bills couldn't be reached.", config: false } : loadedBills;

  // The ledger decides who you are and which household; the others follow it.
  if (ledger.status === "error" && chores.status === "error" && bills.status === "error") {
    return (
      <div className={`${base.state} ${base.error}`} role="alert" data-state="load-error">
        <span className={base.stateLabel}>Couldn&apos;t load the calendar</span>
        {ledger.message}{" "}
        {ledger.config ? "Check that .env.local has your Supabase URL and key, then stop and restart npm run dev." : "Reload to try again."}
      </div>
    );
  }
  // proxy.ts normally redirects first; this covers a session that expired mid-request.
  if (ledger.status === "signed-out") redirect("/login?next=%2Fcalendar");
  if (ledger.status === "no-household") {
    return (
      <div className={base.state} role="status" data-state="no-household">
        <span className={base.stateLabel}>No household yet</span>
        You&apos;re not in a household yet. <Link href="/">Set one up</Link> on the home page; bills,
        chores and expenses will show up here once you add them.
      </div>
    );
  }

  const loaded: Loaded = {
    ledger: ledger.status === "ok" ? { ok: true, data: ledger.ledger } : { ok: false, error: ledger.status === "error" ? ledger.message : "Couldn't load expenses." },
    chores: chores.status === "ok" ? { ok: true, data: chores.board } : { ok: false, error: chores.status === "error" ? chores.message : "Couldn't load chores." },
    bills: bills.status === "ok" ? { ok: true, data: bills.board } : { ok: false, error: bills.status === "error" ? bills.message : "Couldn't load bills." },
  };
  const serverToday = chores.status === "ok" ? chores.today : bills.status === "ok" ? bills.today : new Date().toISOString().slice(0, 10);
  const fixture = [ledger, chores, bills].some((s) => s.status === "ok" && s.source === "fixture");
  return <CalendarApp loaded={loaded} serverToday={serverToday} fixture={fixture} />;
}
