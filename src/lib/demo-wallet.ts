"use client";

import { useCallback } from "react";
import { DEMO_WALLET } from "@/lib/demo-data";
import { useStored } from "@/lib/local-store";

const KEY = "stampudu-demo-wallet";

/** Demo wallet for demo mode. No key, no money: just a made-up address the browser remembers. */
export function useDemoWallet() {
  const [stored, set] = useStored(KEY);
  const connect = useCallback(() => set("1"), [set]);
  const disconnect = useCallback(() => set(null), [set]);
  return {
    address: stored === "1" ? DEMO_WALLET : null,
    /** false until the browser has read the remembered choice. */
    loaded: stored !== undefined,
    connect,
    disconnect,
    balance: BigInt(250_000_000),
  };
}
