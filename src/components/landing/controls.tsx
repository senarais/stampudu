"use client";

import { KeyRound } from "lucide-react";
import { useState } from "react";
import { demoFeed, DEMO_WALLET } from "@/lib/demo-data";
import { formatUsdc, shortAddress } from "@/lib/format";
import { DELAY_OPTIONS } from "@/lib/mandate";

/** Demo schedule: a payment made on Monday at 9:00 AM. */
const ARRIVAL: Record<number, string> = {
  60: "Monday 9:01 AM",
  3600: "Monday 10:00 AM",
  21600: "Monday 3:00 PM",
  86400: "Tuesday 9:00 AM",
  259200: "Thursday 9:00 AM",
  604800: "Next Monday 9:00 AM",
};

const LIMIT = BigInt(50_000_000);
const TRIES = [BigInt(4_200_000), BigInt(18_500_000), BigInt(75_000_000)];
const HISTORY = ["Held", "Held", "Released", "Cancelled"];

function WaitCard() {
  const [sec, setSec] = useState<number>(86400);
  const at = DELAY_OPTIONS.findIndex((o) => o.seconds === sec);
  const pos = 16 + at * 16.8;
  return (
    <div className="lp-card lg:col-span-7">
      <h3 className="lp-h3">You pick how long it waits.</h3>
      <p className="mt-2 max-w-[46ch] text-ink-soft">Short for small purchases, long for big bills. The default is 24 hours.</p>
      <div className="mt-8 flex flex-wrap gap-1" role="radiogroup" aria-label="Waiting period">
        {DELAY_OPTIONS.map((o) => (
          <button key={o.seconds} type="button" role="radio" aria-checked={o.seconds === sec} className="lp-choice" onClick={() => setSec(o.seconds)}>
            {o.label}
          </button>
        ))}
      </div>
      <div className="mt-auto pt-12">
        <p className="text-ink-soft">Paid Monday 9:00 AM, released</p>
        <p key={sec} className="lp-swap mb-8 mt-1 text-[clamp(32px,4vw,52px)] font-[460] leading-[1.15] tracking-[-0.015em] tabular-nums" aria-live="polite">{ARRIVAL[sec]}</p>
        <div className="relative mb-2 h-[3px] rounded-full bg-[var(--pill-hover)]">
          <div className="absolute inset-y-0 left-0 rounded-full bg-blue transition-[width] duration-500" style={{ width: `${pos}%` }} />
          <div className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-blue transition-[left] duration-500" style={{ left: `${pos}%` }} />
        </div>
      </div>
    </div>
  );
}

function KeyCard() {
  return (
    <div className="lp-card lp-night relative overflow-hidden !bg-[var(--night)] lg:col-span-5 dark:!bg-[var(--night-raised)]">
      <h3 className="lp-h3">Your private key stays in MetaMask.</h3>
      <p className="mt-2 max-w-[36ch] text-ink-soft">No new wallet and no key handed over. Stampudu only knows your address.</p>
      <div className="relative mt-10 grid h-[240px] place-items-center" aria-hidden="true">
        {[300, 220, 148].map((d, i) => (
          <span key={d} className="absolute rounded-full" style={{ width: d, height: d, background: `rgba(104,120,240,${0.07 + i * 0.06})` }} />
        ))}
        <span className="relative grid size-[88px] place-items-center rounded-full bg-[#5266eb] text-white">
          <KeyRound size={34} strokeWidth={1.5} />
        </span>
        <span className="lp-small absolute bottom-1 rounded-full bg-[#171721] px-4 py-2 font-mono text-[13px] text-[#c3c3cc]">{shortAddress(DEMO_WALLET)}</span>
      </div>
    </div>
  );
}

function LimitCard() {
  const [amount, setAmount] = useState(TRIES[2]);
  const over = amount > LIMIT;
  return (
    <div className="lp-card lg:col-span-5">
      <h3 className="lp-h3">Over the limit, the contract says no.</h3>
      <p className="mt-2 max-w-[38ch] text-ink-soft">The limit is enforced by a smart contract, not by the agent's promise. Try asking it to pay:</p>
      <div className="mt-6 flex flex-wrap gap-1" role="radiogroup" aria-label="Test amount">
        {TRIES.map((t) => (
          <button key={String(t)} type="button" role="radio" aria-checked={t === amount} className="lp-choice tabular-nums" onClick={() => setAmount(t)}>
            {formatUsdc(t)}
          </button>
        ))}
      </div>
      <div className="mt-auto pt-10" aria-live="polite">
        <div className="relative flex h-16">
          <div className="relative w-[62.5%] overflow-hidden rounded-[8px] bg-[var(--pill-hover)]">
            <div className="h-full rounded-[8px] bg-blue transition-[width] duration-500" style={{ width: `${Math.min(100, (Number(amount) / Number(LIMIT)) * 100)}%` }} />
          </div>
          <div className="ml-1 flex-1">
            <div className="h-full origin-left rounded-[8px] bg-red transition-[width] duration-300" style={{ width: over ? "83%" : "0%" }} />
          </div>
        </div>
        <div className="relative mt-3 h-5"><span className="lp-small absolute -translate-x-full whitespace-nowrap text-ink-soft" style={{ left: "62.5%" }}>Limit 50.00 USDC</span></div>
        <p key={String(amount)} className="lp-swap mt-5 min-h-[2.6em] text-[19px] leading-[1.35]">
          {over ? "Refused. The money doesn't move." : "Accepted, then held first."}
        </p>
      </div>
    </div>
  );
}

function HistoryCard() {
  return (
    <div className="lp-card lg:col-span-7">
      <h3 className="lp-h3">Everything is on record.</h3>
      <p className="mt-2 max-w-[46ch] text-ink-soft">Who paid, to whom, and how it ended. The data below is made up.</p>
      <ul className="mt-6 rounded-[12px] bg-surface px-5 dark:bg-[var(--night)]">
        {demoFeed.slice(0, 4).map((f, i) => (
          <li key={i} className="grid grid-cols-[1fr_auto] items-center gap-x-6 border-b border-line py-4 last:border-0 sm:grid-cols-[1fr_110px_100px]">
            <div className="min-w-0">
              <p className="leading-snug">{f.agent}</p>
              <p className="lp-small text-ink-soft">{f.what}</p>
            </div>
            <p className="text-right tabular-nums">{formatUsdc(f.amount)}</p>
            <p className={`lp-small col-start-2 text-right sm:col-start-auto ${HISTORY[i] === "Cancelled" ? "text-red" : HISTORY[i] === "Released" ? "text-green" : "text-[var(--link)]"}`}>{HISTORY[i]}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Controls() {
  return (
    <section id="controls" className="scroll-mt-28">
      <div className="lp-wrap py-20 md:py-28">
        <h2 className="lp-h2 mx-auto max-w-[18ch] text-center">Your agent can shop. You stay in control.</h2>
        <div className="mt-12 grid gap-4 md:mt-16 md:gap-5 lg:grid-cols-12">
          <WaitCard />
          <KeyCard />
          <LimitCard />
          <HistoryCard />
        </div>
      </div>
    </section>
  );
}
