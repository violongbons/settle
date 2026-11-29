"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { BillBoard } from "@/lib/bills/types";
import {
  buildEvents,
  EVENT_TYPES,
  hasAnything,
  monthGrid,
  monthLabel,
  monthOf,
  monthRange,
  shiftMonth,
  type CalEvent,
  type EventType,
} from "@/lib/calendar/events";
import { formatDay, localToday } from "@/lib/chores/rotation";
import type { ChoreBoard } from "@/lib/chores/types";
import type { Ledger } from "@/lib/settlement/types";
import { useDateOf } from "@/lib/useHydrated";
import base from "../settlement/settlement.module.css";
import styles from "./calendar.module.css";

type Part<T> = { ok: true; data: T } | { ok: false; error: string };
export type Loaded = { ledger: Part<Ledger>; chores: Part<ChoreBoard>; bills: Part<BillBoard> };

const TYPE_CLASS: Record<EventType, string> = {
  chore: styles.chore,
  bill: styles.bill,
  expense: styles.expense,
  settlement: styles.settlement,
};
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
/** Events listed in a day's cell before it says "+N more". */
const CELL_MAX = 3;

/**
 * One month of everything dated in the household (Story 9, simple version): chore turns, bill due dates,
 * expenses and settle-ups, colour-coded and filterable by type (AC1, AC5). Hover an event for its
 * detail; pick a day to see all of it (AC2). Read-only: changes happen on each feature's own page.
 */
