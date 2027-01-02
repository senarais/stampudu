"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDownIcon, ArrowLeft, ArrowUpIcon, ChevronsUpDownIcon, Search, Undo2 } from "lucide-react";
import type { Address } from "viem";
import { useConnection, usePublicClient } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { BlurFade } from "@/components/ui/blur-fade";
import { Button, buttonClass } from "@/components/ui/button";
import { NumberTicker } from "@/components/ui/number-ticker";
import { CancelControl, useCancelPayment } from "@/components/app/cancel-payment";
import { DEMO_AGENT_KEY } from "@/components/app/mandate-panel";
import { WalletPanel } from "@/components/app/wallet-panel";
import { readConfig } from "@/lib/config";
import { formatDuration, formatUsdc, shortAddress } from "@/lib/format";
import { heldFromView, readHeldPayments, type HeldPayment } from "@/lib/held-payments";
import { useStored } from "@/lib/local-store";
import { asPayments, callTool, PAYMENTS_CHANGED } from "@/lib/mcp-call";
import { useMode } from "@/lib/mode";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/** Under one hour before the cancel deadline, the row is marked "soon". */
const SOON_MS = 60 * 60 * 1000;

type SortKey = "deadline" | "amount" | "paid";
type Sort = { key: SortKey; desc: boolean };

const SORTS: { key: SortKey; label: string; desc: boolean }[] = [
  { key: "deadline", label: "Cancel deadline", desc: false },
  { key: "amount", label: "Amount", desc: true },
  { key: "paid", label: "Paid", desc: true },
];

type Source = {
  /** null while loading. */
  rows: HeldPayment[] | null;
  cancel: (id: string) => Promise<string | null>;
  /** A message when the data can't be read yet (for example empty ENV), or null. */
  blocked: React.ReactNode | null;
  error: string | null;
};

/**
 * The "Cancellable" page: every agent payment whose money is still held and whose cancel deadline hasn't passed,
 * in one place. It can be sorted and searched, and each row has the same cancel button as on the app page.
 */
