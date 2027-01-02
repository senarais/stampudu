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

/** A cancel failure from the contract, in plain words. */
export const cancelErrorMessage = (e: unknown): string => cancelRevertMessage(e) ?? friendly(e);

/**
 * Cancels one payment that is still held.
 * - Live mode: the owner's MetaMask calls cancel(paymentId) on the contract. The money goes straight back to the wallet,
 *   and the mandate's remaining limit goes back up. The server and the agent take no part.
 * - Demo mode: the demo server marks the payment cancelled, with no real money.
 * Returns null on success, or a failure message.
 */
export function useCancelPayment({ demo, token }: { demo: boolean; token?: string | null }) {
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const { writeContractAsync } = useWriteContract();
  const { escrowAddress } = readConfig();

  return useCallback(
    async (id: string): Promise<string | null> => {
      if (demo) {
        if (!token) return "There is no demo agent token yet.";
        try {
          const res = await fetch("/api/demo/cancel", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ id }),
          });
          if (!res.ok) {
            const b = (await res.json().catch(() => null)) as { message?: string } | null;
            return b?.message ?? "The demo cancel failed.";
          }
        } catch {
          return "The server can't be reached.";
        }
        announcePaymentsChanged();
        return null;
      }
      if (!escrowAddress || !publicClient) return "The contract address (NEXT_PUBLIC_ESCROW_ADDRESS) is not set.";
      if (!/^\d{1,78}$/.test(id)) return "Unknown payment number.";
      try {
        const hash = await writeContractAsync({
          address: escrowAddress as Address,
          abi: escrowAbi,
          functionName: "cancel",
          args: [BigInt(id)],
          chainId: baseSepolia.id,
        });
        const r = await publicClient.waitForTransactionReceipt({ hash });
        if (r.status !== "success") return "The cancel transaction failed on the network.";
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
 * A cancel button with one confirmation step, so it isn't pressed by accident.
 * The "Yes, cancel" button uses Ripple Button from Magic UI.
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
          <Undo2 size={14} /> Cancel payment
        </Button>
      </div>
    );
  }

  return (
    <div
      className={cn("rounded-[var(--radius-btn)] border border-red bg-red-soft p-3", className)}
      data-testid="cancel-confirm"
      role="group"
      aria-label="Confirm payment cancel"
    >
      <p className="text-sm">
        Cancel <span className="font-semibold">{amountLabel} USDC</span> to {recipientLabel}? The money goes back to
        your wallet and never reaches the recipient.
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
          {stage === "busy" ? "Cancelling…" : "Yes, cancel"}
        </RippleButton>
        <Button size="sm" variant="secondary" onClick={() => setStage("idle")} disabled={stage === "busy"} data-testid="cancel-no">
          <X size={14} /> Keep it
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
