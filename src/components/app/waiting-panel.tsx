"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CancelControl, useCancelPayment } from "@/components/app/cancel-payment";
import { ArrowRight, Hourglass, Loader2, Save } from "lucide-react";
import { type Address } from "viem";
import { useConnection, usePublicClient, useWriteContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { ShineBorder } from "@/components/ui/shine-border";
import { NumberTicker } from "@/components/ui/number-ticker";
import { AnimatedList } from "@/components/ui/animated-list";
import {
  Choicebox,
  ChoiceboxItem,
  ChoiceboxItemDescription,
  ChoiceboxItemHeader,
  ChoiceboxItemTitle,
} from "@/components/ui/choicebox";
import { DEMO_AGENT_KEY, DEMO_MANDATE_KEY, REAL_MANDATE_KEY, friendly } from "@/components/app/mandate-panel";
import { readConfig } from "@/lib/config";
import { escrowAbi } from "@/lib/escrow-abi";
import { formatDuration, formatUsdc, shortAddress } from "@/lib/format";
import { useStored } from "@/lib/local-store";
import { DELAY_OPTIONS, delayLabel, fromStored, toStored, type MandateLimits } from "@/lib/mandate";
import { asPayments, callTool, PAYMENTS_CHANGED } from "@/lib/mcp-call";
import { retargetDemoToken } from "@/lib/agent-token";
import { heldFromView, readHeldPayments, type HeldPayment } from "@/lib/held-payments";
import { useMode } from "@/lib/mode";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

export type { HeldPayment } from "@/lib/held-payments";

/**
 * The "Waiting period" section: how long agent money is held before release, how to change it,
 * and the money held right now with when each payment is released.
 */
export function WaitingPanel() {
  const { mode, ready } = useMode();
  if (!ready) return <Shell className="h-72 animate-pulse" />;
  return mode === "demo" ? <DemoWaiting /> : <RealWaiting />;
}

function Shell({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <section className={cn("rounded-[var(--radius-btn)] border border-line bg-surface p-6", className)} data-testid="waiting-panel">
      {children}
    </section>
  );
}

function Heading() {
  return (
    <div className="max-w-2xl">
      <p className="flex items-center gap-2 text-sm font-medium text-blue">
        <Hourglass size={16} /> Waiting period
      </p>
      <h2 className="mt-1 font-wide text-2xl font-bold">The money is held first, then released</h2>
      <p className="mt-2 text-ink-soft">
        Every agent payment is kept in the Stampudu contract for the waiting period. Until then the money hasn't reached the
        recipient, so you can still cancel it. Once the waiting period ends, it is released.
      </p>
    </div>
  );
}

function NeedsMandate() {
  return (
    <p className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="waiting-needs-mandate">
      The waiting period is set per mandate. Turn on an automatic payment mandate above first, then its waiting period shows here and can be changed.
    </p>
  );
}

// ------------------------------------------------------------------ used by both modes

function WaitingBody({
  mandateId,
  delaySeconds,
  held,
  onSave,
  saving,
  error,
  saveNote,
  onCancel,
}: {
  onCancel: (id: string) => Promise<string | null>;
  mandateId: string;
  delaySeconds: number;
  held: HeldPayment[] | null;
  onSave: (delaySeconds: number) => void;
  saving?: boolean;
  error?: string | null;
  saveNote?: string;
}) {
  const [choice, setChoice] = useState(delaySeconds);
  const [saved, setSaved] = useState(false);
  const now = useNow(1000);
  useEffect(() => setChoice(delaySeconds), [delaySeconds]);

  const releaseIfNow = now ? new Date(now + delaySeconds * 1000) : null;
  const options = DELAY_OPTIONS.some((o) => o.seconds === delaySeconds)
    ? DELAY_OPTIONS
    : [...DELAY_OPTIONS, { seconds: delaySeconds, label: delayLabel(delaySeconds), hint: "Current waiting period" }];

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="relative min-w-0 overflow-hidden rounded-[var(--radius-btn)] border border-line p-4 sm:p-5">
        <ShineBorder borderWidth={1.5} duration={10} />
        <p className="text-sm text-ink-soft">Waiting period for mandate #{mandateId}</p>
        <p className="mt-1 font-wide text-4xl font-extrabold tracking-tight" data-testid="waiting-current">
          {delayLabel(delaySeconds)}
        </p>
        <p className="mt-2 text-sm text-ink-soft" data-testid="waiting-example">
          If the agent pays now, the money reaches the recipient on{" "}
          <span className="font-medium text-ink">
            {releaseIfNow ? releaseIfNow.toLocaleString("en-US", { weekday: "long", hour: "2-digit", minute: "2-digit" }) : "…"}
          </span>
          .
        </p>

        <form
          className="mt-5"
          onSubmit={(e) => {
            e.preventDefault();
            setSaved(false);
            onSave(choice);
            setSaved(true);
          }}
        >
          <p className="text-sm font-medium" id="waiting-choice-label">Change the waiting period</p>
          <Choicebox
            aria-labelledby="waiting-choice-label"
            className="mt-1.5 grid-cols-2"
            value={String(choice)}
            onValueChange={(v) => {
              setChoice(Number(v));
              setSaved(false);
            }}
            disabled={saving}
          >
            {options.map((o) => (
              <ChoiceboxItem key={o.seconds} value={String(o.seconds)} aria-label={o.label} className="p-2.5">
                <ChoiceboxItemHeader>
                  <ChoiceboxItemTitle>{o.label}</ChoiceboxItemTitle>
                  <ChoiceboxItemDescription>{o.hint}</ChoiceboxItemDescription>
                </ChoiceboxItemHeader>
              </ChoiceboxItem>
            ))}
          </Choicebox>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Button type="submit" size="sm" disabled={saving || choice === delaySeconds} data-testid="waiting-save">
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Save waiting period
            </Button>
            {saved && !saving && !error && choice === delaySeconds && (
              <span className="text-sm text-green" data-testid="waiting-saved">Saved.</span>
            )}
          </div>
          <p className="mt-3 text-[13px] text-ink-soft">
            Applies to the next payments. Payments already held keep their old time.
            {saveNote && ` ${saveNote}`}
          </p>
          {error && <p className="mt-2 text-sm text-red" role="alert">{error}</p>}
        </form>
      </div>

      <HeldList held={held} now={now} onCancel={onCancel} />
    </div>
  );
}

