"use client";

import { useMode } from "@/lib/mode";
import { WalletPanel } from "@/components/app/wallet-panel";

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
      <div className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-8 text-ink-soft" data-testid="dashboard-empty">
        Izin untuk agent dan daftar pembayaran akan muncul di sini.
      </div>
    </div>
  );
}
