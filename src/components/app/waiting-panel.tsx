"use client";

import { useCallback, useEffect, useState } from "react";
import { CancelControl, useCancelPayment } from "@/components/app/cancel-payment";
import { ArrowRight, Hourglass, Loader2, Save } from "lucide-react";
import { hexToString, type Address } from "viem";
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
import { decimalToUsdc } from "@/lib/usdc";
import { useMode } from "@/lib/mode";
import { useNow } from "@/lib/use-now";
import { cn } from "@/lib/utils";

/** Satu pembayaran yang uangnya masih ditahan. */
export type HeldPayment = { id: string; amount: bigint; recipient: string; note: string; createdAt: number; releaseAt: number };

/**
 * Bagian "Masa tunggu" (Checklist 4): berapa lama uang dari agent ditahan sebelum diteruskan, cara mengubahnya,
 * dan uang yang saat ini masih ditahan beserta kapan masing-masing diteruskan.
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
        <Hourglass size={16} /> Masa tunggu
      </p>
      <h2 className="mt-1 font-wide text-2xl font-bold">Uang ditahan dulu, baru diteruskan</h2>
      <p className="mt-2 text-ink-soft">
        Setiap pembayaran dari agent disimpan di kontrak Stampudu selama masa tunggu. Selama itu uangnya belum sampai ke
        penerima, jadi kamu masih bisa membatalkannya. Setelah masa tunggu habis, baru diteruskan.
      </p>
    </div>
  );
}

function NeedsMandate() {
  return (
    <p className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="waiting-needs-mandate">
      Masa tunggu diatur per izin. Aktifkan izin bayar otomatis di atas dulu, nanti masa tunggunya tampil dan bisa diubah di sini.
    </p>
  );
}

// ------------------------------------------------------------------ dipakai dua mode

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
    : [...DELAY_OPTIONS, { seconds: delaySeconds, label: delayLabel(delaySeconds), hint: "Masa tunggu sekarang" }];

  return (
    <div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="relative min-w-0 overflow-hidden rounded-[var(--radius-btn)] border border-line p-4 sm:p-5">
        <ShineBorder borderWidth={1.5} duration={10} />
        <p className="text-sm text-ink-soft">Masa tunggu izin #{mandateId}</p>
        <p className="mt-1 font-wide text-4xl font-extrabold tracking-tight" data-testid="waiting-current">
          {delayLabel(delaySeconds)}
        </p>
        <p className="mt-2 text-sm text-ink-soft" data-testid="waiting-example">
          Kalau agent membayar sekarang, uangnya baru sampai ke penerima{" "}
          <span className="font-medium text-ink">
            {releaseIfNow ? releaseIfNow.toLocaleString("id-ID", { weekday: "long", hour: "2-digit", minute: "2-digit" }) : "…"}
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
          <p className="text-sm font-medium" id="waiting-choice-label">Ubah masa tunggu</p>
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
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Simpan masa tunggu
            </Button>
            {saved && !saving && !error && choice === delaySeconds && (
              <span className="text-sm text-green" data-testid="waiting-saved">Tersimpan.</span>
            )}
          </div>
          <p className="mt-3 text-[13px] text-ink-soft">
            Berlaku untuk pembayaran berikutnya. Pembayaran yang sudah ditahan tetap memakai waktu lamanya.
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
          <p className="text-sm text-ink-soft">Sedang ditahan</p>
          <p className="flex items-baseline gap-2">
            <NumberTicker
              key={total.toString()}
              value={Number(total) / 1_000_000}
              startValue={0}
              decimalPlaces={2}
              className="font-wide text-3xl font-extrabold"
              data-testid="held-total"
            />
            <span className="text-sm text-ink-soft">USDC · {rows.length} pembayaran</span>
          </p>
        </div>
        {next && now && (
          <p className="text-sm text-ink-soft" data-testid="held-next">
            Paling cepat diteruskan dalam <span className="font-medium text-ink tabular-nums">{formatDuration((next.releaseAt - now) / 1000)}</span>
          </p>
        )}
      </div>

      {held === null ? (
        <div className="mt-4 h-40 animate-pulse rounded-[var(--radius-btn)] bg-paper" />
      ) : rows.length === 0 ? (
        <p className="mt-4 rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="held-empty">
          Belum ada uang yang ditahan. Begitu agent membayar, pembayarannya muncul di sini dengan sisa masa tunggunya.
        </p>
      ) : (
        <AnimatedList delay={120} className="mt-4 items-stretch gap-2">
          {/* Animated List menampilkan anak terakhir paling atas, jadi urutannya dibalik. */}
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
        <p className="min-w-0 flex-1 truncate text-sm">{p.note || "Tanpa catatan"}</p>
        <p className="hidden shrink-0 items-center gap-1 font-mono text-xs text-ink-soft sm:flex">
          <ArrowRight size={12} /> {shortAddress(p.recipient)}
        </p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line" aria-hidden="true">
        <div className="h-full rounded-full bg-blue transition-[width] duration-1000" style={{ width: `${pct}%` }} />
      </div>
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-ink-soft">
        <span>
          <span className="font-mono sm:hidden">ke {shortAddress(p.recipient)} · </span>
          Diteruskan {new Date(p.releaseAt).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
        </span>
        <span className="tabular-nums" data-testid="held-left">
          sisa {now ? formatDuration((p.releaseAt - now) / 1000) : "…"} dari {delayLabel(Math.round(span / 1000))}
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

function fromView(p: { id: string; amount_usdc: string; recipient: string; note: string; created_at: string; release_at: string }): HeldPayment {
  return {
    id: p.id,
    amount: decimalToUsdc(p.amount_usdc) ?? BigInt(0),
    recipient: p.recipient,
    note: p.note,
    createdAt: Date.parse(p.created_at),
    releaseAt: Date.parse(p.release_at),
  };
}

function usePaymentsChanged(cb: () => void) {
  useEffect(() => {
    window.addEventListener(PAYMENTS_CHANGED, cb);
    return () => window.removeEventListener(PAYMENTS_CHANGED, cb);
  }, [cb]);
}

// ------------------------------------------------------------------ mode contoh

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
    setHeld(r.ok ? asPayments(r.data).map(fromView) : []);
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
    // Token contoh membawa batas izin, jadi ikut diperbarui. Bagian acaknya tetap, pembayaran yang ada tidak hilang.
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
          saveNote="Di mode contoh, token agent ikut diperbarui otomatis."
        />
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ mode asli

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
      const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
      const fromBlock = escrowDeployBlock ?? (latest > BigInt(9000) ? latest - BigInt(9000) : BigInt(0));
      const logs = await publicClient.getContractEvents({
        address: escrowAddress as Address,
        abi: escrowAbi,
        eventName: "PaymentHeld",
        args: { payer: address },
        fromBlock,
        toBlock: "latest",
      });
      const ids = [...new Set(logs.map((l) => l.args.paymentId!))].slice(-30);
      const rows = await Promise.all(
        ids.map(async (id): Promise<HeldPayment | null> => {
          const p = await publicClient.readContract({ address: escrowAddress as Address, abi: escrowAbi, functionName: "getPayment", args: [id] });
          if (p.status !== 1) return null; // 1 = masih ditahan
          let note = "";
          try {
            note = hexToString(p.memo, { size: 32 }).replace(/\0+$/, "");
          } catch {}
          return { id: id.toString(), amount: p.amount, recipient: p.recipient, note, createdAt: Number(p.createdAt) * 1000, releaseAt: Number(p.releaseAt) * 1000 };
        }),
      );
      setHeld(rows.filter((r) => r !== null));
    } catch {
      setHeld([]);
      setError("Pembayaran yang ditahan belum bisa dibaca dari Base Sepolia. Coba muat ulang halaman.");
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
      if (r.status !== "success") throw new Error("updateMandate gagal");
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
          <p className="font-medium">Masa tunggu asli belum bisa dibaca.</p>
          <p className="mt-1 text-sm text-ink-soft">Pengaturan yang masih kosong: NEXT_PUBLIC_ESCROW_ADDRESS.</p>
          <Button variant="secondary" className="mt-4" onClick={() => setMode("demo")}>Coba di mode contoh</Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Heading />
      {!connected ? (
        <p className="mt-6 text-sm text-ink-soft">Hubungkan MetaMask di Base Sepolia di bagian atas dulu.</p>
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
          saveNote="MetaMask meminta satu konfirmasi, biayanya hanya gas testnet."
        />
      )}
    </Shell>
  );
}
