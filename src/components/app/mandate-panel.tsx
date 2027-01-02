"use client";

import { useCallback, useEffect, useState } from "react";
import { CalendarClock, Check, Hourglass, Loader2, ShieldCheck, Wallet, Zap } from "lucide-react";
import { erc20Abi, parseEventLogs, type Address } from "viem";
import { useConnection, usePublicClient, useWriteContract } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { MagicCard } from "@/components/ui/magic-card";
import {
  Choicebox,
  ChoiceboxItem,
  ChoiceboxItemDescription,
  ChoiceboxItemHeader,
  ChoiceboxItemTitle,
} from "@/components/ui/choicebox";
import { readConfig } from "@/lib/config";
import { escrowAbi } from "@/lib/escrow-abi";
import { formatUsdc, shortAddress } from "@/lib/format";
import { useStored, writeStored } from "@/lib/local-store";
import { DELAY_OPTIONS, EXPIRY_OPTIONS, delayLabel, fromStored, parseMandateForm, toStored, type MandateLimits } from "@/lib/mandate";
import { useMode } from "@/lib/mode";
import { useDemoWallet } from "@/lib/demo-wallet";
import { cn } from "@/lib/utils";

export const DEMO_MANDATE_KEY = "stampudu-demo-mandate";
export const DEMO_AGENT_KEY = "stampudu-demo-agent";
/** The live mandate number picked for the agent to use. */
export const REAL_MANDATE_KEY = "stampudu-real-mandate";

/**
 * The "Automatic payment mandate" section: the owner sets limits once, then the agent may pay by itself
 * within them without waiting for approval of each payment. The money is still held during the waiting period.
 */
export function MandatePanel() {
  const { mode, ready } = useMode();
  if (!ready) return <Shell className="h-72 animate-pulse" />;
  return mode === "demo" ? <DemoMandate /> : <RealMandate />;
}

function Shell({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <section className={cn("rounded-[var(--radius-btn)] border border-line bg-surface p-6", className)} data-testid="mandate-panel">
      {children}
    </section>
  );
}

