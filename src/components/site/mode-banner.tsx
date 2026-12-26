"use client";

import { useMode } from "@/lib/mode";

/** Label "mode contoh" yang selalu terlihat, plus tombol pindah mode. */
export function ModeBanner() {
  const { mode, setMode, missing, ready } = useMode();
  if (!ready) return <div className="h-9" />;

  if (mode === "demo") {
    return (
      <div className="border-b border-line bg-blue-soft text-ink" role="status" data-testid="mode-banner">
        <div className="mx-auto flex min-h-9 max-w-[1120px] flex-wrap items-center gap-x-3 gap-y-1 px-5 py-1.5 text-[13px] md:px-8">
          <span className="rounded-full bg-blue px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-white">
            Mode contoh
          </span>
          <span className="text-ink-soft"><span className="hidden sm:inline">Semua data di sini buatan. Tidak ada dompet atau uang sungguhan yang dipakai.</span><span className="sm:hidden">Data buatan, tanpa uang sungguhan.</span></span>
          <button className="ml-auto whitespace-nowrap font-medium text-blue underline-offset-4 hover:underline" onClick={() => setMode("real")}>
            Pindah ke mode asli
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="border-b border-line bg-surface" data-testid="mode-banner">
      <div className="mx-auto flex min-h-9 max-w-[1120px] flex-wrap items-center gap-x-3 gap-y-1 px-5 py-1.5 text-[13px] md:px-8">
        <span className="font-medium">Mode asli</span>
        <span className="text-ink-soft">
          {missing.length
            ? `Beberapa fitur menunggu pengaturan server (${missing.join(", ")}).`
            : "Tersambung ke Base Sepolia testnet."}
        </span>
        <button className="ml-auto whitespace-nowrap font-medium text-blue underline-offset-4 hover:underline" onClick={() => setMode("demo")}>
          Buka mode contoh
        </button>
      </div>
    </div>
  );
}
