"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import type { Ledger } from "./types";

// Browser-only stand-in for the Supabase ledger. Every storage access is wrapped:
// if localStorage is blocked or full, the ledger keeps working in memory and
// `storageError` explains that changes won't survive a reload.

type Store = {
  subscribe: (cb: () => void) => () => void;
  getLedger: () => Ledger;
  getError: () => string | null;
  write: (ledger: Ledger) => void;
  reset: () => void;
};

const stores = new Map<string, Store>();

function isLedger(x: unknown): x is Ledger {
  const l = x as Ledger;
  return !!l && Array.isArray(l.members) && Array.isArray(l.expenses) && Array.isArray(l.exemptions);
}

function createStore(key: string, seed: Ledger): Store {
  const listeners = new Set<() => void>();
  let memory: Ledger | null = null; // used when storage can't be written
  let error: string | null = null;
  let cachedRaw: string | null = null;
  let cachedLedger: Ledger = seed;

  const notify = () => listeners.forEach((l) => l());

  return {
    subscribe(cb) {
      listeners.add(cb);
      const onStorage = (e: StorageEvent) => {
        if (e.key === key) cb();
      };
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", onStorage);
      };
    },
    getLedger() {
      if (memory) return memory;
      let raw: string | null = null;
      try {
        raw = window.localStorage.getItem(key);
      } catch {
        error = "This browser is blocking local storage, so changes will be lost on reload.";
        return cachedLedger;
      }
      if (raw === cachedRaw) return cachedLedger;
      cachedRaw = raw;
      if (raw === null) {
        cachedLedger = seed;
        return cachedLedger;
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (!isLedger(parsed)) throw new Error("bad shape");
        cachedLedger = parsed;
      } catch {
        cachedLedger = seed;
        error = "Saved expenses on this device couldn't be read, so the sample data is shown instead.";
      }
      return cachedLedger;
    },
    getError: () => error,
    write(ledger) {
      try {
        window.localStorage.setItem(key, JSON.stringify(ledger));
        memory = null;
        error = null;
      } catch {
        memory = ledger;
        error = "Couldn't save to this browser's storage. Your change is kept for now but will be lost on reload.";
      }
      notify();
    },
    reset() {
      try {
        window.localStorage.removeItem(key);
      } catch {
        /* nothing stored that we could remove */
      }
      memory = null;
      error = null;
      cachedRaw = null;
      cachedLedger = seed;
      notify();
    },
  };
}

export function useLocalLedger(fixtureKey: string, seed: Ledger) {
  const key = `settle:ledger:${fixtureKey}`;
  const store = useMemo(() => {
    let s = stores.get(key);
    if (!s) {
      s = createStore(key, seed);
      stores.set(key, s);
    }
    return s;
  }, [key, seed]);

  const ledger = useSyncExternalStore(store.subscribe, store.getLedger, () => seed);
  const storageError = useSyncExternalStore(store.subscribe, store.getError, () => null);
  const save = useCallback((next: Ledger) => store.write(next), [store]);
  const resetSample = useCallback(() => store.reset(), [store]);
  return { ledger, storageError, save, resetSample };
}
