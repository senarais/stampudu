"use client";

import { useMode } from "@/lib/mode";
import { WalletPanel } from "@/components/app/wallet-panel";
import { AgentPanel } from "@/components/app/agent-panel";
import { MandatePanel } from "@/components/app/mandate-panel";
import { WaitingPanel } from "@/components/app/waiting-panel";
import { ReleasePanel } from "@/components/app/release-panel";

/** The app page layout. Each feature fills in one section. */
export function Dashboard() {
  const { mode } = useMode();
  return (
    <div>
      <h1 className="font-wide text-4xl font-extrabold tracking-tight">Agent payments</h1>
      <p className="mt-2 text-ink-soft">
        {mode === "demo" ? "You are looking at demo data." : "Live mode, Base Sepolia testnet."}
      </p>
      <div className="mt-8">
        <WalletPanel />
      </div>
      <div className="mt-6">
        <MandatePanel />
      </div>
      <div className="mt-6">
        <WaitingPanel />
      </div>
      <div className="mt-6">
        <ReleasePanel />
      </div>
      <div className="mt-6">
        <AgentPanel />
      </div>
    </div>
  );
}
