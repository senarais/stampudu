"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence } from "motion/react";
import { Bell, BellRing, Bot, X } from "lucide-react";
import type { Address } from "viem";
import { useConnection, usePublicClient } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { AnimatedListItem } from "@/components/ui/animated-list";
import { Button, buttonClass } from "@/components/ui/button";
import { Status } from "@/components/ui/status";
import { CancelControl, useCancelPayment } from "@/components/app/cancel-payment";
import { DEMO_AGENT_KEY } from "@/components/app/mandate-panel";
import { readConfig } from "@/lib/config";
import { formatUsdc, shortAddress } from "@/lib/format";
import { paymentFromView, readAgentPayments, type AgentPayment } from "@/lib/held-payments";
import { useStored, writeStored } from "@/lib/local-store";
import { asPayments, callTool, PAYMENTS_CHANGED } from "@/lib/mcp-call";
import { useMode } from "@/lib/mode";
import { markAllRead, mergeNotices, parseStore, unreadCount, type PaymentNotice } from "@/lib/notifications";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/** The "also show as browser notifications" choice ("on" or empty). */
export const BROWSER_NOTICE_KEY = "stampudu-notices-browser";
const TOAST_MS = 8000;
/** The server and browser clocks can differ by a few seconds; a payment just before watching started still counts as new. */
const CLOCK_SLACK_MS = 10_000;

type Source = {
  /** The wallet or token being watched, or null when there is nothing to watch yet. */
  scope: string | null;
  /** Why nothing is being watched yet. */
  hint: string | null;
  load: () => Promise<AgentPayment[] | null>;
  cancel: (id: string) => Promise<string | null>;
  intervalMs: number;
};

/**
 * A notification every time an AI agent pays. A bell in the app header with the unread count, a card in the
 * corner of the screen when the agent pays, a notification list with a cancel button, and a choice to also show them
 * as browser notifications. The notification card follows the notification shape in Magic UI Animated List.
 * Works while the app page is open (in another tab too): demo mode reads the demo agent, live mode reads the
 * PaymentHeld events of the connected wallet on Base Sepolia.
 */
export function NotificationCenter() {
  const pathname = usePathname();
  const { mode, ready } = useMode();
  if (!pathname?.startsWith("/app")) return null;
  if (!ready) return <Button variant="ghost" size="icon" aria-label="Notifications" disabled><Bell size={16} /></Button>;
  return mode === "demo" ? <DemoSource /> : <RealSource />;
}

function DemoSource() {
  const [agentRaw] = useStored(DEMO_AGENT_KEY);
  let token: string | null = null;
  try {
    token = agentRaw ? (JSON.parse(agentRaw) as { token: string }).token : null;
  } catch {}
  const cancel = useCancelPayment({ demo: true, token });
  const load = useCallback(async () => {
    if (!token) return null;
    const r = await callTool(token, "list_payments", { limit: 50 });
    return r.ok ? asPayments(r.data).map(paymentFromView) : null;
  }, [token]);
  return (
    <Center
      source={{
        scope: token ? `demo:${token.slice(-16)}` : null,
        hint: "No demo agent yet. Create an agent token in the \"Connect an AI agent through MCP\" section.",
        load,
        cancel,
        intervalMs: 4000,
      }}
    />
  );
}

function RealSource() {
  const { escrowAddress, escrowDeployBlock } = readConfig();
  const { address, status, chainId } = useConnection();
  const publicClient = usePublicClient({ chainId: baseSepolia.id });
  const connected = status === "connected" && chainId === baseSepolia.id && !!address;
  const cancel = useCancelPayment({ demo: false });
  const load = useCallback(async () => {
    if (!publicClient || !escrowAddress || !address) return null;
    try {
      return await readAgentPayments(publicClient, escrowAddress as Address, address, escrowDeployBlock, 30);
    } catch {
      return null;
    }
  }, [publicClient, escrowAddress, escrowDeployBlock, address]);
  return (
    <Center
      source={{
        scope: escrowAddress && connected ? `real:${address!.toLowerCase()}` : null,
        hint: !escrowAddress
          ? "Live notifications need the contract address (NEXT_PUBLIC_ESCROW_ADDRESS), which is not set."
          : "Connect MetaMask on Base Sepolia to get agent payment notifications.",
        load,
        cancel,
        intervalMs: 15000,
      }}
    />
  );
}

// ------------------------------------------------------------------ core

