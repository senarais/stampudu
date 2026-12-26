"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { missingPublicKeys, resolveMode, type Mode } from "@/lib/config";

const STORAGE_KEY = "stampudu-mode";

type ModeContextValue = {
  mode: Mode;
  setMode: (mode: Mode) => void;
  /** ENV publik yang masih kosong untuk mode asli. */
  missing: string[];
  ready: boolean;
};

const ModeContext = createContext<ModeContextValue | null>(null);

export function ModeProvider({ children }: { children: ReactNode }) {
  const missing = useMemo(() => missingPublicKeys(), []);
  const configured = !missing.includes("NEXT_PUBLIC_ESCROW_ADDRESS");
  const [mode, setModeState] = useState<Mode>(configured ? "real" : "demo");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const param = new URLSearchParams(window.location.search).get("mode");
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(STORAGE_KEY);
    } catch {}
    const next = resolveMode({ param, stored, configured });
    setModeState(next);
    if (param) {
      try {
        window.localStorage.setItem(STORAGE_KEY, next === "demo" ? "contoh" : "asli");
      } catch {}
    }
    setReady(true);
  }, [configured]);

  const setMode = useCallback((next: Mode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next === "demo" ? "contoh" : "asli");
    } catch {}
    const url = new URL(window.location.href);
    url.searchParams.set("mode", next === "demo" ? "contoh" : "asli");
    window.history.replaceState(null, "", url);
  }, []);

  const value = useMemo(() => ({ mode, setMode, missing, ready }), [mode, setMode, missing, ready]);
  return <ModeContext.Provider value={value}>{children}</ModeContext.Provider>;
}

export function useMode() {
  const ctx = useContext(ModeContext);
  if (!ctx) throw new Error("useMode harus dipakai di dalam ModeProvider");
  return ctx;
}
