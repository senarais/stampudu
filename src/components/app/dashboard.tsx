"use client";

import { useMode } from "@/lib/mode";
import { WalletPanel } from "@/components/app/wallet-panel";
import { AgentPanel } from "@/components/app/agent-panel";
import { MandatePanel } from "@/components/app/mandate-panel";
import { WaitingPanel } from "@/components/app/waiting-panel";
import { ReleasePanel } from "@/components/app/release-panel";

/** Kerangka halaman aplikasi. Fitur-fitur dari Checklist mengisi bagian ini satu per satu. */
export function Dashboard() {
  const { mode } = useMode();
  return (
    <div>
      <h1 className="font-wide text-4xl font-extrabold tracking-tight">Pembayaran agent</h1>
      <p className="mt-2 text-ink-soft">
        {mode === "demo" ? "Kamu sedang melihat data contoh." : "Mode asli, Base Sepolia testnet."}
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