function Center({ source }: { source: Source }) {
  const { scope, load, intervalMs } = source;
  const key = `stampudu-notices:${scope ?? "none"}`;
  const [raw] = useStored(key);
  const store = scope ? parseStore(raw) : null;
  const [statuses, setStatuses] = useState<Map<string, AgentPayment>>(new Map());
  const [toasts, setToasts] = useState<PaymentNotice[]>([]);
  const [open, setOpen] = useState(false);
  const [browserPref] = useStored(BROWSER_NOTICE_KEY);
  const busy = useRef(false);

  const poll = useCallback(async () => {
    if (!scope || busy.current) return;
    busy.current = true;
    try {
      const payments = await load();
      if (!payments) return;
      setStatuses(new Map(payments.map((p) => [p.id, p])));
      const prev = parseStore(localStorage.getItem(key));
      const { store: next, fresh } = mergeNotices(prev, payments, Date.now() - CLOCK_SLACK_MS);
      if (!prev || fresh.length || next.items.length !== prev.items.length) writeStored(key, JSON.stringify(next));
      if (fresh.length) {
        setToasts((t) => [...fresh.slice().reverse(), ...t].slice(0, 3));
        if (localStorage.getItem(BROWSER_NOTICE_KEY) === "on") fresh.forEach(showBrowserNotice);
      }
    } finally {
      busy.current = false;
    }
  }, [scope, key, load]);

  useEffect(() => {
    if (!scope) return;
    void poll();
    const t = setInterval(() => void poll(), intervalMs);
    const onChange = () => void poll();
    window.addEventListener(PAYMENTS_CHANGED, onChange);
    return () => {
      clearInterval(t);
      window.removeEventListener(PAYMENTS_CHANGED, onChange);
    };
  }, [scope, poll, intervalMs]);

  const unread = unreadCount(store);
  const dismiss = useCallback((id: string) => setToasts((t) => t.filter((n) => n.id !== id)), []);

  return (
    <>
      <BellMenu
        open={open}
        setOpen={setOpen}
        unread={unread}
        items={store?.items ?? []}
        statuses={statuses}
        source={source}
        browserPref={browserPref === "on"}
        onOpened={() => store && unread > 0 && writeStored(key, JSON.stringify(markAllRead(store)))}
      />
      <ToastStack toasts={toasts} onDismiss={dismiss} />
    </>
  );
}

function showBrowserNotice(n: PaymentNotice) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    new Notification(`Agent paid ${formatUsdc(BigInt(n.amount))} USDC`, {
      body: `${n.note || "No note"} · to ${shortAddress(n.recipient)}. You can still cancel it in Stampudu.`,
      tag: `stampudu-${n.id}`,
    });
  } catch {}
}

function ago(ms: number, now: number | null) {
  if (!now) return "";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString("en-US", { day: "numeric", month: "short" });
}

/** The notification card, following the "Notification" shape in the Magic UI Animated List example: colored icon, title · time, description. */
function NoticeCard({ n, now, unread, children, className }: { n: PaymentNotice; now: number | null; unread?: boolean; children?: React.ReactNode; className?: string }) {
  return (
    <figure
      className={cn(
        "relative w-full overflow-hidden rounded-2xl border border-line bg-surface p-3.5",
        "[box-shadow:0_0_0_1px_rgba(0,0,0,.03),0_2px_4px_rgba(0,0,0,.05),0_12px_24px_rgba(0,0,0,.05)]",
        unread && "border-blue/40 bg-blue-soft/40",
        className,
      )}
      data-testid="notice-card"
      data-unread={unread ? "true" : "false"}
    >
      <div className="flex items-start gap-3">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-blue text-white">
          <Bot size={18} aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <figcaption className="flex flex-wrap items-baseline gap-x-1 text-sm font-medium">
            <span>
              Agent paid <span className="font-semibold tabular-nums">{formatUsdc(BigInt(n.amount))} USDC</span>
            </span>
            <span className="text-ink-soft">·</span>
            <span className="text-xs text-ink-soft">{ago(n.createdAt, now)}</span>
          </figcaption>
          <p className="truncate text-sm text-ink-soft">
            {n.note || "No note"} · to <span className="font-mono text-xs">{shortAddress(n.recipient)}</span>
          </p>
          {children}
        </div>
      </div>
    </figure>
  );
}

// ------------------------------------------------------------------ bell and list

