import { computeTotals } from "@/lib/settlement/calculate";
import { formatUSD } from "@/lib/settlement/format";
import { summaryFor } from "@/lib/settlement/summary";
import type { Ledger, Transfer } from "@/lib/settlement/types";
import ResultState from "./ResultState";
import SettleAction from "./SettleAction";
import styles from "./settlement.module.css";

/** The acting user's own slice of the ledger: one headline (owed / owe / square), then who exactly. */
export default function MySummary({
  ledger,
  actingId,
  onSettle,
}: {
  ledger: Ledger;
  actingId: string;
  onSettle: (t: Transfer) => Promise<{ ok: true } | { ok: false; error: string }>;
}) {
  const summary = summaryFor(computeTotals(ledger), actingId, ledger.members);
  if (summary.status === "not-ok") {
    return <ResultState result={summary.result} householdName={ledger.householdName} />;
  }

  const { totals, lines } = summary;
  const owed = totals.netCents > 0;
  const owes = totals.netCents < 0;
  return (
    <section className={styles.card} aria-label="My summary" data-testid="my-summary">
      <h2 className={styles.h2}>Your Summary</h2>

      <p
        className={`${styles.headline} ${owed ? styles.pos : owes ? styles.neg : ""}`}
        data-testid="my-headline"
        data-direction={owed ? "owed" : owes ? "owe" : "square"}
      >
        {owed && (
          <>
            You are owed <span data-testid="my-net">{formatUSD(totals.netCents)}</span>
          </>
        )}
        {owes && (
          <>
            You owe <span data-testid="my-net">{formatUSD(-totals.netCents)}</span>
          </>
        )}
        {!owed && !owes && "You're all square"}
      </p>

      {lines.length === 0 ? (
        <div className={`${styles.state} ${styles.ok}`} role="status" data-state="all-square">
          <span className={styles.stateLabel}>All square</span>
          Nothing owed either way.
        </div>
      ) : (
        <ul className={styles.list}>
          {lines.map((l) => (
            <li key={`${l.text}-${actingId}`} className={styles.row}>
              <span className={styles.line} data-testid="my-line">
                {l.text}
              </span>
              <span
                className={`${styles.lineAmount} ${l.direction === "owed" ? styles.pos : styles.neg}`}
                data-testid="my-line-amount"
              >
                {formatUSD(l.cents)}
              </span>
              <SettleAction transfer={l.transfer} actingId={actingId} members={ledger.members} onSettle={onSettle} />
            </li>
          ))}
        </ul>
      )}

      <dl className={styles.stats}>
        <div>
          <dt>You paid</dt>
          <dd data-testid="my-paid">{formatUSD(totals.paidCents)}</dd>
        </div>
        <div>
          <dt>Your share</dt>
          <dd data-testid="my-owed">{formatUSD(totals.owedCents)}</dd>
        </div>
      </dl>
    </section>
  );
}
