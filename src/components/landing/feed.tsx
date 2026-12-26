"use client";

import { Bot } from "lucide-react";
import { AnimatedList } from "@/components/ui/animated-list";
import { NumberTicker } from "@/components/ui/number-ticker";
import { demoFeed } from "@/lib/demo-data";
import { formatUsdc } from "@/lib/format";

export function Feed() {
  const total = demoFeed.reduce((sum, f) => sum + Number(f.amount), 0) / 1_000_000;
  return (
    <section className="mx-auto grid max-w-[1120px] gap-12 px-5 py-20 md:grid-cols-2 md:px-8 md:py-28">
      <div>
        <h2 className="max-w-[16ch] font-wide text-[34px] font-extrabold leading-[1.02] tracking-tight md:text-[48px]">
          Setiap kali agent membayar, kamu tahu.
        </h2>
        <p className="mt-5 max-w-[40ch] text-lg leading-relaxed text-ink-soft">
          Kabar datang saat uang masuk masa tunggu, bukan setelah uangnya hilang. Yang aneh tinggal dibatalkan.
        </p>
        <div className="mt-10">
          <p className="text-sm text-ink-soft">Ditahan hari ini (contoh)</p>
          <p className="mt-1 font-wide text-5xl font-extrabold">
            <NumberTicker value={total} decimalPlaces={2} className="tracking-tight" /> <span className="text-2xl text-ink-soft">USDC</span>
          </p>
        </div>
      </div>
      <div className="relative h-[420px] overflow-hidden rounded-[var(--radius-btn)] border border-line bg-surface p-4">
        <AnimatedList delay={1400}>
          {demoFeed.map((f, i) => (
            <div key={i} className="flex w-full items-center gap-3 rounded-[var(--radius-btn)] border border-line bg-paper p-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-blue-soft text-blue">
                <Bot size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px]">
                  <span className="font-semibold">{f.agent}</span> {f.what}
                </p>
                <p className="text-[13px] text-ink-soft">Ditahan 24 jam, bisa dibatalkan</p>
              </div>
              <span className="font-semibold tabular-nums">{formatUsdc(f.amount)}</span>
            </div>
          ))}
        </AnimatedList>
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-surface" />
      </div>
    </section>
  );
}
