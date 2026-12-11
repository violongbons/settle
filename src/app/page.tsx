import { Suspense } from "react";
import { configHint } from "@/lib/supabase/env";
import { redirect } from "next/navigation";
import Link from "next/link";
import { calculateSettlement, computeTotals, MIN_MONTHS } from "@/lib/settlement/calculate";
import { getBillBoard, type BillSource } from "@/lib/bills/data";
import { billStatus, reminderActive, statusText } from "@/lib/bills/schedule";
import { getChoreBoard, type BoardSource } from "@/lib/chores/data";
import { assigneeOf, checkChore, dueStatus, formatDay } from "@/lib/chores/rotation";
import { getLedger } from "@/lib/settlement/data";
import { activeInvite } from "@/lib/settlement/remote";
import { createClient } from "@/lib/supabase/server";
import { formatDate, formatUSD } from "@/lib/settlement/format";
import type { Ledger } from "@/lib/settlement/types";
import AddMember from "./AddMember";
import CreateHousehold from "./CreateHousehold";
import DeviceCodePanel from "./DeviceCodePanel";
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
  const { ledger: ledgerKey, chores: choresKey, bills: billsKey } = await searchParams;
  const [result, chores, bills] = await Promise.all([
    getLedger(typeof ledgerKey === "string" ? ledgerKey : undefined),
    getChoreBoard(typeof choresKey === "string" ? choresKey : undefined),
    getBillBoard(typeof billsKey === "string" ? billsKey : undefined),
  ]);

  if (result.status === "error") {
    return (
      <div className={`${styles.banner} ${styles.error}`} role="alert" data-state="load-error">
        <span className={styles.stateLabel}>Couldn&apos;t load your household</span>
        {result.message}{" "}
        {result.config ? configHint() : "Reload to try again."}
      </div>
    );
  }
  // proxy.ts normally redirects first; this covers a session that expired mid-request.
  if (result.status === "signed-out") redirect("/login?next=%2F");
  if (result.status === "no-household") {
    return result.anonymous ? <NoHouseholdOnDevice /> : <CreateHousehold email={result.email} />;
  }

  const { ledger } = result;
  // Fixture ledgers have no roles or viewer: treat the first member as Admin, as before.
  const roleOf = (i: number) => ledger.members[i].role ?? (i === 0 ? "admin" : "member");
  const viewerIndex = ledger.members.findIndex((m) => m.id === ledger.viewerId);
  const viewerIsAdmin = viewerIndex >= 0 && roleOf(viewerIndex) === "admin";
  const invite = viewerIsAdmin && ledger.householdId ? await activeInvite(createClient, ledger.householdId) : null;
  return (
    <>
      <header className={styles.header}>
        <h1 className={styles.title}>Settle</h1>
        <p className={styles.eyebrow}>Household</p>
        <h2 className={styles.householdName}>{ledger.householdName}</h2>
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
        {viewerIsAdmin && ledger.householdId && invite ? (
          // Collapsed so the invite tools don't crowd the dashboard; open while the Admin is still alone.
          <details className={styles.manage} open={ledger.members.length === 1} data-state="manage-roommates">
            <summary className={styles.manageSummary}>Invite &amp; Manage Roommates</summary>
            <div className={styles.manageBody}>
              <InvitePanel householdId={ledger.householdId} initial={invite} />
              <AddMember householdId={ledger.householdId} />
              {result.source === "supabase" && ledger.viewerId && (
                <DeviceCodePanel
                  forSelf={result.anonymous ? { id: ledger.viewerId } : null}
                  others={ledger.members.filter((m) => m.joined && m.id !== ledger.viewerId)}
                />
              )}
            </div>
          </details>
        ) : (
          result.source === "supabase" &&
          ledger.viewerId && (
            <DeviceCodePanel
              forSelf={result.anonymous ? { id: ledger.viewerId } : null}
              others={viewerIsAdmin ? ledger.members.filter((m) => m.joined && m.id !== ledger.viewerId) : []}
            />
          )
        )}
      </header>

      <TurnBanner chores={chores} />
      <BillBanner bills={bills} />

      <h2 className={styles.sectionTitle}>Your Household</h2>
      <ul className={styles.grid}>
        <ExpensesTile ledger={ledger} />
        <SettlementTile ledger={ledger} />
        <ResponsibilitiesTile chores={chores} />
        <BillsTile bills={bills} />
        <DashboardTile title="Calendar" state="live" href="/calendar" linkText="Open calendar">
          Bill due dates, chore turns, expenses and settle-ups by month, colour-coded and filterable.
        </DashboardTile>
        <DashboardTile title="Notes & Documents" state="live" href="/documents" linkText="Open notes & documents">
          Lease dates, contacts and house rules as shared notes, plus PDFs like the lease itself.
        </DashboardTile>
      </ul>
    </>
  );
}

/**
 * Signed in without an email (0012) but in no household: they left, or their member moved to another
 * device. They can't create a household without an email, so point them at a code instead.
 */
