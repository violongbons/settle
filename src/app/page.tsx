import { Suspense } from "react";
import { redirect } from "next/navigation";
import { calculateSettlement, computeTotals, MIN_MONTHS } from "@/lib/settlement/calculate";
import { getLedger } from "@/lib/settlement/data";
import { activeInvite } from "@/lib/settlement/remote";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatUSD } from "@/lib/settlement/format";
import type { Ledger } from "@/lib/settlement/types";
import AddMember from "./AddMember";
import CreateHousehold from "./CreateHousehold";
import DashboardTile from "./DashboardTile";
import InvitePanel from "./InvitePanel";
import styles from "./dashboard.module.css";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default function Home({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main className={styles.page}>
      <Suspense
        fallback={
          <p className={styles.meta} role="status">
            Loading…
          </p>
        }
      >
        <Dashboard searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Dashboard({ searchParams }: { searchParams: SearchParams }) {
  const { ledger: ledgerKey } = await searchParams;
  const result = await getLedger(typeof ledgerKey === "string" ? ledgerKey : undefined);

  if (result.status === "error") {
    return (
      <div className={`${styles.banner} ${styles.error}`} role="alert" data-state="load-error">
        <span className={styles.stateLabel}>Couldn&apos;t load your household</span>
        {result.message}{" "}
        {result.config ? "Check that .env.local has your Supabase URL and key, then reload." : "Reload to try again."}
      </div>
    );
  }
  // proxy.ts normally redirects first; this covers a session that expired mid-request.
  if (result.status === "signed-out") redirect("/login?next=%2F");
  if (result.status === "no-household") return <CreateHousehold email={result.email} />;

  const { ledger } = result;
  // Fixture ledgers have no roles or viewer: treat the first member as Admin, as before.
  const roleOf = (i: number) => ledger.members[i].role ?? (i === 0 ? "admin" : "member");
  const viewerIndex = ledger.members.findIndex((m) => m.id === ledger.viewerId);
  const viewerIsAdmin = viewerIndex >= 0 && roleOf(viewerIndex) === "admin";
  const invite = viewerIsAdmin && ledger.householdId ? await activeInvite(createClient, ledger.householdId) : null;
  return (
    <>
      <header className={styles.header}>
        <p className={styles.eyebrow}>Household</p>
        <h1 className={styles.title}>{ledger.householdName}</h1>
        <ul className={styles.chips} aria-label="Members">
          {ledger.members.map((m, i) => (
            <li key={m.id} className={`${styles.chip} ${m.joined === false ? styles.chipPending : ""}`}>
              {m.name}
              {m.id === ledger.viewerId && <span className={styles.chipRole}>(you)</span>}
              <span className={styles.chipRole}>
                {roleOf(i) === "admin" ? "Admin" : "Member"}
                {m.joined === false && " · not joined yet"}
              </span>
            </li>
          ))}
          <li className={styles.chip}>
            <span className={styles.chipRole}>Equal split by default</span>
          </li>
        </ul>
        {viewerIsAdmin && ledger.householdId && invite && (
          <>
            <InvitePanel householdId={ledger.householdId} initial={invite} />
            <AddMember householdId={ledger.householdId} />
          </>
        )}
      </header>

      <h2 className={styles.sectionTitle}>Your household</h2>
      <ul className={styles.grid}>
        <ExpensesTile ledger={ledger} />
        <SettlementTile ledger={ledger} />
        <DashboardTile title="Responsibilities" state="empty" label="No chores yet">
          Set up a rotating or fixed duty and this will show whose turn it is and who did it last.
        </DashboardTile>
        <DashboardTile title="Bills & subscriptions" state="empty" label="No bills yet">
          Add rent, utilities or subscriptions and the next due dates (and anything overdue) will
          show up here.
        </DashboardTile>
        <DashboardTile title="Household conventions" state="live" label="Defaults in use">
          Equal expense sharing with Admin and Member roles. Nothing to configure to get started;
          exemptions and custom roles are optional.
          {ledger.exemptions.length > 0 && (
            <>
              {" "}
              <strong>
                {ledger.exemptions.length} exemption{ledger.exemptions.length === 1 ? "" : "s"}
              </strong>{" "}
              in effect.
            </>
          )}
        </DashboardTile>
      </ul>

      <h2 className={styles.sectionTitle}>Later</h2>
      <ul className={styles.grid}>
        <DashboardTile title="Calendar" state="later">
          Bill due dates, chore turns and household events in one filterable view.
        </DashboardTile>
        <DashboardTile title="Household chat" state="later">
          A place for household talk, separate from your social group chat.
        </DashboardTile>
        <DashboardTile title="Lease & documents" state="later">
          Lease dates, landlord contacts and shared logins in one place.
        </DashboardTile>
        <DashboardTile title="Advanced settings" state="later">
          Deeper customization for households that want it.
        </DashboardTile>
      </ul>
    </>
  );
}

function ExpensesTile({ ledger }: { ledger: Ledger }) {
  const totals = computeTotals(ledger);
  const link = { href: "/settlement", linkText: "Open expenses" };

  if (totals.status === "error") {
    return (
      <DashboardTile title="Expenses" state="error" label="Couldn't calculate" {...link}>
        {totals.message}
      </DashboardTile>
    );
  }
  if (totals.status === "empty") {
    return (
      <DashboardTile title="Expenses" state="empty" label="No expenses yet" href="/settlement" linkText="Add an expense">
        Log rent, groceries or utilities and each person&apos;s share shows up here.
      </DashboardTile>
    );
  }

  const recent = [...ledger.expenses].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  return (
    <DashboardTile title="Expenses" state="live" {...link}>
      <ul className={styles.rows}>
        {recent.map((e) => (
          <li key={e.id} className={styles.row}>
            <span>
              {e.title} · {formatDate(e.date)}
            </span>
            <strong>{formatUSD(e.amountCents)}</strong>
          </li>
        ))}
      </ul>
    </DashboardTile>
  );
}

function SettlementTile({ ledger }: { ledger: Ledger }) {
  const result = calculateSettlement(ledger);
  const link = { href: "/settlement", linkText: "Open settlement summary" };

  switch (result.status) {
    case "error":
      return (
        <DashboardTile title="Settlement summary" state="error" label="Couldn't calculate" {...link}>
          {result.message}
        </DashboardTile>
      );
    case "empty":
      return (
        <DashboardTile title="Settlement summary" state="empty" label="Nothing to settle">
          Once there are shared expenses, who owes whom will show up here.
        </DashboardTile>
      );
    case "insufficient-history":
      return (
        <DashboardTile title="Settlement summary" state="warn" label="Not enough history" {...link}>
          {result.weeksCovered} week{result.weeksCovered === 1 ? "" : "s"} of expenses so far. A
          final summary needs at least {MIN_MONTHS} months.
        </DashboardTile>
      );
    case "ok": {
      const open = result.transfers.length;
      return (
        <DashboardTile title="Settlement summary" state="live" label={open === 0 ? "All square" : "Balances open"} {...link}>
          {open === 0
            ? "Nobody owes anybody right now."
            : `${open} payment${open === 1 ? "" : "s"} to settle across ${result.monthsCovered} months of expenses.`}
        </DashboardTile>
      );
    }
  }
}
