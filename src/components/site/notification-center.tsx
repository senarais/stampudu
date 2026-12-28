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

/** Pilihan "tampilkan juga di notifikasi browser" ("on" atau kosong). */
export const BROWSER_NOTICE_KEY = "stampudu-notices-browser";
const TOAST_MS = 8000;
/** Jam di server dan di browser bisa beda beberapa detik; pembayaran sedikit sebelum pengawasan dimulai tetap dianggap baru. */
const CLOCK_SLACK_MS = 10_000;

type Source = {
  /** Dompet atau token yang diawasi, atau null kalau belum ada yang bisa diawasi. */
  scope: string | null;
  /** Kenapa belum ada yang diawasi. */
  hint: string | null;
  load: () => Promise<AgentPayment[] | null>;
  cancel: (id: string) => Promise<string | null>;
  intervalMs: number;
};

/**
 * Notifikasi setiap AI agent membayar (Checklist 8). Lonceng di kepala halaman aplikasi dengan jumlah yang belum dibaca,
 * kartu yang muncul di pojok layar saat agent membayar, daftar notifikasi dengan tombol batal, dan pilihan untuk ikut
 * menampilkannya di notifikasi browser. Kartu notifikasi mengikuti bentuk notifikasi di Magic UI Animated List.
 * Bekerja selama halaman aplikasi terbuka (termasuk di tab lain): mode contoh membaca agent contoh, mode asli membaca
 * event PaymentHeld milik dompet yang terhubung di Base Sepolia.
 */
export function NotificationCenter() {
  const pathname = usePathname();
  const { mode, ready } = useMode();
  if (!pathname?.startsWith("/app")) return null;
  if (!ready) return <Button variant="ghost" size="icon" aria-label="Notifikasi" disabled><Bell size={16} /></Button>;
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
        hint: "Belum ada agent contoh. Buat token agent di bagian \"Hubungkan AI agent lewat MCP\".",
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
          ? "Notifikasi asli butuh alamat kontrak (NEXT_PUBLIC_ESCROW_ADDRESS) yang belum diisi."
          : "Hubungkan MetaMask di Base Sepolia untuk menerima notifikasi pembayaran agent.",
        load,
        cancel,
        intervalMs: 15000,
      }}
    />
  );
}

// ------------------------------------------------------------------ inti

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
    new Notification(`Agent membayar ${formatUsdc(BigInt(n.amount))} USDC`, {
      body: `${n.note || "Tanpa catatan"} · ke ${shortAddress(n.recipient)}. Masih bisa dibatalkan di Stampudu.`,
      tag: `stampudu-${n.id}`,
    });
  } catch {}
}

function ago(ms: number, now: number | null) {
  if (!now) return "";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 45) return "baru saja";
  if (s < 3600) return `${Math.round(s / 60)} mnt lalu`;
  if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
  return new Date(ms).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
}

/** Kartu notifikasi, mengikuti bentuk "Notification" di contoh Magic UI Animated List: ikon berwarna, judul · waktu, keterangan. */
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
              Agent membayar <span className="font-semibold tabular-nums">{formatUsdc(BigInt(n.amount))} USDC</span>
            </span>
            <span className="text-ink-soft">·</span>
            <span className="text-xs text-ink-soft">{ago(n.createdAt, now)}</span>
          </figcaption>
          <p className="truncate text-sm text-ink-soft">
            {n.note || "Tanpa catatan"} · ke <span className="font-mono text-xs">{shortAddress(n.recipient)}</span>
          </p>
          {children}
        </div>
      </div>
    </figure>
  );
}

// ------------------------------------------------------------------ lonceng dan daftar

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
  // Yang belum dibaca saat daftar dibuka tetap disorot selama daftar terbuka.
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
        aria-label={unread ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi"}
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
          aria-label="Notifikasi pembayaran agent"
          tabIndex={-1}
          // Di HP: selebar layar tepat di bawah kepala halaman (backdrop-blur di kepala halaman jadi acuan "fixed").
          className="fixed inset-x-3 top-full z-50 mt-2 max-h-[75vh] overflow-y-auto rounded-[var(--radius-btn)] border border-line bg-paper p-3 shadow-xl outline-none sm:absolute sm:inset-x-auto sm:top-11 sm:right-0 sm:w-[400px]"
          data-testid="notice-panel"
        >
          <div className="flex items-center justify-between gap-2 px-1 pb-2">
            <p className="font-semibold">Notifikasi pembayaran agent</p>
            <Button variant="ghost" size="icon" aria-label="Tutup notifikasi" onClick={() => setOpen(false)}>
              <X size={16} />
            </Button>
          </div>
          {!source.scope ? (
            <p className="rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="notice-hint">
              {source.hint}
            </p>
          ) : items.length === 0 ? (
            <p className="rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="notice-empty">
              Belum ada pembayaran dari agent. Begitu agent membayar, notifikasinya muncul di sini.
            </p>
          ) : (
            <ul className="space-y-2" aria-label="Daftar notifikasi">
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
                            {open && <span className="text-xs text-ink-soft">masih bisa dibatalkan</span>}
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
              <Link href="/app/bisa-dibatalkan" className="text-sm font-medium text-blue hover:underline" onClick={() => setOpen(false)}>
                Semua yang bisa dibatalkan
              </Link>
              <Link href="/app/riwayat" className="text-sm font-medium text-blue hover:underline" onClick={() => setOpen(false)} data-testid="notice-history-link">
                Riwayat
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
  if (state === "unsupported") return <p className="text-xs text-ink-soft">Browser ini tidak mendukung notifikasi.</p>;
  if (state === "denied")
    return <p className="text-xs text-ink-soft">Notifikasi browser diblokir untuk situs ini. Izinnya bisa dibuka lagi di pengaturan situs browser.</p>;
  const active = on && state === "granted";
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
      <span>
        Tampilkan juga di notifikasi browser
        <span className="block text-xs text-ink-soft">Selama Stampudu terbuka, walau di tab lain.</span>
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

// ------------------------------------------------------------------ kartu di pojok layar

function ToastStack({ toasts, onDismiss }: { toasts: PaymentNotice[]; onDismiss: (id: string) => void }) {
  const now = useNow(5000);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  // Kepala halaman memakai backdrop-blur, yang membuat posisi "fixed" ikut kepala halaman. Jadi kartu ditaruh di <body>.
  if (!mounted) return null;
  return createPortal(
    <div
      className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col gap-2 sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[380px]"
      role="status"
      aria-live="polite"
      aria-label="Pemberitahuan baru"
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
          <Link href="/app/bisa-dibatalkan" className={buttonClass("secondary", "sm")} data-testid="notice-toast-open">
            Lihat dan batalkan
          </Link>
          <span className="text-xs text-ink-soft">Uangnya masih ditahan.</span>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          className="absolute top-2.5 right-2.5 rounded-full p-1 text-ink-soft hover:bg-surface hover:text-ink focus-visible:outline-2 focus-visible:outline-blue"
          aria-label="Tutup pemberitahuan"
        >
          <X size={14} />
        </button>
      </NoticeCard>
    </div>
  );
}