function HeldList({
  held,
  now,
  onCancel,
}: {
  held: HeldPayment[] | null;
  now: number | null;
  onCancel: (id: string) => Promise<string | null>;
}) {
  const rows = (held ?? []).filter((p) => !now || p.releaseAt > now).sort((a, b) => a.releaseAt - b.releaseAt);
  const total = rows.reduce((s, p) => s + p.amount, BigInt(0));
  const next = rows[0];

  return (
    <div className="min-w-0" data-testid="held-list">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div>
          <p className="text-sm text-ink-soft">Held now</p>
          <p className="flex items-baseline gap-2">
            <NumberTicker
              key={total.toString()}
              value={Number(total) / 1_000_000}
              startValue={0}
              decimalPlaces={2}
              className="font-wide text-3xl font-extrabold"
              data-testid="held-total"
            />
            <span className="text-sm text-ink-soft">USDC · {rows.length} {rows.length === 1 ? "payment" : "payments"}</span>
          </p>
        </div>
        {next && now && (
          <p className="text-sm text-ink-soft" data-testid="held-next">
            Next release in <span className="font-medium text-ink tabular-nums">{formatDuration((next.releaseAt - now) / 1000)}</span>
          </p>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        <Link
          href="/app/cancellable"
          className="inline-flex items-center gap-1 text-sm font-medium text-blue hover:underline"
          data-testid="open-cancellable-page"
        >
          Open the page of everything you can cancel <ArrowRight size={14} />
        </Link>
        <Link href="/app/history" className="inline-flex items-center gap-1 text-sm font-medium text-blue hover:underline" data-testid="open-history-page">
          View history <ArrowRight size={14} />
        </Link>
      </div>

      {held === null ? (
        <div className="mt-4 h-40 animate-pulse rounded-[var(--radius-btn)] bg-paper" />
      ) : rows.length === 0 ? (
        <p className="mt-4 rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="held-empty">
          No money is held yet. As soon as the agent pays, the payment shows up here with its waiting time left.
        </p>
      ) : (
        <AnimatedList delay={120} className="mt-4 items-stretch gap-2">
          {/* Animated List shows the last child on top, so the order is reversed. */}
          {[...rows].reverse().map((p) => (
            <HeldRow key={p.id} p={p} now={now} onCancel={onCancel} />
          ))}
        </AnimatedList>
      )}
    </div>
  );
}

function HeldRow({ p, now, onCancel }: { p: HeldPayment; now: number | null; onCancel: (id: string) => Promise<string | null> }) {
  const span = Math.max(1, p.releaseAt - p.createdAt);
  const pct = now ? Math.min(100, Math.max(0, ((now - p.createdAt) / span) * 100)) : 0;
  return (
    <div className="rounded-[var(--radius-btn)] border border-line bg-surface p-3" data-testid="held-row">
      <div className="flex items-baseline gap-3">
        <p className="font-wide text-lg font-bold tabular-nums">{formatUsdc(p.amount)}</p>
        <p className="text-xs text-ink-soft">USDC</p>
        <p className="min-w-0 flex-1 truncate text-sm">{p.note || "No note"}</p>
        <p className="hidden shrink-0 items-center gap-1 font-mono text-xs text-ink-soft sm:flex">
          <ArrowRight size={12} /> {shortAddress(p.recipient)}
        </p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className="h-full rounded-full bg-blue transition-[width] duration-1000" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-ink-soft">
        <span>
          <span className="font-mono sm:hidden">to {shortAddress(p.recipient)} · </span>
          Released {new Date(p.releaseAt).toLocaleString("en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
        </span>
        <span className="tabular-nums" data-testid="held-left">
          {now ? formatDuration((p.releaseAt - now) / 1000) : "…"} left of {delayLabel(Math.round(span / 1000))}
        </span>
      </p>
      <CancelControl
        compact
        className="mt-2.5"
        amountLabel={formatUsdc(p.amount)}
        recipientLabel={shortAddress(p.recipient)}
        onCancel={() => onCancel(p.id)}
      />
    </div>
  );
}

function usePaymentsChanged(cb: () => void) {
  useEffect(() => {
    window.addEventListener(PAYMENTS_CHANGED, cb);
    return () => window.removeEventListener(PAYMENTS_CHANGED, cb);
  }, [cb]);
}

// ------------------------------------------------------------------ demo mode

function DemoWaiting() {
  const [mandateRaw, setMandateRaw] = useStored(DEMO_MANDATE_KEY);
  const [agentRaw, setAgentRaw] = useStored(DEMO_AGENT_KEY);
  const mandate = fromStored(mandateRaw);
  const [held, setHeld] = useState<HeldPayment[] | null>(null);

  let token: string | null = null;
  try {
    token = agentRaw ? (JSON.parse(agentRaw) as { token: string }).token : null;
  } catch {}

  const cancel = useCancelPayment({ demo: true, token });

  const load = useCallback(async () => {
    if (!token) return setHeld([]);
    const r = await callTool(token, "list_payments", { status: "held", limit: 20 });
    setHeld(r.ok ? asPayments(r.data).map(heldFromView) : []);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);
  usePaymentsChanged(load);

  if (mandateRaw === undefined || agentRaw === undefined) return <Shell className="h-72 animate-pulse" />;

  const save = (delaySeconds: number) => {
    if (!mandate) return;
    const next: MandateLimits = { ...mandate, delaySeconds };
    setMandateRaw(JSON.stringify(toStored(mandate.id, next)));
    // The demo token carries the mandate limits, so it is updated too. Its random part stays, so existing payments remain.
    if (agentRaw) {
      try {
        const a = JSON.parse(agentRaw) as { token: string; label: string };
        setAgentRaw(JSON.stringify({ ...a, token: retargetDemoToken(a.token, next) }));
      } catch {}
    }
  };

  return (
    <Shell>
      <Heading />
      {!mandate ? (
        <NeedsMandate />
      ) : (
        <WaitingBody
          mandateId={mandate.id}
          delaySeconds={mandate.delaySeconds}
          held={held}
          onSave={save}
          onCancel={cancel}
          saveNote="In demo mode, the agent token is updated automatically too."
        />
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ live mode

type RealMandate = { id: string; limits: MandateLimits; active: boolean };

function RealWaiting() {
  const { setMode } = useMode();
  const { escrowAddress, escrowDeployBlock } = readConfig();
  const { address, status, chainId } = useConnection();
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const { writeContractAsync } = useWriteContract();
  const [selected] = useStored(REAL_MANDATE_KEY);
  const [mandate, setMandate] = useState<RealMandate | null | undefined>(undefined);
  const [held, setHeld] = useState<HeldPayment[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const connected = status === "connected" && chainId === baseSepolia.id && !!address;
  const cancel = useCancelPayment({ demo: false });

  const loadMandate = useCallback(async () => {
    if (!publicClient || !escrowAddress || !selected) return setMandate(null);
    try {
      const m = await publicClient.readContract({ address: escrowAddress as Address, abi: escrowAbi, functionName: "getMandate", args: [BigInt(selected)] });
      if (address && m.owner.toLowerCase() !== address.toLowerCase()) return setMandate(null);
      setMandate({
        id: selected,
        active: m.active,
        limits: { maxPerPayment: m.maxPerPayment, totalLimit: m.totalLimit, delaySeconds: Number(m.delay), expiresAt: Number(m.expiresAt) },
      });
    } catch {
      setMandate(null);
    }
  }, [publicClient, escrowAddress, selected, address]);

  const loadHeld = useCallback(async () => {
    if (!publicClient || !escrowAddress || !address) return setHeld([]);
    try {
      setHeld(await readHeldPayments(publicClient, escrowAddress as Address, address, escrowDeployBlock));
    } catch {
      setHeld([]);
      setError("Held payments couldn't be read from Base Sepolia. Try reloading the page.");
    }
  }, [publicClient, escrowAddress, escrowDeployBlock, address]);

  useEffect(() => {
    if (connected) {
      void loadMandate();
      void loadHeld();
    }
  }, [connected, loadMandate, loadHeld]);
  usePaymentsChanged(loadHeld);

  const save = async (delaySeconds: number) => {
    if (!publicClient || !escrowAddress || !mandate) return;
    setError(null);
    setSaving(true);
    try {
      const l = mandate.limits;
      const hash = await writeContractAsync({
        address: escrowAddress as Address,
        abi: escrowAbi,
        functionName: "updateMandate",
        args: [BigInt(mandate.id), l.maxPerPayment, l.totalLimit, BigInt(delaySeconds), BigInt(l.expiresAt)],
        chainId: baseSepolia.id,
      });
      const r = await publicClient.waitForTransactionReceipt({ hash });
      if (r.status !== "success") throw new Error("updateMandate failed");
      await loadMandate();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setSaving(false);
    }
  };

  if (!escrowAddress) {
    return (
      <Shell>
        <Heading />
        <div className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4" data-testid="waiting-not-ready">
          <p className="font-medium">The live waiting period can't be read yet.</p>
          <p className="mt-1 text-sm text-ink-soft">Settings still empty: NEXT_PUBLIC_ESCROW_ADDRESS.</p>
          <Button variant="secondary" className="mt-4" onClick={() => setMode("demo")}>Try it in demo mode</Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Heading />
      {!connected ? (
        <p className="mt-6 text-sm text-ink-soft">Connect MetaMask on Base Sepolia at the top first.</p>
      ) : mandate === undefined ? (
        <div className="mt-6 h-40 animate-pulse rounded-[var(--radius-btn)] bg-paper" />
      ) : !mandate || !mandate.active ? (
        <NeedsMandate />
      ) : (
        <WaitingBody
          mandateId={mandate.id}
          delaySeconds={mandate.limits.delaySeconds}
          held={held}
          onSave={save}
          saving={saving}
          error={error}
          onCancel={cancel}
          saveNote="MetaMask asks for one confirmation, and the only cost is testnet gas."
        />
      )}
    </Shell>
  );
}
