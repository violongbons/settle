import { MIN_MONTHS } from "@/lib/settlement/calculate";
import type { SettlementResult } from "@/lib/settlement/types";
import styles from "./settlement.module.css";

/** Empty / warning / error states of the settlement result. Renders nothing for "ok". */
export default function ResultState({
  result,
  householdName,
}: {
  result: SettlementResult;
  householdName: string;
}) {
  if (result.status === "empty") {
    return (
      <div className={styles.state} role="status" data-state="empty">
        <span className={styles.stateLabel}>Nothing to settle</span>
        No shared expenses yet. Add an expense to start splitting costs, then come back for a
        settlement summary.
      </div>
    );
  }
  if (result.status === "insufficient-history") {
    return (
      <div className={`${styles.state} ${styles.warn}`} role="status" data-state="insufficient-history">
        <span className={styles.stateLabel}>Not enough history</span>
        {householdName} only has {result.weeksCovered} week{result.weeksCovered === 1 ? "" : "s"} of
        shared expenses. A settlement summary needs at least {MIN_MONTHS} months to be trustworthy —
        balances shown now would be a rough guess, not a final number.
      </div>
    );
  }
  if (result.status === "error") {
    return (
      <div className={`${styles.state} ${styles.error}`} role="alert" data-state="error">
        <span className={styles.stateLabel}>Couldn&apos;t calculate</span>
        {result.message}
      </div>
    );
  }
  return null;
}