function BellMenu({
  open,
  setOpen,
  unread,
  items,
  statuses,
  source,
  browserPref,
  onOpened,
}: {
  open: boolean;
  setOpen: (v: boolean) => void;
  unread: number;
  items: PaymentNotice[];
  statuses: Map<string, AgentPayment>;
  source: Source;
  browserPref: boolean;
  onOpened: () => void;
}) {
  const panelId = useId();
  const wrap = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const now = useNow(open ? 1000 : 30_000);
  // What was unread when the list opened stays highlighted while the list is open.
  const [highlight, setHighlight] = useState<Set<string>>(new Set());

  const toggle = () => {
    if (!open) {
      setHighlight(new Set(items.filter((n) => !n.read).map((n) => n.id)));
      onOpened();
    }
    setOpen(!open);
  };

  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        button.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, setOpen]);

  return (
    <div ref={wrap} className="relative">
      <Button
        ref={button}
        variant="ghost"
        size="icon"
        onClick={toggle}
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}
        className="relative"
        data-testid="notice-bell"
      >
        {unread ? <BellRing size={16} /> : <Bell size={16} />}
        {unread > 0 && (
          <span
            className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red px-1 text-[10px] font-bold text-white tabular-nums"
            data-testid="notice-unread"
            aria-hidden="true"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Button>

      {open && (
        <div
          ref={panel}
          id={panelId}
          role="dialog"
          aria-label="Agent payment notifications"
          tabIndex={-1}
          // On phones: full width right under the header (the header's backdrop-blur becomes the "fixed" reference).
          className="fixed inset-x-3 top-full z-50 mt-2 max-h-[75vh] overflow-y-auto rounded-[var(--radius-btn)] border border-line bg-paper p-3 shadow-xl outline-none sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-[400px]"
          data-testid="notice-panel"
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <p className="font-semibold">Agent payment notifications</p>
            <Button variant="ghost" size="icon" aria-label="Close notifications" onClick={() => setOpen(false)}>
              <X size={16} />
            </Button>
          </div>
          {!source.scope ? (
            <p className="rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="notice-hint">
              {source.hint}
            </p>
          ) : items.length === 0 ? (
            <p className="rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="notice-empty">
              No payments from the agent yet. As soon as the agent pays, the notification shows up here.
            </p>
          ) : (
            <ul className="space-y-2" aria-label="Notification list">
              <AnimatePresence initial={false}>
                {items.map((n) => {
                  const p = statuses.get(n.id);
                  const open = p?.status === "held" && now !== null && p.releaseAt > now;
                  return (
                    <li key={n.id}>
                      <AnimatedListItem>
                        <NoticeCard n={n} now={now} unread={highlight.has(n.id)}>
                          <div className="mt-2 flex flex-wrap items-center gap-2">
                            {p && <Status status={p.status} />}
                            {open && <span className="text-xs text-ink-soft">can still be cancelled</span>}
                          </div>
                          {open && (
                            <CancelControl
                              compact
                              className="mt-2"
                              amountLabel={formatUsdc(BigInt(n.amount))}
                              recipientLabel={shortAddress(n.recipient)}
                              onCancel={() => source.cancel(n.id)}
                            />
                          )}
                        </NoticeCard>
                      </AnimatedListItem>
                    </li>
                  );
                })}
              </AnimatePresence>
            </ul>
          )}
          <div className="mt-3 space-y-2 border-t border-line px-1 pt-3">
            <BrowserToggle on={browserPref} />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Link href="/app/cancellable" className="text-sm font-medium text-blue hover:underline" onClick={() => setOpen(false)}>
                Everything you can cancel
              </Link>
              <Link href="/app/history" className="text-sm font-medium text-blue hover:underline" onClick={() => setOpen(false)} data-testid="notice-history-link">
                History
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function BrowserToggle({ on }: { on: boolean }) {
  const [state, setState] = useState<"unsupported" | NotificationPermission | null>(null);
  useEffect(() => {
    setState("Notification" in window ? Notification.permission : "unsupported");
  }, []);
  if (state === null) return null;
  if (state === "unsupported") return <p className="text-xs text-ink-soft">This browser doesn't support notifications.</p>;
  if (state === "denied")
    return <p className="text-xs text-ink-soft">Browser notifications are blocked for this site. You can allow them again in the browser's site settings.</p>;
  const active = on && state === "granted";
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
      <span>
        Also show as browser notifications
        <span className="block text-xs text-ink-soft">While Stampudu is open, even in another tab.</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="size-4 accent-[var(--color-blue)]"
        checked={active}
        onChange={async (e) => {
          if (!e.target.checked) return writeStored(BROWSER_NOTICE_KEY, null);
          const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
          setState(p);
          writeStored(BROWSER_NOTICE_KEY, p === "granted" ? "on" : null);
        }}
        data-testid="notice-browser-toggle"
      />
    </label>
  );
}

// ------------------------------------------------------------------ cards in the screen corner

function ToastStack({ toasts, onDismiss }: { toasts: PaymentNotice[]; onDismiss: (id: string) => void }) {
  const now = useNow(5000);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // The header uses backdrop-blur, which makes "fixed" follow the header. So the cards go in <body>.
  if (!mounted) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px]"
      role="status"
      aria-live="polite"
      aria-label="New notices"
    >
      <AnimatePresence initial={false}>
        {toasts.map((n) => (
          <AnimatedListItem key={n.id}>
            <Toast n={n} now={now} onDismiss={() => onDismiss(n.id)} />
          </AnimatedListItem>
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  );
}

function Toast({ n, now, onDismiss }: { n: PaymentNotice; now: number | null; onDismiss: () => void }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused) return;
    const t = setTimeout(onDismiss, TOAST_MS);
    return () => clearTimeout(t);
  }, [paused, onDismiss]);
  return (
    <div
      className="pointer-events-auto"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      data-testid="notice-toast"
    >
      <NoticeCard n={n} now={now} className="bg-paper pr-10">
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Link href="/app/cancellable" className={buttonClass("secondary", "sm")} data-testid="notice-toast-open">
            View and cancel
          </Link>
          <span className="text-xs text-ink-soft">The money is still held.</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="absolute top-2.5 right-2.5 rounded-full p-1 text-ink-soft hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-blue"
          aria-label="Close notice"
        >
          <X size={14} />
        </button>
      </NoticeCard>
    </div>
  );
}