function NoHouseholdOnDevice() {
  return (
    <section className={styles.onboard} data-state="no-household-anonymous">
      <p className={styles.eyebrow}>Welcome to Settle</p>
      <h1 className={styles.title}>This Device Isn&apos;t in a Household</h1>
      <p className={styles.meta}>
        If you moved to a new device, this one was signed out of the household. To join again, get an
        invite code or a new device code from your household.
      </p>
      <p>
        <Link href="/join" className={styles.link}>
          Enter a code
        </Link>
      </p>
      <p className={styles.meta}>
        Setting up your own household needs an email: sign out (top right), then sign in with your email.
      </p>
    </section>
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
        <DashboardTile title="Settlement Summary" state="error" label="Couldn't calculate" {...link}>
          {result.message}
        </DashboardTile>
      );
    case "empty":
      return (
        <DashboardTile title="Settlement Summary" state="empty" label="Nothing to settle">
          Once there are shared expenses, who owes whom will show up here.
        </DashboardTile>
      );
    case "insufficient-history":
      return (
        <DashboardTile title="Settlement Summary" state="warn" label="Not enough history" {...link}>
          {result.weeksCovered} week{result.weeksCovered === 1 ? "" : "s"} of expenses so far. A
          final summary needs at least {MIN_MONTHS} months.
        </DashboardTile>
      );
    case "ok": {
      const open = result.transfers.length;
      return (
        <DashboardTile title="Settlement Summary" state="live" label={open === 0 ? "All square" : "Balances open"} {...link}>
          {open === 0
            ? "Nobody owes anybody right now."
            : `${open} payment${open === 1 ? "" : "s"} to settle across ${result.monthsCovered} months of expenses.`}
        </DashboardTile>
      );
    }
  }
}

/** Unread "It's your turn" notifications (Story 7, AC2). In-app only for now. */
function TurnBanner({ chores }: { chores: BoardSource }) {
  if (chores.status !== "ok") return null;
  const turns = chores.board.notifications.filter((n) => !n.read && n.kind === "your_turn");
  if (turns.length === 0) return null;
  return (
    <div className={`${styles.banner} ${styles.warn}`} role="status" data-state="your-turn">
      <span className={styles.stateLabel}>It&apos;s your turn</span>
      {turns.map((n) => n.body).join(" ")}{" "}
      <Link href="/responsibilities" className={styles.link}>
        Open responsibilities
      </Link>
    </div>
  );
}

function ResponsibilitiesTile({ chores }: { chores: BoardSource }) {
  const link = { href: "/responsibilities", linkText: "Open responsibilities" };

  if (chores.status === "error") {
    return (
      <DashboardTile title="Responsibilities" state="error" label="Couldn't load chores" {...link}>
        {chores.message}
      </DashboardTile>
    );
  }
  if (chores.status !== "ok" || chores.board.chores.length === 0) {
    return (
      <DashboardTile title="Responsibilities" state="empty" label="No chores yet" href="/responsibilities" linkText="Add a chore">
        Set up a rotating or fixed duty and this will show whose turn it is and who did it last.
      </DashboardTile>
    );
  }

  const { board } = chores;
  const { today } = chores;
  const name = (id: string) => (id === board.viewerId ? "You" : board.members.find((m) => m.id === id)?.name ?? "Unknown");
  // Soonest first; anything with bad data is left to the Responsibilities page to explain.
  const shown = board.chores
    .filter((c) => checkChore(board, c).ok)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
    .slice(0, 3);
  const overdue = board.chores.some((c) => checkChore(board, c).ok && dueStatus(c, today) === "overdue");
  return (
    <DashboardTile title="Responsibilities" state={overdue ? "warn" : "live"} label={overdue ? "Something's overdue" : undefined} {...link}>
      <ul className={styles.rows}>
        {shown.map((c) => (
          <li key={c.id} className={styles.row}>
            <span>
              {c.title} · {name(assigneeOf(c))}
            </span>
            <strong>{dueStatus(c, today) === "overdue" ? "Overdue" : formatDay(c.dueDate)}</strong>
          </li>
        ))}
      </ul>
    </DashboardTile>
  );
}

/** Bills the viewer pays that are inside their reminder window (Story 6, AC3). In-app only for now. */
function BillBanner({ bills }: { bills: BillSource }) {
  if (bills.status !== "ok") return null;
  const { board, today } = bills;
  // Fixtures have no viewer: the first member stands in, as on the Bills page.
  const viewer = board.viewerId ?? board.members[0]?.id;
  const due = board.bills.filter((b) => reminderActive(b, viewer, today));
  if (due.length === 0) return null;
  return (
    <div className={`${styles.banner} ${styles.warn}`} role="status" data-state="bill-reminder">
      <span className={styles.stateLabel}>Bills to pay</span>
      {due.map((b) => `${b.title} (${formatUSD(b.amountCents)}): ${statusText(b, today).toLowerCase()}.`).join(" ")}{" "}
      <Link href="/bills" className={styles.link}>
        Open bills
      </Link>
    </div>
  );
}

function BillsTile({ bills }: { bills: BillSource }) {
  const link = { href: "/bills", linkText: "Open bills" };

  if (bills.status === "error") {
    return (
      <DashboardTile title="Bills & Subscriptions" state="error" label="Couldn't load bills" {...link}>
        {bills.message}
      </DashboardTile>
    );
  }
  const open = bills.status === "ok" ? bills.board.bills.filter((b) => !b.paidOn) : [];
  if (bills.status !== "ok" || open.length === 0) {
    return (
      <DashboardTile title="Bills & Subscriptions" state="empty" label="No bills yet" href="/bills" linkText="Add a bill">
        Add rent, utilities or subscriptions and the next due dates (and anything overdue) will
        show up here.
      </DashboardTile>
    );
  }

  const { today } = bills;
  const shown = [...open].sort((a, b) => a.dueDate.localeCompare(b.dueDate)).slice(0, 3);
  const overdue = open.some((b) => billStatus(b, today) === "overdue");
  return (
    <DashboardTile title="Bills & Subscriptions" state={overdue ? "warn" : "live"} label={overdue ? "Something's overdue" : undefined} {...link}>
      <ul className={styles.rows}>
        {shown.map((b) => (
          <li key={b.id} className={styles.row}>
            <span>
              {b.title} · {statusText(b, today)}
            </span>
            <strong>{formatUSD(b.amountCents)}</strong>
          </li>
        ))}
      </ul>
    </DashboardTile>
  );
}
