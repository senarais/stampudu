"use client";

import { useCallback, useEffect, useState } from "react";
import { Bot, KeyRound, PenLine, Send, ShieldCheck } from "lucide-react";
import { useConnection, useSignMessage } from "wagmi";
import { Button } from "@/components/ui/button";
import {
  Snippet,
  SnippetCopyButton,
  SnippetHeader,
  SnippetTabsContent,
  SnippetTabsList,
  SnippetTabsTrigger,
} from "@/components/ui/snippet";
import { AnimatedSpan, Terminal } from "@/components/ui/terminal";
import { Stamp } from "@/components/stamp/stamp";
import { useMode } from "@/lib/mode";
import { useNow } from "@/lib/use-now";
import { announcePaymentsChanged, asPayments, callTool, PAYMENTS_CHANGED } from "@/lib/mcp-call";
import { CancelControl, useCancelPayment } from "@/components/app/cancel-payment";
import {
  claudeCodeCommand,
  cleanLabel,
  mcpJsonConfig,
  mcpUrl,
  newDemoToken,
  tokenMessage,
} from "@/lib/agent-token";
import { decimalToUsdc } from "@/lib/usdc";
import { formatUsdc, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useStored } from "@/lib/local-store";
import { fromStored, parseDemoLimits, sameLimits } from "@/lib/mandate";
import { agentErrorToIndonesian } from "@/lib/agent-errors";
import { NumberTicker } from "@/components/ui/number-ticker";
import { DEMO_AGENT_KEY, DEMO_MANDATE_KEY, REAL_MANDATE_KEY } from "@/components/app/mandate-panel";
import type { PaymentView } from "@/lib/server/types";

const DEMO_RECIPIENT = "0x5ea7000000000000000000000000000000000e05";

type AgentToken = { token: string; label: string };

/** Bagian "Hubungkan AI agent": buat token agent, salin konfigurasi MCP, lalu coba bayar seperti agent. */
export function AgentPanel() {
  const { mode, ready } = useMode();
  if (!ready) return <Shell className="h-64 animate-pulse" />;
  return mode === "demo" ? <DemoAgent /> : <RealAgent />;
}

function Shell({
  className,
  children,
}: {
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-[var(--radius-btn)] border border-line bg-surface p-6",
        className,
      )}
      data-testid="agent-panel"
    >
      {children}
    </section>
  );
}

function Heading({ demo }: { demo: boolean }) {
  return (
    <div className="max-w-2xl">
      <p className="flex items-center gap-2 text-sm font-medium text-blue">
        <Bot size={16} /> Untuk AI agent
      </p>
      <h2 className="mt-1 font-wide text-2xl font-bold">
        Hubungkan AI agent lewat MCP
      </h2>
      <p className="mt-2 text-ink-soft">
        Agent menyambung ke server MCP Stampudu dengan token agent, bukan API
        key dompet. Setiap kali agent membayar, uangnya ditahan dulu dan kamu
        masih bisa membatalkannya.
        {demo &&
          " Di mode contoh semuanya data karangan, tidak ada uang atau blockchain yang dipakai."}
      </p>
    </div>
  );
}

// ------------------------------------------------------------------ mode contoh

