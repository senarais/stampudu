"use client";

import { animate } from "motion/react";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { Sky } from "@/components/landing/sky";
import { formatUsdc } from "@/lib/format";
import { useNow } from "@/lib/use-now";

type Status = "held" | "cancelled" | "released";

const DAY = 24 * 60 * 60;
const START = 0.62;
const AMOUNT = formatUsdc(BigInt(18_500_000));

const clock = (total: number) => {
  const s = Math.max(0, Math.floor(total));
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":");
};
const words = (s: number) => {
  const h = Math.floor(s / 3600);
  return h > 0 ? `in ${h} h` : `in ${Math.max(1, Math.ceil(s / 60))} min`;
};

const TITLE = "An undo button for AI agent payments.".split(" ");

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const [p, setP] = useState(START);
  const [status, setStatus] = useState<Status>("held");
  const [since, setSince] = useState<number | null>(null);
  const motion = useRef<{ stop: () => void } | null>(null);
  const now = useNow();

  const paint = useCallback((v: number) => root.current?.style.setProperty("--p", v.toFixed(4)), []);

  /** Moves the sun from where it is now to `to`. Jumps straight there when the visitor asks for reduced motion. */
  const glide = useCallback(
    (from: number, to: number, duration = 1.1) => {
      motion.current?.stop();
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return paint(to);
      motion.current = animate(from, to, { duration, ease: [0.3, 0.1, 0.2, 1], onUpdate: paint });
    },
    [paint],
  );

  useEffect(() => {
    setSince(Date.now());
    glide(0.04, START, 2.2);
    return () => motion.current?.stop();
  }, [glide]);

  const left = (1 - p) * DAY - (now !== null && since !== null ? Math.max(0, now - since) / 1000 : 0);

  const seek = (v: number) => {
    motion.current?.stop();
    setP(v);
    setSince(Date.now());
    paint(v);
    if (v >= 1) setStatus("released");
  };
  const cancel = () => {
    setStatus("cancelled");
    glide(p, 0);
  };
  const again = () => {
    glide(status === "released" ? 1 : 0, START);
    setP(START);
    setSince(Date.now());
    setStatus("held");
  };

  return (
    <section ref={root} className="lp-night lp-hero" style={{ "--p": START } as CSSProperties}>
      <input
        type="range"
        className="lp-drag"
        min={0}
        max={1000}
        step={5}
        value={Math.round(p * 1000)}
        disabled={status !== "held"}
        onChange={(e) => seek(Number(e.target.value) / 1000)}
        aria-label="Move the demo payment's waiting time forward"
        aria-valuetext={status === "held" ? `Released ${words(left)}` : status === "released" ? "Released" : "Cancelled"}
      />
      <Sky status={status} />

      <div className="lp-wrap relative flex h-[var(--horizon)] flex-col items-center pt-10 text-center md:pt-14">
        <h1 className="lp-display max-w-[17ch]">
          {TITLE.map((w, i) => (
            <span key={i}>
              <span className="lp-word" style={{ "--i": i } as CSSProperties}>{w}</span>
              {i < TITLE.length - 1 ? " " : ""}
            </span>
          ))}
        </h1>
        <p className="lp-lead mt-5 max-w-[54ch] !text-[#d5d6e6]">
          Your agent pays by itself through MCP. The money is held first, so you can still pull it back before it's released.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2 sm:gap-3">
          <Link href="/app?mode=demo" className="lp-pill lp-pill-solid">Try demo mode</Link>
          <Link href="/#how-it-works" className="lp-pill">See how it works</Link>
        </div>
      </div>

      <div className="relative flex flex-col items-center px-5 pb-6 pt-24 text-center md:pt-[76px]" data-testid="stamp" data-status={status}>
        <div className="lp-ends lp-small">
          <span>Agent pays</span>
          <span>Shop receives</span>
        </div>

        <div key={status} className="lp-swap flex min-h-[236px] flex-col items-center md:min-h-[250px]">
          <p className="text-[clamp(40px,4.6vw,56px)] font-[460] leading-none tracking-[-0.02em] tabular-nums">
            {AMOUNT} <span className="text-[0.5em] tracking-normal text-ink-soft">USDC</span>
          </p>
          {status === "held" && (
            <>
              <p className="mt-4 text-ink-soft">Shopping agent pays the stationery shop for A4 paper and ink (demo)</p>
              <div className="mt-6 flex flex-col items-center gap-4 sm:flex-row sm:gap-6">
                <p className="text-left">
                  Held for{" "}
                  <span className="tabular-nums text-ink" data-testid="countdown">
                    {now === null ? "until tomorrow" : `${clock(left)} more`}
                  </span>
                </p>
                <button type="button" className="lp-pill" onClick={cancel} data-testid="cancel-button">
                  Cancel payment
                </button>
              </div>
              <p className="lp-small mt-6 text-ink-soft">Drag the sun above to move time forward.</p>
            </>
          )}
          {status === "cancelled" && (
            <>
              <p className="mt-4 max-w-[44ch] text-ink-soft">
                <span className="text-ink">Cancelled.</span> The money is back in your wallet, and the shop got nothing.
              </p>
              <button type="button" className="lp-pill mt-6" onClick={again}>Replay demo</button>
            </>
          )}
          {status === "released" && (
            <>
              <p className="mt-4 max-w-[44ch] text-ink-soft">
                <span className="text-ink">Released.</span> The waiting period ended without a cancel, so the money reached
                the shop by itself.
              </p>
              <button type="button" className="lp-pill mt-6" onClick={again}>Replay demo</button>
            </>
          )}
        </div>
        <p className="sr-only" role="status">
          {status === "cancelled" ? "Demo payment cancelled" : status === "released" ? "Demo payment released" : ""}
        </p>
      </div>
    </section>
  );
}
