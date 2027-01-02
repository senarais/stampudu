"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, History, Search } from "lucide-react";
import type { Address } from "viem";
import { useConnection, usePublicClient } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { BlurFade } from "@/components/ui/blur-fade";
import { Button, buttonClass } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Status } from "@/components/ui/status";
import { Timeline } from "@/components/ui/timeline";
import { CancelControl, useCancelPayment } from "@/components/app/cancel-payment";
import { DEMO_AGENT_KEY } from "@/components/app/mandate-panel";
import { WalletPanel } from "@/components/app/wallet-panel";
import { readConfig } from "@/lib/config";
import { formatDuration, formatUsdc, shortAddress } from "@/lib/format";
import { readPaymentHistory, type HistoryPayment } from "@/lib/held-payments";
import { filterHistory, groupByDay, historyFromView, summarizeHistory, type HistoryFilter } from "@/lib/history";
import { useStored } from "@/lib/local-store";
import { asPayments, callTool, PAYMENTS_CHANGED } from "@/lib/mcp-call";
import { useMode } from "@/lib/mode";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

const EXPLORER_TX = "https://sepolia.basescan.org/tx/";

type Source = {
  /** null while loading. */
  rows: HistoryPayment[] | null;
  cancel: (id: string) => Promise<string | null>;
  blocked: React.ReactNode | null;
  error: string | null;
  real: boolean;
};

/**
 * The "History" page: every agent payment, held, released and cancelled, grouped by day. Each payment shows its path:
 * when the agent paid, then when it was cancelled or released.
 */
export function HistoryPage() {
  const { mode, ready } = useMode();
  return (
    <div>
      <Link href="/app" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft size={14} /> Back to the app
      </Link>
      <p className="mt-6 flex items-center gap-2 text-sm font-medium text-blue">
        <History size={16} /> History
      </p>
      <h1 className="mt-1 font-wide text-4xl font-extrabold tracking-tight">Payment and cancellation history</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">
        Everything the agent paid and what happened next: still held, released to the recipient, or cancelled by you.
        {ready && mode === "demo" && " You are looking at demo data."}
      </p>
      <div className="mt-8">
        {!ready ? <div className="h-72 animate-pulse rounded-[var(--radius-btn)] bg-surface" /> : mode === "demo" ? <DemoHistory /> : <RealHistory />}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ data sources

function useReloadOnChange(load: () => void) {
  useEffect(() => {
    window.addEventListener(PAYMENTS_CHANGED, load);
    return () => window.removeEventListener(PAYMENTS_CHANGED, load);
  }, [load]);
}

function DemoHistory() {
  const [agentRaw] = useStored(DEMO_AGENT_KEY);
  const [rows, setRows] = useState<HistoryPayment[] | null>(null);
  let token: string | null = null;
  try {
    token = agentRaw ? (JSON.parse(agentRaw) as { token: string }).token : null;
  } catch {}
  const cancel = useCancelPayment({ demo: true, token });

  const load = useCallback(async () => {
    if (!token) return setRows([]);
    const r = await callTool(token, "list_payments", { limit: 50 });
    setRows(r.ok ? asPayments(r.data).map(historyFromView) : []);
  }, [token]);
  useEffect(() => {
    if (agentRaw !== undefined) void load();
  }, [agentRaw, load]);
  useReloadOnChange(load);

  if (agentRaw === undefined) return <div className="h-72 animate-pulse rounded-[var(--radius-btn)] bg-surface" />;
  const blocked = token ? null : (
    <>
      <p className="font-medium">No demo agent yet.</p>
      <p className="mt-1 text-sm text-ink-soft">
        Create an agent token in the &quot;Connect an AI agent through MCP&quot; section on the app page, then try paying as the agent.
      </p>
      <Link href="/app" className={buttonClass("secondary", "md", "mt-4")}>Go to the app page</Link>
    </>
  );
  return <HistoryView source={{ rows, cancel, blocked, error: null, real: false }} />;
}

function RealHistory() {
  const { setMode } = useMode();
  const { escrowAddress, escrowDeployBlock } = readConfig();
  const { address, status, chainId } = useConnection();
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const [rows, setRows] = useState<HistoryPayment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connected = status === "connected" && chainId === baseSepolia.id && !!address;
  const cancel = useCancelPayment({ demo: false });

  const load = useCallback(async () => {
    if (!publicClient || !escrowAddress || !address) return setRows([]);
    try {
      setRows(await readPaymentHistory(publicClient, escrowAddress as Address, address, escrowDeployBlock, 100));
      setError(null);
    } catch {
      setRows([]);
      setError("The history couldn't be read from Base Sepolia. Try reloading the page.");
    }
  }, [publicClient, escrowAddress, escrowDeployBlock, address]);
  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);
  useReloadOnChange(load);

  if (!escrowAddress) {
    return (
      <Blocked testId="history-not-ready">
        <p className="font-medium">The live history can't be read yet.</p>
        <p className="mt-1 text-sm text-ink-soft">Settings still empty: NEXT_PUBLIC_ESCROW_ADDRESS.</p>
        <Button variant="secondary" className="mt-4" onClick={() => setMode("demo")}>Try it in demo mode</Button>
      </Blocked>
    );
  }
  if (!connected) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">Connect MetaMask on Base Sepolia to see your history.</p>
        <WalletPanel />
      </div>
    );
  }
  return <HistoryView source={{ rows, cancel, blocked: null, error, real: true }} />;
}

