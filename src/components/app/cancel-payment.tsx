"use client";

import { useCallback, useState } from "react";
import { Loader2, Undo2, X } from "lucide-react";
import type { Address } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { RippleButton } from "@/components/ui/ripple-button";
import { friendly } from "@/components/app/mandate-panel";
import { cancelRevertMessage } from "@/lib/cancel-errors";
import { readConfig } from "@/lib/config";
import { escrowAbi } from "@/lib/escrow-abi";
import { announcePaymentsChanged } from "@/lib/mcp-call";
import { cn } from "@/lib/utils";

/** Pesan gagal batal dari kontrak, dalam bahasa sehari-hari. */
export const cancelErrorMessage = (e: unknown): string => cancelRevertMessage(e) ?? friendly(e);

/**
 * Membatalkan satu pembayaran yang masih ditahan.
 * - Mode asli: MetaMask pemilik memanggil cancel(paymentId) di kontrak. Uang langsung kembali ke dompetnya,
 *   dan sisa batas izin bertambah lagi. Server dan agent tidak ikut campur.
 * - Mode contoh: server contoh menandai pembayarannya dibatalkan, tanpa uang sungguhan.
 * Hasilnya null kalau berhasil, atau pesan gagal.
 */
export function useCancelPayment({ demo, token }: { demo: boolean; token?: string | null }) {
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const { writeContractAsync } = useWriteContract();
  const { escrowAddress } = readConfig();

  return useCallback(
    async (id: string): Promise<string | null> => {
      if (demo) {
        if (!token) return "Token agent contoh belum ada.";
        try {
          const res = await fetch("/api/demo/cancel", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ id }),
          });
          if (!res.ok) {
            const b = (await res.json().catch(() => null)) as { message?: string } | null;
            return b?.message ?? "Pembatalan contoh gagal.";
          }
        } catch {
          return "Server tidak bisa dihubungi.";
        }
        announcePaymentsChanged();
        return null;
      }
      if (!escrowAddress || !publicClient) return "Alamat kontrak (NEXT_PUBLIC_ESCROW_ADDRESS) belum diisi.";
      if (!/^\d{1,78}$/.test(id)) return "Nomor pembayaran tidak dikenal.";
      try {
        const hash = await writeContractAsync({
          address: escrowAddress as Address,
          abi: escrowAbi,
          functionName: "cancel",
          args: [BigInt(id)],
          chainId: baseSepolia.id,
        });
        const r = await publicClient.waitForTransactionReceipt({ hash });
        if (r.status !== "success") return "Transaksi pembatalan gagal di jaringan.";
      } catch (e) {
        return cancelErrorMessage(e);
      }
      announcePaymentsChanged();
      return null;
    },
    [demo, token, escrowAddress, publicClient, writeContractAsync],
  );
}

/**
 * Tombol batal dengan satu langkah konfirmasi, supaya tidak terpencet tanpa sengaja.
 * Tombol "Ya, batalkan" memakai Ripple Button dari Magic UI.
 */
export function CancelControl({
  amountLabel,
  recipientLabel,
  onCancel,
  compact,
  className,
}: {
  amountLabel: string;
  recipientLabel: string;
  onCancel: () => Promise<string | null>;
  compact?: boolean;
  className?: string;
}) {
  const [stage, setStage] = useState<"idle" | "confirm" | "busy">("idle");
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setStage("busy");
    setError(null);
    const err = await onCancel();
    if (err) {
      setError(err);
      setStage("confirm");
    } else {
      setStage("idle");
    }
  };

  if (stage === "idle") {
    return (
      <div className={className}>
        <Button
          variant="danger"
          size={compact ? "sm" : undefined}
          className={cn(!compact && "w-full")}
          onClick={() => setStage("confirm")}
          data-testid="cancel-button"
        >
          <Undo2 size={14} /> Batalkan pembayaran
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn("rounded-[var(--radius-btn)] border border-red bg-red-soft p-3", className)}
      data-testid="cancel-confirm"
      role="group"
      aria-label="Konfirmasi batalkan pembayaran"
    >
      <p className="text-sm">
        Batalkan <span className="font-semibold">{amountLabel} USDC</span> ke {recipientLabel}? Uangnya kembali ke
        dompetmu dan tidak sampai ke penerima.
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <RippleButton
          rippleColor="#ffffff"
          onClick={confirm}
          disabled={stage === "busy"}
          data-testid="cancel-yes"
          className="h-8 px-3"
        >
          {stage === "busy" ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />}
          {stage === "busy" ? "Membatalkan…" : "Ya, batalkan"}
        </RippleButton>
        <Button size="sm" variant="secondary" onClick={() => setStage("idle")} disabled={stage === "busy"} data-testid="cancel-no">
          <X size={14} /> Jangan
        </Button>
      </div>
      {error && (
        <p className="mt-2 text-sm text-red" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