export default function CalendarApp({ loaded, serverToday, fixture }: { loaded: Loaded; serverToday: string; fixture: boolean }) {
  const router = useRouter();
  // The server's date renders first (so the HTML matches), then this device's own calendar takes over.
  const [today, setToday] = useState(serverToday);
  const [month, setMonth] = useState(monthOf(serverToday));
  // Null until a day is picked: then it follows today.
  const [picked, setPicked] = useState<string | null>(null);
  const selected = picked ?? today;
  const [shown, setShown] = useState<Set<EventType>>(new Set(EVENT_TYPES.map((t) => t.type)));

  useEffect(() => {
    const sync = () => setToday(localToday());
    sync();
    // Other members' changes show up when this tab regains focus, like the other pages.
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      sync();
      router.refresh();
    };
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  const sources = {
    ...(loaded.ledger.ok ? { ledger: loaded.ledger.data } : {}),
    ...(loaded.chores.ok ? { chores: loaded.chores.data } : {}),
    ...(loaded.bills.ok ? { bills: loaded.bills.data } : {}),
  };
  const failures = (
    [
      ["Expenses and settle-ups", loaded.ledger],
      ["Chores", loaded.chores],
      ["Bills", loaded.bills],
    ] as const
  ).filter(([, p]) => !p.ok) as [string, { ok: false; error: string }][];

  const { from, to } = monthRange(month);
  const dateOf = useDateOf();
  const all = buildEvents(sources, from, to, today, dateOf);
  const events = all.filter((e) => shown.has(e.type));
  const byDay = new Map<string, CalEvent[]>();
  for (const e of events) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e]);
  const countOf = (t: EventType) => all.filter((e) => e.type === t).length;
  const daySelected = monthOf(selected) === month ? selected : null;
  const dayEvents = daySelected ? (byDay.get(daySelected) ?? []) : [];

  const toggle = (t: EventType) =>
    setShown((s) => {
      const next = new Set(s);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });
  const go = (m: string) => {
    setMonth(m);
    setPicked(m === monthOf(today) ? null : `${m}-01`);
  };

  return (
    <>
      <p className={base.sub}>
        {loaded.ledger.ok ? loaded.ledger.data.householdName : loaded.chores.ok ? loaded.chores.data.householdName : ""}
        {fixture ? " · sample data for testing" : ""}
      </p>

      {failures.map(([what, p]) => (
        <div key={what} className={`${base.state} ${base.error} ${styles.gap}`} role="alert" data-state="source-error">
          <span className={base.stateLabel}>{what} couldn&apos;t load</span>
          {p.error} The rest of the calendar still shows; reload to try again.
        </div>
      ))}

      {!hasAnything(sources) ? (
        failures.length < 3 && (
          <div className={base.state} role="status" data-state="no-events">
            <span className={base.stateLabel}>Nothing on the calendar yet</span>
            Bill due dates, chore turns, expenses and settle-ups show up here on their own once you add
            them. Start with <Link href="/bills">a bill</Link>, <Link href="/responsibilities">a chore</Link>{" "}
            or <Link href="/settlement">an expense</Link>.
          </div>
        )
      ) : (
        <>
          <fieldset className={styles.filters}>
            <legend className={base.note}>Show</legend>
            {EVENT_TYPES.map((t) => (
              <label key={t.type} className={styles.filter}>
                <input type="checkbox" checked={shown.has(t.type)} onChange={() => toggle(t.type)} />
                <span className={`${styles.dot} ${TYPE_CLASS[t.type]}`} aria-hidden="true" />
                {t.label} <span className={base.note}>({countOf(t.type)})</span>
              </label>
            ))}
          </fieldset>

          <div className={styles.nav}>
            <button type="button" className={base.btn} onClick={() => go(shiftMonth(month, -1))} aria-label="Previous month">
              ←
            </button>
            <h2 className={styles.month} aria-live="polite">
              {monthLabel(month)}
            </h2>
            <button type="button" className={base.btn} onClick={() => go(shiftMonth(month, 1))} aria-label="Next month">
              →
            </button>
            {month !== monthOf(today) && (
              <button type="button" className={base.btn} onClick={() => go(monthOf(today))}>
                Today
              </button>
            )}
          </div>

          {shown.size === 0 ? (
            <div className={base.state} role="status" data-state="all-hidden">
              <span className={base.stateLabel}>Everything is hidden</span>
              Turn on at least one type above to see it on the calendar.
            </div>
          ) : (
            <div className={styles.grid} role="grid" aria-label={monthLabel(month)}>
              <div role="row" className={styles.row}>
                {WEEKDAYS.map((d) => (
                  <div key={d} role="columnheader" className={styles.dow}>
                    {d}
                  </div>
                ))}
              </div>
              {weeks(monthGrid(month)).map((week, i) => (
                <div key={i} role="row" className={styles.row}>
                  {week.map((day, j) =>
                    day === null ? (
                      <div key={`blank-${j}`} role="gridcell" className={`${styles.cell} ${styles.blank}`} />
                    ) : (
                      <DayCell
                        key={day}
                        day={day}
                        events={byDay.get(day) ?? []}
                        today={day === today}
                        selected={day === daySelected}
                        onSelect={() => setPicked(day)}
                      />
                    ),
                  )}
                </div>
              ))}
            </div>
          )}

          {daySelected && shown.size > 0 && (
            <section className={`${base.card} ${styles.day}`} aria-label={`Events on ${formatDay(daySelected)}`} data-testid="day-panel">
              <h2 className={base.h2}>
                {formatDay(daySelected)}
                {daySelected === today ? " (today)" : ""}
              </h2>
              {dayEvents.length === 0 ? (
                <p className={base.note}>Nothing on this day{shown.size < EVENT_TYPES.length ? " among the types shown" : ""}.</p>
              ) : (
                <ul className={base.list}>
                  {dayEvents.map((e) => {
                    const type = EVENT_TYPES.find((t) => t.type === e.type)!;
                    return (
                      <li key={e.id} className={base.row} data-type={e.type}>
                        <span className={styles.dayEvent}>
                          <span className={`${styles.dot} ${TYPE_CLASS[e.type]}`} aria-hidden="true" />
                          <span>
                            <strong className={e.tone === "overdue" ? base.neg : undefined}>{e.title}</strong>
                            <br />
                            <span className={base.note}>
                              {type.label.replace(/s$/, "")} · {e.detail}
                            </span>
                          </span>
                        </span>
                        <Link href={type.href} className={styles.open}>
                          Open
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          )}
          <p className={base.note}>
            Future chore turns and bill due dates are projected from each one&apos;s current schedule. To
            change anything, open it on its own page.
          </p>
        </>
      )}
    </>
  );
}

function weeks(days: (string | null)[]): (string | null)[][] {
  const padded = [...days, ...Array((7 - (days.length % 7)) % 7).fill(null)];
  return Array.from({ length: padded.length / 7 }, (_, i) => padded.slice(i * 7, i * 7 + 7));
}

function DayCell({
  day,
  events,
  today,
  selected,
  onSelect,
}: {
  day: string;
  events: CalEvent[];
  today: boolean;
  selected: boolean;
  onSelect: () => void;
}) {
  const label = `${formatDay(day)}${today ? ", today" : ""}: ${events.length === 0 ? "nothing" : `${events.length} event${events.length === 1 ? "" : "s"}`}`;
  return (
    <div role="gridcell" className={`${styles.cell} ${today ? styles.today : ""} ${selected ? styles.selected : ""}`} aria-selected={selected}>
      <button type="button" className={styles.cellButton} onClick={onSelect} aria-label={label}>
        <span className={styles.dayNum}>{Number(day.slice(8))}</span>
        {/* Narrow screens: a dot per event. Wider: the first few titles. */}
        <span className={styles.dots} aria-hidden="true">
          {events.map((e) => (
            <span key={e.id} className={`${styles.dot} ${TYPE_CLASS[e.type]} ${e.tone === "overdue" ? styles.dotOverdue : ""}`} />
          ))}
        </span>
        <span className={styles.lines} aria-hidden="true">
          {events.slice(0, CELL_MAX).map((e) => (
            <span
              key={e.id}
              className={`${styles.line} ${e.tone === "overdue" ? styles.lineOverdue : ""} ${e.tone === "done" ? styles.lineDone : ""}`}
              title={`${e.title}: ${e.detail}`}
            >
              <span className={`${styles.dot} ${TYPE_CLASS[e.type]}`} />
              {e.title}
            </span>
          ))}
          {events.length > CELL_MAX && <span className={styles.more}>+{events.length - CELL_MAX} more</span>}
        </span>
      </button>
    </div>
  );
}
