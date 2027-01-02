"use client";

import { useEffect, useState } from "react";

/** Waktu sekarang (ms) yang diperbarui tiap `intervalMs`. Null sebelum halaman jalan di browser. */
export function useNow(intervalMs = 1000): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
