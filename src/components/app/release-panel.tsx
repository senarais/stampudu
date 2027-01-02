"use client";

import { forwardRef, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUpRight, CalendarClock, Hourglass, Loader2, Send, Store, Wallet } from "lucide-react";
import { hexToString, type Address } from "viem";
import { useConnection, usePublicClient, useWriteContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { NumberTicker } from "@/components/ui/number-ticker";
import { Button } from "@/components/ui/button";
import { DEMO_AGENT_KEY, friendly } from "@/components/app/mandate-panel";
import { readConfig } from "@/lib/config";
import { escrowAbi } from "@/lib/escrow-abi";
import { formatUsdc, shortAddress } from "@/lib/format";
import { useStored } from "@/lib/local-store";
import { announcePaymentsChanged, asPayments, callTool, PAYMENTS_CHANGED } from "@/lib/mcp-call";
import { decimalToUsdc } from "@/lib/usdc";
import { useMode } from "@/lib/mode";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/** One payment whose waiting period is over: already released, or waiting for the next scheduler run. */
type ForwardRow = {
  id: string;
  amount: bigint;
  recipient: string;
  note: string;
  releaseAt: number;
  status: "released" | "due";
  txHash?: string;
};

type SchedulerInfo =
  | { kind: "demo" }
  | { kind: "loading" }
  | { kind: "missing"; missing: string[] }
  | { kind: "ready"; lastRun: { ran_at: string; released: number; error: string | null } | null };

/**
 * The "Automatic release" section: if the owner doesn't cancel, the money goes to the recipient by itself
 * once the waiting period ends. In live mode, the Supabase scheduler calls releaseMany() on the contract every minute.
 */
export function ReleasePanel() {
  const { mode, ready } = useMode();
  if (!ready) return <Shell className="h-72 animate-pulse" />;
  return mode === "demo" ? <DemoRelease /> : <RealRelease />;
}

function Shell({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <section className={cn("rounded-[var(--radius-btn)] border border-line bg-surface p-6", className)} data-testid="release-panel">
      {children}
    </section>
  );
}

function Heading() {
  return (
    <div className="max-w-2xl">
      <p className="flex items-center gap-2 text-sm font-medium text-blue">
        <Send size={16} /> Automatic release
      </p>
      <h2 className="mt-1 font-wide text-2xl font-bold">Leave it, and the money arrives by itself</h2>
      <p className="mt-2 text-sm text-ink-soft">
        You don't need to press anything. Once the waiting period ends and the payment wasn't cancelled, the scheduler sends
        the money from the contract to the recipient. It can only go to the recipient recorded when the agent paid.
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ flow diagram (Animated Beam)

const Node = forwardRef<HTMLDivElement, { icon: React.ReactNode; label: string; sub: string; tone?: "blue" | "green" }>(
  ({ icon, label, sub, tone = "blue" }, ref) => (
    <div className="z-10 flex w-20 flex-col items-center gap-1.5 text-center sm:w-28">
      <div
        ref={ref}
        className={cn(
          "flex size-12 items-center justify-center rounded-full border-2 bg-surface shadow-sm sm:size-14",
          tone === "green" ? "border-green text-green" : "border-blue text-blue",
        )}
      >
        {icon}
      </div>
      <p className="text-sm font-semibold leading-tight">{label}</p>
      <p className="text-[11px] leading-tight text-ink-soft">{sub}</p>
    </div>
  ),
);
Node.displayName = "Node";

function FlowDiagram({ waitLabel }: { waitLabel: string }) {
  const box = useRef<HTMLDivElement>(null);
  const a = useRef<HTMLDivElement>(null);
  const b = useRef<HTMLDivElement>(null);
  const c = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={box}
      className="relative flex items-start justify-between rounded-[var(--radius-btn)] border border-line bg-paper px-3 py-5 sm:px-8"
      data-testid="release-flow"
    >
      <Node ref={a} icon={<Wallet size={20} />} label="Your wallet" sub="the agent pays" />
      <Node ref={b} icon={<Hourglass size={20} />} label="Stampudu contract" sub={`held for ${waitLabel}`} />
      <Node ref={c} icon={<Store size={20} />} label="Recipient" sub="released automatically" tone="green" />
      <AnimatedBeam containerRef={box} fromRef={a} toRef={b} duration={3} pathColor="#8a94a6" gradientStartColor="#0052ff" gradientStopColor="#3d7bff" startYOffset={-14} endYOffset={-14} />
      <AnimatedBeam containerRef={box} fromRef={b} toRef={c} duration={3} delay={1.5} pathColor="#8a94a6" gradientStartColor="#3d7bff" gradientStopColor="#1f7a4d" startYOffset={-14} endYOffset={-14} />
    </div>
  );
}

// ------------------------------------------------------------------ shared body

function Body({
  rows,
  scheduler,
  waitLabel,
  onReleaseNow,
}: {
  rows: ForwardRow[] | null;
  scheduler: SchedulerInfo;
  waitLabel: string;
  onReleaseNow?: (id: string) => Promise<string | null>;
}) {
  const released = (rows ?? []).filter((r) => r.status === "released").sort((x, y) => y.releaseAt - x.releaseAt);
  const due = (rows ?? []).filter((r) => r.status === "due").sort((x, y) => x.releaseAt - y.releaseAt);
  const total = released.reduce((s, r) => s + r.amount, BigInt(0));

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-4">
        <FlowDiagram waitLabel={waitLabel} />
        <SchedulerLine info={scheduler} />
      </div>

      <div className="min-w-0" data-testid="released-list">
        <p className="text-sm text-ink-soft">Already released to recipients</p>
        <p className="flex items-baseline gap-2">
          <NumberTicker
            key={total.toString()}
            value={Number(total) / 1_000_000}
            startValue={0}
            decimalPlaces={2}
            className="font-wide text-3xl font-extrabold"
            data-testid="released-total"
          />
          <span className="text-sm text-ink-soft">USDC · {released.length} {released.length === 1 ? "payment" : "payments"}</span>
        </p>

        {due.length > 0 && (
          <div className="mt-4 space-y-2" data-testid="due-list">
            {due.map((r) => (
              <DueRow key={r.id} r={r} onReleaseNow={onReleaseNow} />
            ))}
          </div>
        )}

        {rows === null ? (
          <div className="mt-4 h-24 animate-pulse rounded-[var(--radius-btn)] bg-paper" />
        ) : released.length === 0 ? (
          <p className="mt-4 rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="released-empty">
            No payments released yet.
          </p>
        ) : (
          <ul className="mt-4 space-y-2">
            {released.slice(0, 6).map((r) => (
              <ReleasedRow key={r.id} r={r} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function when(ms: number) {
  return new Date(ms).toLocaleString("en-US", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function ReleasedRow({ r }: { r: ForwardRow }) {
  return (
    <li className="rounded-[var(--radius-btn)] border border-line bg-surface p-3" data-testid="released-row">
      <div className="flex items-baseline gap-3">
        <p className="font-wide text-lg font-bold tabular-nums">{formatUsdc(r.amount)}</p>
        <p className="text-xs text-ink-soft">USDC</p>
        <p className="min-w-0 flex-1 truncate text-sm">{r.note || "No note"}</p>
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-soft px-2 py-0.5 text-xs font-medium text-green">
          Sent
        </span>
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-ink-soft">
        <span className="font-mono">to {shortAddress(r.recipient)}</span>
        {r.txHash ? (
          <a
            className="inline-flex items-center gap-0.5 text-blue hover:underline"
            href={`https://sepolia.basescan.org/tx/${r.txHash}`}
            target="_blank"
            rel="noreferrer"
          >
            Released {when(r.releaseAt)} <ArrowUpRight size={12} />
          </a>
        ) : (
          <span>Released {when(r.releaseAt)}</span>
        )}
      </p>
    </li>
  );
}

function DueRow({ r, onReleaseNow }: { r: ForwardRow; onReleaseNow?: (id: string) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="rounded-[var(--radius-btn)] border border-blue/40 bg-blue-soft p-3" data-testid="due-row">
      <div className="flex items-baseline gap-3">
        <p className="font-wide text-lg font-bold tabular-nums">{formatUsdc(r.amount)}</p>
        <p className="text-xs text-ink-soft">USDC</p>
        <p className="min-w-0 flex-1 truncate text-sm">{r.note || "No note"}</p>
      </div>
      <p className="mt-1 flex items-center gap-1.5 text-xs text-ink-soft">
        <Loader2 size={12} className="animate-spin text-blue" />
        The waiting period ended {when(r.releaseAt)}. Being released to {shortAddress(r.recipient)}.
      </p>
      {onReleaseNow && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            size="sm"
            variant="secondary"
            disabled={busy}
            data-testid="release-now"
            onClick={async () => {
              setBusy(true);
              setError(null);
              const err = await onReleaseNow(r.id);
              setBusy(false);
              if (err) setError(err);
            }}
          >
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />} Release now
          </Button>
          <span className="text-xs text-ink-soft">Optional. The scheduler will release it too.</span>
        </div>
      )}
      {error && <p className="mt-1.5 text-xs text-red" role="alert">{error}</p>}
    </div>
  );
}

function SchedulerLine({ info }: { info: SchedulerInfo }) {
  let dot = "bg-green";
  let title = "";
  let text = "";
  if (info.kind === "demo") {
    title = "Demo scheduler is on";
    text = "In demo mode, a payment whose waiting period is over is marked sent right away. Pick a 1 minute waiting period above to try it.";
  } else if (info.kind === "loading") {
    dot = "bg-line";
    title = "Checking the scheduler…";
  } else if (info.kind === "missing") {
    dot = "bg-red";
    title = "The scheduler is not set up yet";
    text = `Settings still empty: ${info.missing.join(", ")}. Until they are filled in, a payment whose waiting period is over can be released with the Release now button.`;
  } else if (!info.lastRun) {
    dot = "bg-blue";
    title = "The scheduler is ready, no runs recorded yet";
    text = "The Supabase schedule (pg_cron) calls the release every minute once its migration has run.";
  } else {
    const at = new Date(info.lastRun.ran_at).toLocaleString("en-US", { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" });
    if (info.lastRun.error) {
      dot = "bg-red";
      title = `The last run at ${at} failed`;
      text = info.lastRun.error;
    } else {
      title = "The Supabase scheduler is on";
      text = `Last run ${at}, ${info.lastRun.released} payments released.`;
    }
  }
  return (
    <div className="flex gap-3 rounded-[var(--radius-btn)] border border-line p-3" data-testid="scheduler-status">
      <span className="relative mt-1.5 flex size-2.5 shrink-0">
        {dot === "bg-green" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-green opacity-60" />}
        <span className={cn("relative inline-flex size-2.5 rounded-full", dot)} />
      </span>
      <div className="min-w-0">
        <p className="flex items-center gap-1.5 text-sm font-medium">
          <CalendarClock size={14} className="text-ink-soft" /> {title}
        </p>
        {text && <p className="mt-0.5 text-[13px] text-ink-soft">{text}</p>}
      </div>
    </div>
  );
}

/**
 * Reloads when payments change, right after the nearest waiting period ends, and every 20 seconds while something is pending.
 * When a waiting period ends, or a payment was just released, other parts of the page (agent stamps, held list)
 * are told too, so the status is the same everywhere.
 */
function useRefresh(load: () => void, rows: ForwardRow[] | null, upcoming: number[]) {
  useEffect(() => {
    window.addEventListener(PAYMENTS_CHANGED, load);
    return () => window.removeEventListener(PAYMENTS_CHANGED, load);
  }, [load]);
  const next = upcoming.filter((t) => t > Date.now()).sort((x, y) => x - y)[0];
  useEffect(() => {
    if (!next) return;
    const t = setTimeout(announcePaymentsChanged, Math.min(next - Date.now() + 1500, 2_147_000_000));
    return () => clearTimeout(t);
  }, [next]);
  const releasedCount = rows === null ? null : rows.filter((r) => r.status === "released").length;
  const seen = useRef<number | null>(null);
  useEffect(() => {
    if (releasedCount === null) return;
    if (seen.current !== null && releasedCount > seen.current) announcePaymentsChanged();
    seen.current = releasedCount;
  }, [releasedCount]);
  const hasDue = (rows ?? []).some((r) => r.status === "due");
  useEffect(() => {
    if (!hasDue) return;
    const t = setInterval(load, 20_000);
    return () => clearInterval(t);
  }, [hasDue, load]);
}

// ------------------------------------------------------------------ demo mode

function DemoRelease() {
  const [agentRaw] = useStored(DEMO_AGENT_KEY);
  const [rows, setRows] = useState<ForwardRow[] | null>(null);
  const [upcoming, setUpcoming] = useState<number[]>([]);
  const [waitLabel, setWaitLabel] = useState("the waiting period");

  let token: string | null = null;
  try {
    token = agentRaw ? (JSON.parse(agentRaw) as { token: string }).token : null;
  } catch {}

  const load = useCallback(async () => {
    if (!token) {
      setRows([]);
      setUpcoming([]);
      return;
    }
    const r = await callTool(token, "list_payments", { limit: 50 });
    if (!r.ok) return setRows([]);
    const now = Date.now();
    const list = asPayments(r.data);
    setUpcoming(list.filter((p) => p.status === "held").map((p) => Date.parse(p.release_at)));
    setRows(
      list
        .filter((p) => p.status === "released" || (p.status === "held" && Date.parse(p.release_at) <= now))
        .map((p) => ({
          id: p.id,
          amount: decimalToUsdc(p.amount_usdc) ?? BigInt(0),
          recipient: p.recipient,
          note: p.note,
          releaseAt: Date.parse(p.release_at),
          status: p.status === "released" ? ("released" as const) : ("due" as const),
        })),
    );
    const lim = await callTool(token, "get_spending_limit", {});
    if (lim.ok) {
      const { delayLabel } = await import("@/lib/mandate");
      setWaitLabel(delayLabel(Number(lim.data.waiting_period_seconds)));
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);
  useRefresh(load, rows, upcoming);

  if (agentRaw === undefined) return <Shell className="h-72 animate-pulse" />;
  return (
    <Shell>
      <Heading />
      <Body rows={rows} scheduler={{ kind: "demo" }} waitLabel={waitLabel} />
    </Shell>
  );
}

// ------------------------------------------------------------------ live mode

function RealRelease() {
  const { escrowAddress, escrowDeployBlock } = readConfig();
  const { address, status, chainId } = useConnection();
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const { writeContractAsync } = useWriteContract();
  const [rows, setRows] = useState<ForwardRow[] | null>(null);
  const [upcoming, setUpcoming] = useState<number[]>([]);
  const [scheduler, setScheduler] = useState<SchedulerInfo>({ kind: "loading" });
  const [error, setError] = useState<string | null>(null);
  const connected = status === "connected" && chainId === baseSepolia.id && !!address;

  useEffect(() => {
    let alive = true;
    fetch("/api/status", { cache: "no-store" })
      .then((r) => r.json())
      .then((s: { release?: { ready: boolean; missing: string[]; last_run: { ran_at: string; released: number; error: string | null } | null } }) => {
        if (!alive) return;
        const rel = s.release;
        if (!rel) return setScheduler({ kind: "missing", missing: ["CRON_SECRET"] });
        setScheduler(rel.ready ? { kind: "ready", lastRun: rel.last_run } : { kind: "missing", missing: rel.missing });
      })
      .catch(() => alive && setScheduler({ kind: "missing", missing: ["(server unreachable)"] }));
    return () => {
      alive = false;
    };
  }, []);

  const load = useCallback(async () => {
    if (!publicClient || !escrowAddress || !address) return setRows([]);
    try {
      const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
      const fromBlock = escrowDeployBlock ?? (latest > BigInt(9000) ? latest - BigInt(9000) : BigInt(0));
      const escrow = escrowAddress as Address;
      const held = await publicClient.getContractEvents({ address: escrow, abi: escrowAbi, eventName: "PaymentHeld", args: { payer: address }, fromBlock, toBlock: "latest" });
      const ids = [...new Set(held.map((l) => l.args.paymentId!))].slice(-40);
      const releasedLogs = ids.length
        ? await publicClient.getContractEvents({ address: escrow, abi: escrowAbi, eventName: "PaymentReleased", fromBlock, toBlock: "latest" })
        : [];
      const txOf = new Map(releasedLogs.map((l) => [l.args.paymentId!.toString(), l.transactionHash]));
      const now = Date.now();
      const next: number[] = [];
      const out: ForwardRow[] = [];
      for (const id of ids) {
        const p = await publicClient.readContract({ address: escrow, abi: escrowAbi, functionName: "getPayment", args: [id] });
        const releaseAt = Number(p.releaseAt) * 1000;
        if (p.status === 1 && releaseAt > now) next.push(releaseAt);
        if (p.status !== 3 && !(p.status === 1 && releaseAt <= now)) continue;
        let note = "";
        try {
          note = hexToString(p.memo, { size: 32 }).replace(/\0+$/, "");
        } catch {}
        out.push({
          id: id.toString(),
          amount: p.amount,
          recipient: p.recipient,
          note,
          releaseAt,
          status: p.status === 3 ? "released" : "due",
          txHash: txOf.get(id.toString()),
        });
      }
      setUpcoming(next);
      setRows(out);
      setError(null);
    } catch {
      setRows([]);
      setError("Released payments couldn't be read from Base Sepolia. Try reloading the page.");
    }
  }, [publicClient, escrowAddress, escrowDeployBlock, address]);

  useEffect(() => {
    if (connected) void load();
  }, [connected, load]);
  useRefresh(load, rows, upcoming);

  const releaseNow = useCallback(
    async (id: string): Promise<string | null> => {
      if (!publicClient || !escrowAddress) return "The contract address (NEXT_PUBLIC_ESCROW_ADDRESS) is not set.";
      if (!/^\d{1,78}$/.test(id)) return "Unknown payment number.";
      try {
        const hash = await writeContractAsync({ address: escrowAddress as Address, abi: escrowAbi, functionName: "release", args: [BigInt(id)], chainId: baseSepolia.id });
        const r = await publicClient.waitForTransactionReceipt({ hash });
        if (r.status !== "success") return "The release transaction failed on the network.";
      } catch (e) {
        const text = String((e as Error)?.message ?? "");
        if (text.includes("NotHeld")) {
          announcePaymentsChanged();
          return "The scheduler already released this payment.";
        }
        if (text.includes("StillWaiting")) return "By the blockchain's clock the waiting period isn't over yet. Try again in a moment.";
        return friendly(e);
      }
      announcePaymentsChanged();
      return null;
    },
    [publicClient, escrowAddress, writeContractAsync],
  );

  if (!escrowAddress) {
    return (
      <Shell>
        <Heading />
        <div className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4" data-testid="release-not-ready">
          <p className="font-medium">Live releases can't be read yet.</p>
          <p className="mt-1 text-sm text-ink-soft">Settings still empty: NEXT_PUBLIC_ESCROW_ADDRESS.</p>
        </div>
        <div className="mt-4">
          <SchedulerLine info={scheduler} />
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Heading />
      {!connected ? (
        <p className="mt-6 text-sm text-ink-soft">Connect MetaMask on Base Sepolia at the top first.</p>
      ) : (
        <>
          <Body rows={rows} scheduler={scheduler} waitLabel="the waiting period" onReleaseNow={releaseNow} />
          {error && <p className="mt-3 text-sm text-red" role="alert">{error}</p>}
        </>
      )}
    </Shell>
  );
}
