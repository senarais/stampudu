"use client";

import { AnimatedCircularProgressBar } from "@/components/ui/animated-circular-progress-bar";
import { Status, type PaymentStatus } from "@/components/ui/status";
import { Button } from "@/components/ui/button";
import { formatDuration, formatUsdc, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

export type StampProps = {
  amount: bigint;
  recipientName: string;
  recipient: string;
  agent: string;
  memo?: string;
  createdAt: number;
  releaseAt: number;
  status: PaymentStatus;
  now: number | null;
  onCancel?: () => void;
  cancelling?: boolean;
  /** Pengganti tombol batal bawaan (misalnya tombol dengan konfirmasi). Tampil hanya selama masa tunggu berjalan. */
  cancelAction?: React.ReactNode;
  className?: string;
  /** Warna latar di belakang perangko, supaya lubang geriginya pas. */
  behind?: string;
};

/** Satu pembayaran yang ditahan, digambar sebagai perangko. */
export function Stamp({
  amount,
  recipientName,
  recipient,
  agent,
  memo,
  createdAt,
  releaseAt,
  status,
  now,
  onCancel,
  cancelling,
  cancelAction,
  className,
  behind,
}: StampProps) {
  const total = Math.max(1, releaseAt - createdAt);
  const left = now == null ? total : Math.max(0, releaseAt - now);
  const waiting = status === "held" && left > 0;
  const percentLeft = status === "held" ? (left / total) * 100 : 0;

  return (
    <article
      className={cn("stamp-edge relative w-full min-w-0 max-w-[380px] p-[14px]", className)}
      style={behind ? ({ "--behind": behind } as React.CSSProperties) : undefined}
      data-testid="stamp"
      data-status={status}
    >
      <div className="relative overflow-hidden border border-line p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-[13px] text-ink-soft">{agent} membayar</p>
            <h3 className="mt-0.5 truncate text-lg font-semibold">{recipientName}</h3>
            <p className="font-mono text-xs text-ink-soft">{shortAddress(recipient)}</p>
          </div>
          {status === "held" ? (
          <AnimatedCircularProgressBar
            className="size-[86px] shrink-0 text-ink"
            value={percentLeft}
            gaugePrimaryColor="var(--blue)"
            gaugeSecondaryColor="var(--line)"
          >
            <span className="text-[10px] uppercase tracking-wider text-ink-soft">
              {waiting ? "sisa" : "siap"}
            </span>
            {waiting && (
              <span className="mt-0.5 max-w-[60px] text-center text-[11px] font-semibold leading-tight tabular-nums" data-testid="countdown">
                {formatDuration(left / 1000)}
              </span>
            )}
          </AnimatedCircularProgressBar>
          ) : (
            <CancellationMark status={status} />
          )}
        </div>

        <div className="mt-5 flex items-end justify-between gap-4">
          <div>
            <p className="font-wide text-[40px] font-extrabold leading-none tabular-nums">
              {formatUsdc(amount)}
            </p>
            <p className="mt-1 text-[13px] font-medium tracking-wide text-ink-soft">USDC</p>
          </div>
          <Status status={status} />
        </div>

        {memo && <p className="mt-4 border-t border-dashed border-line pt-3 text-sm text-ink-soft">{memo}</p>}

        {status === "held" && cancelAction && waiting && <div className="mt-4">{cancelAction}</div>}
        {status === "held" && cancelAction && !waiting && (
          <p className="mt-4 text-center text-sm text-ink-soft">Masa tunggu habis, tidak bisa dibatalkan lagi.</p>
        )}

        {status === "held" && onCancel && !cancelAction && (
          <Button
            variant="danger"
            className="mt-4 w-full"
            onClick={onCancel}
            disabled={!waiting || cancelling}
            data-testid="cancel-button"
          >
            {cancelling ? "Membatalkan…" : waiting ? "Batalkan pembayaran" : "Masa tunggu habis"}
          </Button>
        )}

      </div>
    </article>
  );
}

/**
 * Cap miring di pojok kanan atas, di tempat lingkaran hitung mundur, supaya tidak menutupi nominal.
 * Merah untuk dibatalkan, hijau untuk terkirim.
 */
function CancellationMark({ status }: { status: "cancelled" | "released" }) {
  const cancelled = status === "cancelled";
  return (
    <div className="pointer-events-none grid h-[86px] shrink-0 place-items-center" aria-hidden="true">
      <div
        className={cn(
          "-rotate-12 rounded-[4px] border-[3px] px-2.5 py-1 font-wide text-sm font-extrabold uppercase tracking-[0.14em] opacity-85",
          "animate-[stamp-in_0.35s_ease-out_both]",
          cancelled ? "border-red text-red" : "border-green text-green",
        )}
      >
        {cancelled ? "Dibatalkan" : "Terkirim"}
      </div>
    </div>
  );
}
