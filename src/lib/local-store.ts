"use client";

import { useCallback, useSyncExternalStore } from "react";

const EVENT = "stampudu:local-store";

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Simpan atau hapus satu nilai di localStorage lalu kabari semua bagian halaman yang memakainya. */
export function writeStored(key: string, value: string | null) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
  window.dispatchEvent(new CustomEvent(EVENT, { detail: key }));
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}

/**
 * Nilai localStorage yang ikut berubah di semua komponen. `undefined` selama render di server
 * (belum tahu isinya), `null` kalau kosong.
 */
export function useStored(key: string): [string | null | undefined, (v: string | null) => void] {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => undefined,
  );
  const set = useCallback((v: string | null) => writeStored(key, v), [key]);
  return [value, set];
}
