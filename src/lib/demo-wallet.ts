"use client";

import { useCallback } from "react";
import { DEMO_WALLET } from "@/lib/demo-data";
import { useStored } from "@/lib/local-store";

const KEY = "stampudu-demo-wallet";

/** Dompet contoh untuk mode contoh. Tidak ada kunci, tidak ada uang: cuma alamat karangan yang diingat browser. */
export function useDemoWallet() {
  const [stored, set] = useStored(KEY);
  const connect = useCallback(() => set("1"), [set]);
  const disconnect = useCallback(() => set(null), [set]);
  return {
    address: stored === "1" ? DEMO_WALLET : null,
    /** false sampai browser selesai membaca pilihan yang diingat. */
    loaded: stored !== undefined,
    connect,
    disconnect,
    balance: BigInt(250_000_000),
  };
}