function Heading({ demo }: { demo: boolean }) {
  return (
    <div className="max-w-2xl">
      <p className="flex items-center gap-2 text-sm font-medium text-blue">
        <Zap size={16} /> Automatic payment mandate
      </p>
      <h2 className="mt-1 font-wide text-2xl font-bold">The agent pays by itself, you set the limits</h2>
      <p className="mt-2 text-ink-soft">
        Set the limits once. After that the agent pays right away without waiting for your approval, but it can't go past
        these limits, and every payment is still held for the waiting period so you can still cancel it.
        {demo && " In demo mode the mandate is only stored in this browser."}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ form (used by both modes)

type FormState = { perPayment: string; total: string; delaySeconds: number; days: number };
const DEFAULT_FORM: FormState = { perPayment: "25", total: "100", delaySeconds: 24 * 60 * 60, days: 30 };

const inputClass =
  "h-10 w-full rounded-[var(--radius-btn)] border border-line bg-surface px-3 text-ink tabular-nums focus-visible:outline-2 focus-visible:outline-blue disabled:opacity-60";

function MandateForm({
  disabled,
  busy,
  submitLabel,
  onSubmit,
  footer,
}: {
  disabled?: boolean;
  busy?: boolean;
  submitLabel: React.ReactNode;
  onSubmit: (limits: MandateLimits) => void;
  footer?: React.ReactNode;
}) {
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const r = parseMandateForm(form, Date.now());
    if (!r.ok) return setError(r.error);
    setError(null);
    onSubmit(r.limits);
  };

  return (
    <form onSubmit={submit} className="mt-6" data-testid="mandate-form">
      <MagicCard className="rounded-[var(--radius-btn)]" gradientSize={260}>
        <fieldset disabled={disabled || busy} className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="grid content-start gap-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="mandate-per">
                Max per payment
                <span className="relative">
                  <input id="mandate-per" inputMode="decimal" className={cn(inputClass, "pr-14")} value={form.perPayment} onChange={(e) => set({ perPayment: e.target.value })} />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-soft">USDC</span>
                </span>
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-medium" htmlFor="mandate-total">
                Total limit
                <span className="relative">
                  <input id="mandate-total" inputMode="decimal" className={cn(inputClass, "pr-14")} value={form.total} onChange={(e) => set({ total: e.target.value })} />
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-ink-soft">USDC</span>
                </span>
              </label>
            </div>
            <div>
              <p className="text-sm font-medium" id="mandate-days-label">Mandate valid for</p>
              <Choicebox
                aria-labelledby="mandate-days-label"
                className="mt-1.5 grid-cols-3"
                value={String(form.days)}
                onValueChange={(v) => set({ days: Number(v) })}
              >
                {EXPIRY_OPTIONS.map((o) => (
                  <ChoiceboxItem key={o.days} value={String(o.days)} aria-label={o.label} className="p-2.5" indicatorClassName="hidden sm:grid">
                    <ChoiceboxItemHeader>
                      <ChoiceboxItemTitle className="whitespace-nowrap">{o.label}</ChoiceboxItemTitle>
                    </ChoiceboxItemHeader>
                  </ChoiceboxItem>
                ))}
              </Choicebox>
            </div>
          </div>
          <div>
            <p className="text-sm font-medium" id="mandate-delay-label">Waiting period before the money is released</p>
            <Choicebox
              aria-labelledby="mandate-delay-label"
              className="mt-1.5 grid-cols-2"
              value={String(form.delaySeconds)}
              onValueChange={(v) => set({ delaySeconds: Number(v) })}
            >
              {DELAY_OPTIONS.map((o) => (
                <ChoiceboxItem key={o.seconds} value={String(o.seconds)} aria-label={o.label}>
                  <ChoiceboxItemHeader>
                    <ChoiceboxItemTitle>{o.label}</ChoiceboxItemTitle>
                    <ChoiceboxItemDescription>{o.hint}</ChoiceboxItemDescription>
                  </ChoiceboxItemHeader>
                </ChoiceboxItem>
              ))}
            </Choicebox>
          </div>
        </fieldset>
      </MagicCard>
      {error && <p className="mt-3 text-sm text-red" role="alert">{error}</p>}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <Button type="submit" disabled={disabled || busy} data-testid="mandate-submit">
          {busy ? <Loader2 size={16} className="animate-spin" /> : <ShieldCheck size={16} />} {submitLabel}
        </Button>
        {footer}
      </div>
    </form>
  );
}

// ------------------------------------------------------------------ mandate summary

type MandateView = MandateLimits & { id: string; spent?: bigint; active: boolean };

function MandateSummary({ m, now, actions, highlight }: { m: MandateView; now: number; actions?: React.ReactNode; highlight?: boolean }) {
  const expired = m.expiresAt * 1000 <= now;
  const state = !m.active ? "Revoked" : expired ? "Expired" : "Active";
  const used = m.spent ?? null;
  const pct = used != null && m.totalLimit > BigInt(0) ? Number((used * BigInt(1000)) / m.totalLimit) / 10 : null;
  return (
    <div
      className={cn("rounded-[var(--radius-btn)] border p-4", highlight ? "border-blue bg-blue-soft/40" : "border-line")}
      data-testid="mandate-summary"
      data-mandate-id={m.id}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <p className="font-wide text-lg font-bold">Mandate #{m.id}</p>
        <span
          className={cn(
            "rounded-full px-2 py-0.5 text-xs font-medium",
            state === "Active" ? "bg-green-soft text-green" : "bg-red-soft text-red",
          )}
          data-testid="mandate-state"
        >
          {state}
        </span>
        <div className="ml-auto flex gap-2">{actions}</div>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 text-sm sm:grid-cols-4">
        <Fact icon={<Wallet size={14} />} label="Max per payment" value={`${formatUsdc(m.maxPerPayment)} USDC`} />
        <Fact icon={<ShieldCheck size={14} />} label="Total limit" value={`${formatUsdc(m.totalLimit)} USDC`} />
        <Fact icon={<Hourglass size={14} />} label="Waiting period" value={delayLabel(m.delaySeconds)} />
        <Fact icon={<CalendarClock size={14} />} label="Valid until" value={new Date(m.expiresAt * 1000).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" })} />
      </dl>
      {pct != null && used != null && (
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-line">
            <div className="h-full rounded-full bg-blue" style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
          <p className="mt-1 text-xs text-ink-soft">
            Used {formatUsdc(used)} of {formatUsdc(m.totalLimit)} USDC
          </p>
        </div>
      )}
    </div>
  );
}

function Fact({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div>
      <dt className="flex items-center gap-1.5 text-xs text-ink-soft">{icon} {label}</dt>
      <dd className="mt-0.5 font-medium tabular-nums">{value}</dd>
    </div>
  );
}

export function useClock(intervalMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs]);
  return now;
}

// ------------------------------------------------------------------ demo mode