function Blocked({ children, testId }: { children: React.ReactNode; testId: string }) {
  return (
    <div className="rounded-[var(--radius-btn)] border border-dashed border-line bg-surface p-6" data-testid={testId}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ view

const FILTER_LABEL: Record<HistoryFilter, string> = { all: "All", held: "Held", released: "Sent", cancelled: "Cancelled" };
const EMPTY_TEXT: Record<HistoryFilter, string> = {
  all: "No payments from the agent yet.",
  held: "No money is being held.",
  released: "No payments released to recipients yet.",
  cancelled: "You haven't cancelled any payments yet.",
};

function HistoryView({ source }: { source: Source }) {
  const now = useNow(1000);
  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [query, setQuery] = useState("");
  const all = useMemo(() => source.rows ?? [], [source.rows]);
  const summary = useMemo(() => summarizeHistory(all), [all]);
  const shown = useMemo(() => filterHistory(all, filter, query), [all, filter, query]);
  const groups = useMemo(() => groupByDay(shown, now ?? Date.now()), [shown, now]);

  if (source.blocked) return <Blocked testId="history-blocked">{source.blocked}</Blocked>;
  const loading = source.rows === null;

  return (
    <div data-testid="history">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Paid by the agent" value={summary.total.all} count={summary.count.all} testId="sum-all" />
        <Stat label="Still held" value={summary.total.held} count={summary.count.held} testId="sum-held" tone="blue" />
        <Stat label="Released to recipients" value={summary.total.released} count={summary.count.released} testId="sum-released" tone="green" />
        <Stat label="Cancelled, money returned" value={summary.total.cancelled} count={summary.count.cancelled} testId="sum-cancelled" tone="red" />
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <AnimatedTabs
          className="w-full sm:w-auto"
          label="Filter by status"
          layoutId="history-filter"
          value={filter}
          onChange={setFilter}
          items={(Object.keys(FILTER_LABEL) as HistoryFilter[]).map((k) => ({ value: k, label: FILTER_LABEL[k], count: summary.count[k] }))}
        />
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">Search notes or recipient addresses</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes or recipient addresses"
            className="h-10 w-full rounded-[var(--radius-btn)] border border-line bg-surface pr-3 pl-9 text-sm outline-none focus-visible:border-blue focus-visible:ring-2 focus-visible:ring-blue/30"
            data-testid="history-search"
          />
        </label>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {loading ? "" : `Showing ${shown.length} ${shown.length === 1 ? "payment" : "payments"}`}
      </p>

      {source.error && <p className="mt-3 text-sm text-red" role="alert">{source.error}</p>}

      <div className="mt-8">
        {loading ? (
          <div className="h-48 animate-pulse rounded-[var(--radius-btn)] bg-surface" />
        ) : shown.length === 0 ? (
          <div className="rounded-[var(--radius-btn)] border border-line bg-surface p-8 text-center" data-testid="history-empty">
            <p className="font-medium">{query.trim() ? "Nothing matches your search." : EMPTY_TEXT[filter]}</p>
            <p className="mt-1 text-sm text-ink-soft">
              {query.trim() ? "Try other words, or clear the search." : "As soon as the agent pays, the history shows up here."}
            </p>
          </div>
        ) : (
          <Timeline
            label="History by day"
            data={groups.map((g) => ({
              key: g.key,
              title: g.label,
              content: (
                <div className="space-y-3" data-testid="history-day">
                  {g.rows.map((p, i) => (
                    <BlurFade key={p.id} delay={Math.min(i, 8) * 0.04} inView>
                      <Entry p={p} now={now} real={source.real} onCancel={source.cancel} />
                    </BlurFade>
                  ))}
                </div>
              ),
            }))}
          />
        )}
      </div>
    </div>
  );
}

function Stat({ label, value, count, testId, tone }: { label: string; value: bigint; count: number; testId: string; tone?: "blue" | "green" | "red" }) {
  return (
    <div className="min-w-0 rounded-[var(--radius-btn)] border border-line bg-surface p-4" data-testid={testId}>
      <p className={cn("text-sm text-ink-soft", tone === "blue" && "text-blue", tone === "green" && "text-green", tone === "red" && "text-red")}>{label}</p>
      <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
        <NumberTicker
          key={value.toString()}
          value={Number(value) / 1_000_000}
          startValue={0}
          decimalPlaces={2}
          className="font-wide text-2xl font-extrabold sm:text-3xl"
          data-testid={`${testId}-total`}
        />
        <span className="text-xs text-ink-soft">USDC · {count}x</span>
      </p>
    </div>
  );
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
const when = (ms: number) => new Date(ms).toLocaleString("en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Entry({ p, now, real, onCancel }: { p: HistoryPayment; now: number | null; real: boolean; onCancel: (id: string) => Promise<string | null> }) {
  const cancellable = p.status === "held" && (!now || p.releaseAt > now);
  return (
    <article
      className="rounded-[var(--radius-btn)] border border-line bg-surface p-4"
      data-testid="history-entry"
      data-status={p.status}
      aria-label={`${formatUsdc(p.amount)} USDC, ${p.note || "no note"}, ${FILTER_LABEL[p.status].toLowerCase()}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="truncate font-medium">{p.note || "No note"}</p>
          <p className="font-mono text-xs text-ink-soft">to {shortAddress(p.recipient)}</p>
        </div>
        <div className="flex items-center gap-3">
          <p className="flex items-baseline gap-1">
            <span className={cn("font-wide text-xl font-bold tabular-nums", p.status === "cancelled" && "text-ink-soft line-through")} data-testid="entry-amount">
              {formatUsdc(p.amount)}
            </span>
            <span className="text-xs text-ink-soft">USDC</span>
          </p>
          <Status status={p.status} />
        </div>
      </div>

      <ol className="mt-3 space-y-1.5 border-t border-line pt-3 text-sm" aria-label="Payment timeline">
        <Step dot="bg-ink-soft" tx={real ? p.payTx : undefined}>
          Paid by the agent <span className="text-ink-soft">· {clock(p.createdAt)}</span>
        </Step>
        {p.status === "held" && (
          <Step dot="bg-blue" pulse>
            {cancellable ? (
              <>
                Held until {when(p.releaseAt)}{" "}
                <span className="text-ink-soft" data-testid="entry-left">· {now ? `${formatDuration((p.releaseAt - now) / 1000)} left` : "…"}</span>
              </>
            ) : (
              <>The waiting period is over, waiting to be released to the recipient</>
            )}
          </Step>
        )}
        {p.status === "released" && (
          <Step dot="bg-green" tx={real ? p.closeTx : undefined}>
            Released to the recipient <span className="text-ink-soft">· {when(p.closedAt ?? p.releaseAt)}</span>
          </Step>
        )}
        {p.status === "cancelled" && (
          <Step dot="bg-red" tx={real ? p.closeTx : undefined}>
            Cancelled, money returned to your wallet{p.closedAt && <span className="text-ink-soft"> · {when(p.closedAt)}</span>}
          </Step>
        )}
      </ol>

      {cancellable && (
        <CancelControl
          compact
          className="mt-3"
          amountLabel={formatUsdc(p.amount)}
          recipientLabel={shortAddress(p.recipient)}
          onCancel={() => onCancel(p.id)}
        />
      )}
    </article>
  );
}

function Step({ dot, pulse, tx, children }: { dot: string; pulse?: boolean; tx?: string; children: React.ReactNode }) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2">
      <span className={cn("size-2 translate-y-[-1px] rounded-full", dot, pulse && "animate-pulse")} aria-hidden="true" />
      <span>
        {children}
        {tx && (
          <a
            href={`${EXPLORER_TX}${tx}`}
            target="_blank"
            rel="noreferrer"
            className="ml-2 inline-flex items-center gap-0.5 text-xs font-medium whitespace-nowrap text-blue hover:underline"
          >
            view transaction <ArrowUpRight size={12} aria-hidden="true" />
          </a>
        )}
      </span>
    </li>
  );
}
