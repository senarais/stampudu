"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { useMode } from "@/lib/mode";
import { WalletPanel } from "@/components/app/wallet-panel";
import { AgentPanel } from "@/components/app/agent-panel";
import { MandatePanel } from "@/components/app/mandate-panel";
import { WaitingPanel } from "@/components/app/waiting-panel";
import { ReleasePanel } from "@/components/app/release-panel";
import { BrandLogo } from "@/components/site/brand-logo";
import { cn } from "@/lib/utils";

/** The five steps of the app page, in the order money moves through them. */
const STEPS = [
  { id: "wallet", label: "Wallet", hint: "Connect and check your balance", Panel: WalletPanel },
  { id: "limits", label: "Limits", hint: "What the agent may spend", Panel: MandatePanel },
  { id: "waiting", label: "Waiting period", hint: "Held, and still cancellable", Panel: WaitingPanel },
  { id: "release", label: "Release", hint: "When the money lands", Panel: ReleasePanel },
  { id: "agent", label: "Agent", hint: "Connect your AI agent", Panel: AgentPanel },
] as const;

type StepId = (typeof STEPS)[number]["id"];

/** The app page layout: a title, a rail of steps on the left, and one section per step. */
export function Dashboard() {
  const { mode } = useMode();
  const active = useActiveStep();

  return (
    <div data-testid="dashboard">
      <header className="max-w-3xl">
        <p className="eyebrow flex items-center gap-2">
          <BrandLogo name="base" size={14} decorative />
          Base Sepolia testnet · {mode === "demo" ? "Demo mode" : "Live mode"}
        </p>
        <h1 className="mt-4 font-wide text-[34px] leading-[1.12] sm:text-[42px]">Agent payments</h1>
        <p className="mt-3 text-[17px] leading-relaxed text-ink-soft">
          {mode === "demo"
            ? "You are looking at demo data. Set a limit, let the agent pay, and cancel a payment while it is still held."
            : "Set what your AI agent may spend. Every payment is held for a waiting period first, so you can still cancel it."}
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link
            href="/app/cancellable"
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-blue px-5 text-[15px] font-[460] text-white hover:brightness-110"
          >
            Payments you can cancel <ArrowUpRight size={16} />
          </Link>
          <Link
            href="/app/history"
            className="inline-flex h-11 items-center gap-1.5 rounded-full bg-pill px-5 text-[15px] font-[460] text-ink hover:bg-pill-hover"
          >
            History
          </Link>
        </div>
      </header>

      {/* On phones and tablets the steps are a row of pills you can scroll sideways. */}
      <nav aria-label="Steps on this page" className="-mx-5 mt-10 overflow-x-auto px-5 lg:hidden">
        <ol className="flex w-max gap-2">
          {STEPS.map((s, i) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-sm font-[460] transition-colors",
                  active === s.id ? "bg-blue text-white" : "bg-pill text-ink hover:bg-pill-hover",
                )}
              >
                <span className="tabular-nums opacity-70">{String(i + 1).padStart(2, "0")}</span> {s.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <div className="mt-8 lg:mt-14 lg:grid lg:grid-cols-[200px_minmax(0,1fr)] lg:gap-12">
        <nav aria-label="Steps on this page" className="hidden lg:block">
          <ol className="sticky top-32 grid gap-1" data-testid="step-rail">
            {STEPS.map((s, i) => (
              <li key={s.id}>
                <a
                  href={`#${s.id}`}
                  aria-current={active === s.id ? "step" : undefined}
                  className={cn(
                    "group grid grid-cols-[28px_1fr] gap-x-2 rounded-[var(--radius-btn)] px-3 py-2.5 transition-colors",
                    active === s.id ? "bg-lavender" : "hover:bg-pill",
                  )}
                >
                  <span className={cn("text-sm tabular-nums", active === s.id ? "text-blue" : "text-ink-soft")}>
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-[15px] font-[460] text-ink">{s.label}</span>
                  <span className="col-start-2 text-[13px] leading-snug text-ink-soft">{s.hint}</span>
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="grid min-w-0 gap-12">
          {STEPS.map(({ id, label, Panel }, i) => (
            <section key={id} id={id} aria-labelledby={`${id}-label`} className="scroll-mt-32">
              <p id={`${id}-label`} className="eyebrow mb-3">
                <span className="tabular-nums text-blue">{String(i + 1).padStart(2, "0")}</span> · {label}
              </p>
              <Panel />
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Which step is in view, for the rail. Falls back to the first step. */
function useActiveStep(): StepId {
  const [active, setActive] = useState<StepId>("wallet");
  useEffect(() => {
    const seen = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        let best: StepId | null = null;
        let bestRatio = 0;
        for (const s of STEPS) {
          const r = seen.get(s.id) ?? 0;
          if (r > bestRatio) {
            best = s.id;
            bestRatio = r;
          }
        }
        if (best) setActive(best);
      },
      { rootMargin: "-120px 0px -45% 0px", threshold: [0, 0.1, 0.25, 0.5, 0.75, 1] },
    );
    for (const s of STEPS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, []);
  return active;
}