function DemoMandate() {
  const wallet = useDemoWallet();
  const [raw, setRaw] = useStored(DEMO_MANDATE_KEY);
  const mandate = fromStored(raw);
  const [editing, setEditing] = useState(false);
  const now = useClock();

  if (raw === undefined || !wallet.loaded) return <Shell className="h-72 animate-pulse" />;

  const save = (limits: MandateLimits) => {
    const nextId = mandate ? String(Number(mandate.id) + 1) : "1";
    setRaw(JSON.stringify(toStored(nextId, limits)));
    // An old agent token carries the old limits, so it is made again after the mandate changes.
    writeStored(DEMO_AGENT_KEY, null);
    setEditing(false);
  };
  const revoke = () => {
    setRaw(null);
    writeStored(DEMO_AGENT_KEY, null);
  };

  return (
    <Shell>
      <Heading demo />
      {mandate && !editing ? (
        <div className="mt-6">
          <MandateSummary
            m={{ ...mandate, active: true }}
            now={now}
            highlight
            actions={
              <>
                <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Change limits</Button>
                <Button variant="danger" size="sm" onClick={revoke} data-testid="mandate-revoke">Revoke mandate</Button>
              </>
            }
          />
          <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-soft">
            <Check size={16} className="mt-px shrink-0 text-green" />
            The mandate is active. The agent can now pay by itself through MCP within these limits, without waiting for you.
          </p>
        </div>
      ) : (
        <MandateForm
          disabled={!wallet.address}
          submitLabel={mandate ? "Save new limits" : "Turn on demo mandate"}
          onSubmit={save}
          footer={
            !wallet.address ? (
              <p className="text-sm text-ink-soft">Connect the demo wallet at the top first.</p>
            ) : editing ? (
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
            ) : null
          }
        />
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ live mode

export type ServerStatus = { ready: boolean; missing: string[]; operator: string | null };
type Step = "idle" | "approve" | "create" | "done";

function RealMandate() {
  const { setMode } = useMode();
  const { escrowAddress, usdcAddress, escrowDeployBlock } = readConfig();
  const { address, status, chainId } = useConnection();
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const { writeContractAsync } = useWriteContract();
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [mandates, setMandates] = useState<MandateView[] | null>(null);
  const [selected, setSelected] = useStored(REAL_MANDATE_KEY);
  const [step, setStep] = useState<Step>("idle");
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const now = useClock();

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((j: { real: ServerStatus }) => setServer(j.real))
      .catch(() => setServer({ ready: false, missing: [], operator: null }));
  }, []);

  const connected = status === "connected" && chainId === baseSepolia.id && !!address;

  const load = useCallback(async () => {
    if (!publicClient || !escrowAddress || !address) return;
    try {
      const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
      const fromBlock = escrowDeployBlock ?? (latest > BigInt(9000) ? latest - BigInt(9000) : BigInt(0));
      const logs = await publicClient.getContractEvents({
        address: escrowAddress as Address,
        abi: escrowAbi,
        eventName: "MandateCreated",
        args: { owner: address },
        fromBlock,
        toBlock: "latest",
      });
      const ids = [...new Set(logs.map((l) => l.args.mandateId!))].sort((a, b) => (a > b ? -1 : 1)).slice(0, 10);
      const rows = await Promise.all(
        ids.map(async (id) => {
          const m = await publicClient.readContract({ address: escrowAddress as Address, abi: escrowAbi, functionName: "getMandate", args: [id] });
          return {
            id: id.toString(),
            maxPerPayment: m.maxPerPayment,
            totalLimit: m.totalLimit,
            spent: m.spent,
            delaySeconds: Number(m.delay),
            expiresAt: Number(m.expiresAt),
            active: m.active,
            operator: m.operator,
          };
        }),
      );
      setMandates(rows.filter((r) => !server?.operator || r.operator.toLowerCase() === server.operator.toLowerCase()));
    } catch {
      setMandates([]);
      setError("The mandate list couldn't be read from Base Sepolia. Try reloading the page.");
    }
  }, [publicClient, escrowAddress, address, escrowDeployBlock, server?.operator]);

  useEffect(() => {
    if (connected && server?.ready) void load();
  }, [connected, server?.ready, load]);

  const create = async (limits: MandateLimits) => {
    if (!publicClient || !escrowAddress || !address || !server?.operator) return;
    setError(null);
    try {
      const allowance = await publicClient.readContract({
        address: usdcAddress as Address,
        abi: erc20Abi,
        functionName: "allowance",
        args: [address, escrowAddress as Address],
      });
      if (allowance < limits.totalLimit) {
        setStep("approve");
        const hash = await writeContractAsync({
          address: usdcAddress as Address,
          abi: erc20Abi,
          functionName: "approve",
          args: [escrowAddress as Address, allowance + limits.totalLimit],
          chainId: baseSepolia.id,
        });
        const r = await publicClient.waitForTransactionReceipt({ hash });
        if (r.status !== "success") throw new Error("approve failed");
      }
      setStep("create");
      const hash = await writeContractAsync({
        address: escrowAddress as Address,
        abi: escrowAbi,
        functionName: "createMandate",
        args: [server.operator as Address, limits.maxPerPayment, limits.totalLimit, BigInt(limits.delaySeconds), BigInt(limits.expiresAt)],
        chainId: baseSepolia.id,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("createMandate failed");
      const [ev] = parseEventLogs({ abi: escrowAbi, eventName: "MandateCreated", logs: receipt.logs });
      if (ev) setSelected(ev.args.mandateId.toString());
      setStep("done");
      await load();
    } catch (e) {
      setStep("idle");
      setError(friendly(e));
    }
  };

  const revoke = async (id: string) => {
    if (!publicClient || !escrowAddress) return;
    setError(null);
    setRevoking(id);
    try {
      const hash = await writeContractAsync({
        address: escrowAddress as Address,
        abi: escrowAbi,
        functionName: "revokeMandate",
        args: [BigInt(id)],
        chainId: baseSepolia.id,
      });
      await publicClient.waitForTransactionReceipt({ hash });
      if (selected === id) setSelected(null);
      await load();
    } catch (e) {
      setError(friendly(e));
    } finally {
      setRevoking(null);
    }
  };

  const missing = [...(escrowAddress ? [] : ["NEXT_PUBLIC_ESCROW_ADDRESS"]), ...(server?.missing ?? [])].filter(
    (v, i, a) => a.indexOf(v) === i,
  );

  if (!server) return <Shell className="h-72 animate-pulse" />;

  if (!escrowAddress || !server.ready || !server.operator) {
    return (
      <Shell>
        <Heading demo={false} />
        <div className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4" data-testid="mandate-not-ready">
          <p className="font-medium">A live automatic payment mandate can't be created yet.</p>
          <p className="mt-1 text-sm text-ink-soft">
            Settings still empty: {missing.length ? missing.join(", ") : "unreadable"}. Meanwhile, try
            the flow in demo mode.
          </p>
          <Button variant="secondary" className="mt-4" onClick={() => setMode("demo")}>Try it in demo mode</Button>
        </div>
      </Shell>
    );
  }

  const active = (mandates ?? []).filter((m) => m.active && m.expiresAt * 1000 > now);
  const others = (mandates ?? []).filter((m) => !active.includes(m));

  return (
    <Shell>
      <Heading demo={false} />
      {connected && mandates && mandates.length > 0 && (
        <div className="mt-6 grid gap-3" data-testid="mandate-list">
          {[...active, ...others].map((m) => (
            <MandateSummary
              key={m.id}
              m={m}
              now={now}
              highlight={selected === m.id}
              actions={
                m.active && m.expiresAt * 1000 > now ? (
                  <>
                    {selected === m.id ? (
                      <span className="self-center text-xs font-medium text-blue">Used by the agent</span>
                    ) : (
                      <Button variant="secondary" size="sm" onClick={() => setSelected(m.id)}>Use for the agent</Button>
                    )}
                    <Button variant="danger" size="sm" disabled={revoking === m.id} onClick={() => revoke(m.id)}>
                      {revoking === m.id ? "Revoking…" : "Revoke mandate"}
                    </Button>
                  </>
                ) : null
              }
            />
          ))}
        </div>
      )}
      <MandateForm
        disabled={!connected}
        busy={step === "approve" || step === "create"}
        submitLabel={
          step === "approve" ? "Approve USDC in MetaMask…" : step === "create" ? "Create mandate in MetaMask…" : "Create mandate in MetaMask"
        }
        onSubmit={create}
        footer={
          !connected ? (
            <p className="text-sm text-ink-soft">Connect MetaMask on Base Sepolia at the top first.</p>
          ) : (
            <p className="text-[13px] text-ink-soft">
              MetaMask may ask for two confirmations: a USDC allowance for the Stampudu contract, then the automatic payment
              mandate for operator {shortAddress(server.operator)}. The only cost is testnet gas.
            </p>
          )
        }
      />
      {step === "done" && !error && (
        <p className="mt-3 text-sm text-green" data-testid="mandate-created">Mandate created and picked for the agent below.</p>
      )}
      {error && <p className="mt-3 text-sm text-red" role="alert">{error}</p>}
    </Shell>
  );
}

export function friendly(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/rejected|denied|4001/i.test(msg)) return "The request was rejected in MetaMask. Nothing changed.";
  if (/insufficient funds|gas/i.test(msg)) return "Not enough test ETH for gas on Base Sepolia.";
  if (/BadLimits|BadDelay/.test(msg)) return "The contract refused the limits. Check the numbers again.";
  return "The transaction didn't go through. Try again.";
}
