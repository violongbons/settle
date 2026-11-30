import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./dashboard.module.css";

/** live: real data. empty: built, nothing yet. warn/error: needs attention. */
export type TileState = "live" | "empty" | "warn" | "error";

const STATE_CLASS: Partial<Record<TileState, string>> = {
  warn: styles.warn,
  error: styles.error,
};

export default function DashboardTile({
  title,
  state,
  label,
  href,
  linkText,
  children,
}: {
  title: string;
  state: TileState;
  /** Small caps line above the body, e.g. "No bills yet". */
  label?: string;
  /** Omit when the tile has no page to link to. */
  href?: string;
  linkText?: string;
  children: ReactNode;
}) {
  return (
    <li
      className={`${styles.tile} ${STATE_CLASS[state] ?? ""}`}
      data-state={state}
      role={state === "error" ? "alert" : undefined}
    >
      <div className={styles.tileHead}>
        <h3 className={styles.tileTitle}>{title}</h3>
      </div>
      <div className={styles.tileBody}>
        {label && <span className={styles.stateLabel}>{label}</span>}
        {children}
      </div>
      {href && linkText && (
        <Link href={href} className={styles.link}>
          {linkText}
        </Link>
      )}
    </li>
  );
}