function DemoAgent() {
  const [raw, setRaw] = useStored(DEMO_AGENT_KEY);
  const [mandateRaw] = useStored(DEMO_MANDATE_KEY);
  const [label, setLabel] = useState("Agen Riset");
  const mandate = fromStored(mandateRaw);

  let agent: AgentToken | null = null;
  try {
    const saved = raw ? (JSON.parse(raw) as AgentToken) : null;
    // Token yang dibuat untuk batas izin lain tidak dipakai lagi.
    if (saved?.token && mandate && sameLimits(parseDemoLimits(saved.token), mandate)) agent = saved;
  } catch {}

  const create = () => {
    if (!mandate) return;
    const clean = cleanLabel(label) ?? "Agen contoh";
    setRaw(JSON.stringify({ token: newDemoToken(mandate), label: clean }));
  };

  if (raw === undefined || mandateRaw === undefined) return <Shell className="h-64 animate-pulse" />;

  return (
    <Shell>
      <Heading demo />
      {!mandate ? (
        <p className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4 text-sm text-ink-soft" data-testid="agent-needs-mandate">
          Aktifkan izin bayar otomatis di atas dulu. Token agent selalu terikat ke satu izin, jadi agent tidak bisa membayar
          di luar batasnya.
        </p>
      ) : !agent ? (
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
          <Field label="Nama agent" htmlFor="agent-label">
            <input id="agent-label" className={inputClass} value={label} maxLength={40} onChange={(e) => setLabel(e.target.value)} />
          </Field>
          <Button onClick={create} data-testid="create-token">
            <KeyRound size={16} /> Buat token untuk izin #{mandate.id}
          </Button>
        </div>
      ) : (
        <>
          <TokenBox agent={agent} demo onReset={() => setRaw(null)} />
          <Playground agent={agent} defaultRecipient={DEMO_RECIPIENT} demo />
        </>
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ mode asli

type ServerStatus = {
  ready: boolean;
  missing: string[];
  operator: string | null;
};

function RealAgent() {
  const { setMode } = useMode();
  const { address, status } = useConnection();
  const { signMessageAsync, isPending } = useSignMessage();
  const [server, setServer] = useState<ServerStatus | null>(null);
  const [chosenMandate] = useStored(REAL_MANDATE_KEY);
  const [mandateId, setMandateId] = useState("");
  useEffect(() => {
    if (chosenMandate) setMandateId(chosenMandate);
  }, [chosenMandate]);
  const [label, setLabel] = useState("Agen Riset");
  const [agent, setAgent] = useState<AgentToken | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/status")
      .then((r) => r.json())
      .then((j: { real: ServerStatus }) => setServer(j.real))
      .catch(() => setServer({ ready: false, missing: [], operator: null }));
  }, []);

  const create = async () => {
    setError(null);
    const clean = cleanLabel(label);
    if (!address) return setError("Hubungkan MetaMask dulu di bagian atas.");
    if (!/^[1-9]\d{0,20}$/.test(mandateId.trim()))
      return setError("Isi nomor izin dengan angka, misalnya 1.");
    if (!clean)
      return setError(
        "Nama agent hanya boleh huruf, angka, spasi, titik dan strip.",
      );
    const issuedAt = new Date().toISOString();
    const message = tokenMessage({
      address,
      mandateId: mandateId.trim(),
      label: clean,
      issuedAt,
    });
    let signature: string;
    try {
      signature = await signMessageAsync({ message });
    } catch {
      return setError(
        "Tanda tangan ditolak di MetaMask. Tidak ada yang berubah.",
      );
    }
    setBusy(true);
    try {
      const res = await fetch("/api/agent-tokens", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          address,
          mandateId: mandateId.trim(),
          label: clean,
          issuedAt,
          signature,
        }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok)
        return setError(j.message ?? "Token belum bisa dibuat. Coba lagi.");
      setAgent({ token: j.token, label: clean });
    } finally {
      setBusy(false);
    }
  };

  if (!server) return <Shell className="h-64 animate-pulse" />;

  if (!server.ready) {
    return (
      <Shell>
        <Heading demo={false} />
        <div
          className="mt-6 rounded-[var(--radius-btn)] border border-dashed border-line p-4"
          data-testid="server-not-ready"
        >
          <p className="font-medium">Server MCP mode asli belum disiapkan.</p>
          <p className="mt-1 text-sm text-ink-soft">
            Pengaturan server yang masih kosong:{" "}
            {server.missing.length
              ? server.missing.join(", ")
              : "tidak terbaca"}
            . Sambil menunggu, semua langkah bisa dicoba di mode contoh.
          </p>
          <Button
            variant="secondary"
            className="mt-4"
            onClick={() => setMode("demo")}
          >
            Coba di mode contoh
          </Button>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <Heading demo={false} />
      {agent ? (
        <>
          <TokenBox agent={agent} />
          <Playground agent={agent} defaultRecipient="" />
        </>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-[160px_1fr_auto] sm:items-end">
            <Field label="Nomor izin" htmlFor="mandate-id">
              <input
                id="mandate-id"
                inputMode="numeric"
                className={inputClass}
                placeholder="1"
                value={mandateId}
                onChange={(e) => setMandateId(e.target.value)}
              />
            </Field>
            <Field label="Nama agent" htmlFor="agent-label">
              <input
                id="agent-label"
                className={inputClass}
                value={label}
                maxLength={40}
                onChange={(e) => setLabel(e.target.value)}
              />
            </Field>
            <Button
              onClick={create}
              disabled={status !== "connected" || isPending || busy}
              data-testid="create-token"
            >
              <PenLine size={16} />{" "}
              {isPending
                ? "Menunggu MetaMask…"
                : busy
                  ? "Membuat token…"
                  : "Tanda tangani di MetaMask"}
            </Button>
          </div>
          <p className="mt-3 flex items-start gap-2 text-[13px] text-ink-soft">
            <ShieldCheck size={16} className="mt-px shrink-0 text-green" />
            MetaMask hanya meminta tanda tangan pesan untuk membuktikan
            dompetmu. Tidak ada transaksi, tidak ada biaya, dan private key
            tetap di MetaMask.
            {server.operator &&
              ` Izin harus memberi akses ke operator Stampudu ${shortAddress(server.operator)}.`}
          </p>
          {error && (
            <p className="mt-3 text-sm text-red" role="alert">
              {error}
            </p>
          )}
        </>
      )}
    </Shell>
  );
}

// ------------------------------------------------------------------ bersama

const inputClass =
  "h-10 w-full rounded-[var(--radius-btn)] border border-line bg-surface px-3 text-ink placeholder:text-ink-soft/60 focus-visible:outline-2 focus-visible:outline-blue";

function Field({
  label,
  htmlFor,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-w-0 flex-1 flex-col gap-1.5", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  );
}

function TokenBox({
  agent,
  demo,
  onReset,
}: {
  agent: AgentToken;
  demo?: boolean;
  onReset?: () => void;
}) {
  const [origin, setOrigin] = useState("https://stampudu.vercel.app");
  const [tab, setTab] = useState("claude");
  useEffect(() => setOrigin(window.location.origin), []);
  const command = claudeCodeCommand(origin, agent.token);
  const json = mcpJsonConfig(origin, agent.token);

  return (
    <div className="mt-6" data-testid="token-box">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
        <span className="font-medium">Token untuk {agent.label}</span>
        <span className="font-mono text-ink-soft" data-testid="agent-token">
          {agent.token.slice(0, 14)}…
        </span>
        <span className="text-ink-soft">
          Alamat MCP: <span className="font-mono">{mcpUrl(origin)}</span>
        </span>
        {onReset && (
          <Button
            variant="ghost"
            size="sm"
            className="ml-auto"
            onClick={onReset}
          >
            Buat ulang
          </Button>
        )}
      </div>
      <Snippet value={tab} onValueChange={setTab}>
        <SnippetHeader>
          <SnippetTabsList>
            <SnippetTabsTrigger value="claude">Claude Code</SnippetTabsTrigger>
            <SnippetTabsTrigger value="json">
              JSON (Claude Desktop, Cursor)
            </SnippetTabsTrigger>
          </SnippetTabsList>
          <SnippetCopyButton value={tab === "claude" ? command : json} />
        </SnippetHeader>
        <SnippetTabsContent value="claude">
          <pre
            className="whitespace-pre-wrap break-all"
            data-testid="claude-command"
          >
            {command}
          </pre>
        </SnippetTabsContent>
        <SnippetTabsContent value="json">
          <pre className="overflow-x-auto">{json}</pre>
        </SnippetTabsContent>
      </Snippet>
      <p className="mt-2 text-[13px] text-ink-soft">
        {demo
          ? "Token contoh hanya bisa memakai data karangan. Aman dibagikan."
          : "Simpan token ini sekarang: Stampudu hanya menyimpan sidiknya dan tidak bisa menunjukkannya lagi. Siapa pun yang memegang token bisa membayar sampai batas izinmu."}
      </p>
    </div>
  );
}

type LogLine = { id: number; kind: "out" | "in" | "err"; text: string };

function Playground({
  agent,
  defaultRecipient,
  demo,
}: {
  agent: AgentToken;
  defaultRecipient: string;
  demo?: boolean;
}) {
  const now = useNow();
  const [recipient, setRecipient] = useState(defaultRecipient);
  const [amount, setAmount] = useState("4.20");
  const [note, setNote] = useState("Langganan API data");
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogLine[]>([]);
  const [payments, setPayments] = useState<PaymentView[]>([]);

  const push = (kind: LogLine["kind"], text: string) =>
    setLog((l) => [
      ...l.slice(-30),
      { id: Date.now() + Math.random(), kind, text },
    ]);

  const [limit, setLimit] = useState<{ remaining: number; perPayment: string } | null>(null);

  const refresh = useCallback(async () => {
    const [r, l] = await Promise.all([
      callTool(agent.token, "list_payments", { limit: 6 }),
      callTool(agent.token, "get_spending_limit", {}),
    ]);
    if (r.ok) setPayments(asPayments(r.data));
    if (l.ok) {
      const d = l.data as { remaining_usdc?: string; max_per_payment_usdc?: string };
      if (d.remaining_usdc) setLimit({ remaining: Number(d.remaining_usdc), perPayment: d.max_per_payment_usdc ?? "" });
    }
  }, [agent.token]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Pembatalan bisa datang dari bagian lain halaman (Masa tunggu), jadi muat ulang setiap ada perubahan.
  useEffect(() => {
    const on = () => void refresh();
    window.addEventListener(PAYMENTS_CHANGED, on);
    return () => window.removeEventListener(PAYMENTS_CHANGED, on);
  }, [refresh]);

  const cancel = useCancelPayment({ demo: !!demo, token: agent.token });

  const pay = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^0x[0-9a-fA-F]{40}$/.test(recipient.trim()))
      return push("err", "Alamat penerima harus 0x diikuti 40 karakter.");
    const amt = amount.trim().replace(",", ".");
    if (!decimalToUsdc(amt))
      return push("err", "Nominal harus angka, misalnya 4.20");
    setBusy(true);
    push(
      "out",
      `${agent.label} → tools/call pay { recipient: ${shortAddress(recipient.trim())}, amount_usdc: "${amt}" }`,
    );
    const r = await callTool(agent.token, "pay", {
      recipient: recipient.trim(),
      amount_usdc: amt,
      note: note.trim(),
    });
    if (r.ok) {
      const p = r.data as unknown as PaymentView;
      push("in", `← dibayar otomatis tanpa persetujuan: ${p.amount_usdc} USDC ditahan sampai ${new Date(p.release_at).toLocaleString("id-ID")}`);
      await refresh();
      announcePaymentsChanged();
    } else {
      push("err", `← ditolak: ${agentErrorToIndonesian(r.text)}`);
    }
    setBusy(false);
  };

  return (
    <div className="mt-8">
      <div>
        <h3 className="font-wide text-lg font-bold">
          Coba bayar sebagai agent
        </h3>
        <p className="mt-1 text-sm text-ink-soft">
          Tombol ini mengirim permintaan yang sama persis dengan AI agent ke
          server MCP. Pembayarannya langsung jalan tanpa menunggu persetujuanmu, selama masih di dalam batas izin.
          {!demo &&
            " Di mode asli, USDC test di dompetmu benar-benar ditahan di kontrak."}
        </p>
        {limit && (
          <p className="mt-3 inline-flex flex-wrap items-baseline gap-x-2 rounded-[var(--radius-btn)] bg-blue-soft px-3 py-2 text-sm" data-testid="budget-left">
            <span className="text-ink-soft">Sisa batas izin</span>
            <NumberTicker value={limit.remaining} decimalPlaces={2} className="font-wide text-lg font-bold text-ink" />
            <span className="text-ink-soft">USDC · maks {Number(limit.perPayment).toLocaleString("id-ID", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} per bayar</span>
          </p>
        )}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <form className="grid content-start gap-3" onSubmit={pay}>
            <Field label="Alamat penerima" htmlFor="pay-recipient">
              <input
                id="pay-recipient"
                className={cn(inputClass, "font-mono text-sm")}
                placeholder="0x…"
                value={recipient}
                onChange={(e) => setRecipient(e.target.value)}
              />
            </Field>
            <div className="grid grid-cols-[120px_1fr] gap-3">
              <Field label="USDC" htmlFor="pay-amount">
                <input
                  id="pay-amount"
                  inputMode="decimal"
                  className={inputClass}
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </Field>
              <Field label="Catatan" htmlFor="pay-note">
                <input
                  id="pay-note"
                  className={inputClass}
                  maxLength={31}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
            </div>
            <Button type="submit" disabled={busy} data-testid="agent-pay">
              <Send size={16} /> {busy ? "Mengirim…" : "Kirim lewat MCP"}
            </Button>
          </form>
          <Terminal
            sequence={false}
            title="log MCP"
            className="h-auto lg:min-h-full"
          >
            {log.length === 0 ? (
              <AnimatedSpan className="text-ink-soft">
                Belum ada permintaan. Isi form lalu kirim.
              </AnimatedSpan>
            ) : (
              log.map((l) => (
                <AnimatedSpan
                  key={l.id}
                  className={cn(
                    "whitespace-pre-wrap break-words",
                    l.kind === "in" && "text-green",
                    l.kind === "err" && "text-red",
                    l.kind === "out" && "text-ink",
                  )}
                >
                  {l.text}
                </AnimatedSpan>
              ))
            )}
          </Terminal>
        </div>
      </div>
      <div className="mt-8">
        <h3 className="font-wide text-lg font-bold">Pembayaran dari agent</h3>
        <p className="mt-1 text-sm text-ink-soft">
          Diambil lewat tool list_payments. Selama masa tunggu, kamu bisa
          membatalkannya dan uangnya kembali ke dompetmu. Agent tidak punya
          tool untuk membatalkan.
        </p>
        <div
          className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="agent-payments"
        >
          {payments.length === 0 && (
            <p className="text-sm text-ink-soft">Belum ada pembayaran.</p>
          )}
          {payments.map((p) => (
            <Stamp
              key={p.id}
              amount={decimalToUsdc(p.amount_usdc) ?? BigInt(0)}
              recipientName={p.note || "Pembayaran agent"}
              recipient={p.recipient}
              agent={agent.label}
              createdAt={Date.parse(p.created_at)}
              releaseAt={Date.parse(p.release_at)}
              status={p.status}
              now={now}
              cancelAction={
                <CancelControl
                  amountLabel={formatUsdc(decimalToUsdc(p.amount_usdc) ?? BigInt(0))}
                  recipientLabel={shortAddress(p.recipient)}
                  onCancel={() => cancel(p.id)}
                />
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}
