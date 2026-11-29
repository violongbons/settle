import { useSyncExternalStore } from "react";
import { localDate } from "./calendar/events";

const noSubscribe = () => () => {};

/** False on the server and during hydration, true after: for values that depend on this device (its time zone). */
export function useHydrated(): boolean {
  return useSyncExternalStore(noSubscribe, () => true, () => false);
}

/**
 * Turns an ISO timestamp into a YYYY-MM-DD date. The server's HTML uses the UTC date (it can't know the
 * device's time zone); after hydration it's the date on this device's calendar, so the HTML still matches.
 */
export function useDateOf(): (timestamp: string) => string {
  return useHydrated() ? localDate : (ts) => ts.slice(0, 10);
}
