"use client";

import { useEffect, useState } from "react";
import { RotateCcw } from "lucide-react";
import { Stamp } from "@/components/stamp/stamp";
import { Button } from "@/components/ui/button";
import { useNow } from "@/lib/use-now";

const DEMO_DELAY_MS = 3 * 60_000;

/** Perangko contoh yang bisa dicoba langsung di halaman depan. Data buatan. */
export function HeroDemo() {
  const now = useNow();
  const [start, setStart] = useState<number | null>(null);
  const [status, setStatus] = useState<"held" | "cancelled">("held");
  const createdAt = start ?? now ?? 0;

  useEffect(() => {
    if (now != null && start == null) setStart(now);
  }, [now, start]);

  return (
    <div className="flex flex-col items-center gap-3">
      <Stamp
        agent="Agen Belanja"
        recipientName="Toko alat tulis"
        recipient="0x5ea7000000000000000000000000000000000b02"
        amount={BigInt(18_500_000)}
        memo="Kertas A4 dan tinta (contoh)"
        createdAt={createdAt}
        releaseAt={createdAt + DEMO_DELAY_MS}
        status={status}
        now={now}
        onCancel={() => setStatus("cancelled")}
        className="rotate-[1.5deg]"
      />
      <div className="h-8">
        {status === "cancelled" ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStart(Date.now());
              setStatus("held");
            }}
          >
            <RotateCcw size={14} /> Ulangi contoh
          </Button>
        ) : (
          <p className="text-[13px] text-ink-soft">Coba tekan batalkan. Ini contoh, tidak ada uang sungguhan.</p>
        )}
      </div>
    </div>
  );
}
