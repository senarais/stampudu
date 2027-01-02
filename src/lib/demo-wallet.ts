"use client";

import { useCallback, useEffect, useState } from "react";
import { DEMO_WALLET } from "@/lib/demo-data";

const KEY = "stampudu-demo-wallet";

/** Dompet contoh untuk mode contoh. Tidak ada kunci, tidak ada uang: cuma alamat karangan yang diingat browser. */
export function useDemoWallet() {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "1") setAddress(DEMO_WALLET);
    } catch {}
  }, []);
  const connect = useCallback(() => {
    setAddress(DEMO_WALLET);
    try {
      localStorage.setItem(KEY, "1");
    } catch {}
  }, []);
  const disconnect = useCallback(() => {
    setAddress(null);
    try {
      localStorage.removeItem(KEY);
    } catch {}
  }, []);
  return { address, connect, disconnect, balance: BigInt(250_000_000) };
}