export function CancellablePage() {
  const { mode, ready } = useMode();
  return (
    <div>
      <Link href="/app" className="inline-flex items-center gap-1.5 text-sm text-ink-soft hover:text-ink">
        <ArrowLeft size={14} /> Back to the app
      </Link>
      <p className="mt-6 flex items-center gap-2 text-sm font-medium text-red">
        <Undo2 size={16} /> Cancellable
      </p>
      <h1 className="mt-1 font-wide text-4xl font-extrabold tracking-tight">Payments you can still cancel</h1>
      <p className="mt-2 max-w-2xl text-ink-soft">
        All agent money that is still held. Once its cancel deadline passes, the money goes to the recipient and the row
        leaves this list.
        {ready && mode === "demo" && " You are looking at demo data."}
      </p>
      <div className="mt-8">{!ready ? <div className="h-72 animate-pulse rounded-[var(--radius-btn)] bg-surface" /> : mode === "demo" ? <DemoList /> : <RealList />}</div>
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

function DemoList() {
  const [agentRaw] = useStored(DEMO_AGENT_KEY);
  const [rows, setRows] = useState<HeldPayment[] | null>(null);
  let token: string | null = null;
  try {
    token = agentRaw ? (JSON.parse(agentRaw) as { token: string }).token : null;
  } catch {}
  const cancel = useCancelPayment({ demo: true, token });

  const load = useCallback(async () => {
    if (!token) return setRows([]);
    const r = await callTool(token, "list_payments", { status: "held", limit: 50 });
    setRows(r.ok ? asPayments(r.data).map(heldFromView) : []);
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
  return <ListView source={{ rows, cancel, blocked, error: null }} />;
}

function RealList() {
  const { setMode } = useMode();
  const { escrowAddress, escrowDeployBlock } = readConfig();
  const { address, status, chainId } = useConnection();
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const [rows, setRows] = useState<HeldPayment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const connected = status === "connected" && chainId === baseSepolia.id && !!address;
  const cancel = useCancelPayment({ demo: false });

  const load = useCallback(async () => {
    if (!publicClient || !escrowAddress || !address) return setRows([]);
    try {
      setRows(await readHeldPayments(publicClient, escrowAddress as Address, address, escrowDeployBlock, 60));
      setError(null);
    } catch {
      setRows([]);
      setError("Held payments couldn't be read from Base Sepolia. Try reloading the page.");
    }
  }, [publicClient, escrowAddress, escrowDeployBlock, address]);
  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);
  useReloadOnChange(load);

  if (!escrowAddress) {
    return (
      <Blocked testId="list-not-ready">
        <p className="font-medium">The live list can't be read yet.</p>
        <p className="mt-1 text-sm text-ink-soft">Settings still empty: NEXT_PUBLIC_ESCROW_ADDRESS.</p>
        <Button variant="secondary" className="mt-4" onClick={() => setMode("demo")}>Try it in demo mode</Button>
      </Blocked>
    );
  }
  if (!connected) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-ink-soft">Connect MetaMask on Base Sepolia to see your payments.</p>
        <WalletPanel />
      </div>
    );
  }
  return <ListView source={{ rows, cancel, blocked: null, error }} />;
}

function Blocked({ children, testId }: { children: React.ReactNode; testId: string }) {
  return (
    <div className="rounded-[var(--radius-btn)] border border-dashed border-line bg-surface p-6" data-testid={testId}>
      {children}
    </div>
  );
}

// ------------------------------------------------------------------ list view

function ListView({ source }: { source: Source }) {
  const now = useNow(1000);
  const [sort, setSort] = useState<Sort>({ key: "deadline", desc: false });
  const [query, setQuery] = useState("");

  const open = useMemo(
    () => (source.rows ?? []).filter((p) => !now || p.releaseAt > now),
    [source.rows, now],
  );
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? open.filter((p) => p.note.toLowerCase().includes(q) || p.recipient.toLowerCase().includes(q)) : open;
    const value = (p: HeldPayment) => (sort.key === "deadline" ? p.releaseAt : sort.key === "paid" ? p.createdAt : Number(p.amount));
    return [...list].sort((a, b) => (sort.desc ? value(b) - value(a) : value(a) - value(b)));
  }, [open, query, sort]);

  if (source.blocked) return <Blocked testId="list-blocked">{source.blocked}</Blocked>;

  const total = open.reduce((s, p) => s + p.amount, BigInt(0));
  const nearest = open.reduce<HeldPayment | null>((m, p) => (!m || p.releaseAt < m.releaseAt ? p : m), null);

  return (
    <div data-testid="cancellable-list">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Stat label="Cancellable">
          <span className="font-wide text-3xl font-extrabold tabular-nums" data-testid="cancellable-count">
            {source.rows === null ? "…" : open.length}
          </span>
          <span className="text-sm text-ink-soft">{open.length === 1 ? "payment" : "payments"}</span>
        </Stat>
        <Stat label="Total money held">
          <NumberTicker
            key={total.toString()}
            value={Number(total) / 1_000_000}
            startValue={0}
            decimalPlaces={2}
            className="font-wide text-3xl font-extrabold"
            data-testid="cancellable-total"
          />
          <span className="text-sm text-ink-soft">USDC</span>
        </Stat>
        <Stat label="Nearest cancel deadline">
          <span className="font-wide text-2xl font-extrabold tabular-nums" data-testid="cancellable-nearest">
            {nearest && now ? formatDuration((nearest.releaseAt - now) / 1000) : "–"}
          </span>
        </Stat>
      </div>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label className="relative min-w-0 flex-1 basis-60">
          <span className="sr-only">Search notes or recipient addresses</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-soft" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search notes or recipient addresses"
            className="h-10 w-full rounded-[var(--radius-btn)] border border-line bg-surface pr-3 pl-9 text-sm outline-none focus-visible:border-blue focus-visible:ring-2 focus-visible:ring-blue/30"
            data-testid="cancellable-search"
          />
        </label>
        <div className="flex items-center gap-1 md:hidden" role="group" aria-label="Sort">
          <span className="mr-1 text-xs text-ink-soft">Sort:</span>
          {SORTS.map((s) => (
            <SortButton key={s.key} def={s} sort={sort} onSort={setSort} />
          ))}
        </div>
      </div>

      {source.error && <p className="mt-3 text-sm text-red" role="alert">{source.error}</p>}

      <div className="mt-4 overflow-hidden rounded-[var(--radius-btn)] border border-line bg-surface">
        {/* Column headers on wide screens, with sort buttons in the style of Kibo UI Table. */}
        <div
          className="hidden grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_auto] items-center gap-4 border-b border-line bg-paper px-4 py-2 text-xs text-ink-soft md:grid"
          role="group"
          aria-label="Sort"
        >
          <SortButton def={SORTS[1]} sort={sort} onSort={setSort} />
          <span>Note and recipient</span>
          <SortButton def={SORTS[2]} sort={sort} onSort={setSort} />
          <SortButton def={SORTS[0]} sort={sort} onSort={setSort} />
          <span className="w-[200px] text-right">Action</span>
        </div>

        {source.rows === null ? (
          <div className="h-40 animate-pulse bg-paper" />
        ) : shown.length === 0 ? (
          <div className="p-8 text-center" data-testid="cancellable-empty">
            <p className="font-medium">{open.length === 0 ? "No payments can be cancelled right now." : "Nothing matches your search."}</p>
            <p className="mt-1 text-sm text-ink-soft">
              {open.length === 0
                ? "As soon as the agent pays, the money shows up here during the waiting period."
                : "Try other words, or clear the search."}
            </p>
          </div>
        ) : (
          <div role="list" aria-label="Payments you can cancel">
            {shown.map((p, i) => (
              <BlurFade key={p.id} delay={Math.min(i, 8) * 0.05} inView>
                <Row p={p} now={now} onCancel={source.cancel} />
              </BlurFade>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-[var(--radius-btn)] border border-line bg-surface p-4">
      <p className="text-sm text-ink-soft">{label}</p>
      <p className="mt-1 flex items-baseline gap-2">{children}</p>
    </div>
  );
}

/** A sort button following the Kibo UI Table column header: arrow up, down, or not sorted. */
function SortButton({ def, sort, onSort }: { def: (typeof SORTS)[number]; sort: Sort; onSort: (s: Sort) => void }) {
  const active = sort.key === def.key;
  const Icon = !active ? ChevronsUpDownIcon : sort.desc ? ArrowDownIcon : ArrowUpIcon;
  return (
    <button
      type="button"
      onClick={() => onSort(active ? { key: def.key, desc: !sort.desc } : { key: def.key, desc: def.desc })}
      className={cn(
        "-ml-2 inline-flex h-8 w-fit items-center gap-1.5 rounded-[var(--radius-btn)] px-2 text-xs transition-colors hover:bg-surface hover:text-ink",
        "focus-visible:outline-2 focus-visible:outline-blue",
        active && "font-semibold text-ink",
      )}
      aria-pressed={active}
      data-testid={`sort-${def.key}`}
    >
      {def.label}
      <Icon size={14} aria-hidden="true" />
    </button>
  );
}

function when(ms: number) {
  return new Date(ms).toLocaleString("en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function Row({ p, now, onCancel }: { p: HeldPayment; now: number | null; onCancel: (id: string) => Promise<string | null> }) {
  const left = now ? p.releaseAt - now : null;
  const soon = left !== null && left < SOON_MS;
  return (
    <div
      role="listitem"
      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 border-b border-line px-4 py-3 last:border-b-0 md:grid-cols-[minmax(0,1.1fr)_minmax(0,2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_auto]"
      data-testid="cancellable-row"
      data-soon={soon ? "true" : "false"}
    >
      <p className="flex items-baseline gap-1.5">
        <span className="font-wide text-lg font-bold tabular-nums" data-testid="row-amount">{formatUsdc(p.amount)}</span>
        <span className="text-xs text-ink-soft">USDC</span>
      </p>
      <p className="order-first col-span-2 min-w-0 md:order-none md:col-span-1">
        <span className="block truncate text-sm font-medium">{p.note || "No note"}</span>
        <span className="block font-mono text-xs text-ink-soft">to {shortAddress(p.recipient)}</span>
      </p>
      <p className="hidden text-xs text-ink-soft md:block">{when(p.createdAt)}</p>
      <p className="text-right text-xs md:text-left">
        <span className={cn("block font-medium tabular-nums", soon ? "text-red" : "text-ink")} data-testid="row-left">
          {left === null ? "…" : `${formatDuration(left / 1000)} left`}
          {soon && <span className="ml-1.5 rounded-full bg-red-soft px-1.5 py-0.5 text-[10px] font-semibold">soon</span>}
        </span>
        <span className="block text-ink-soft">until {when(p.releaseAt)}</span>
      </p>
      <CancelControl
        compact
        className="col-span-2 md:col-span-1 md:w-[200px] md:[&>button]:w-full md:[&>button]:whitespace-nowrap md:data-[testid=cancel-confirm]:col-span-5 md:data-[testid=cancel-confirm]:w-auto"
        amountLabel={formatUsdc(p.amount)}
        recipientLabel={shortAddress(p.recipient)}
        onCancel={() => onCancel(p.id)}
      />
    </div>
  );
}
