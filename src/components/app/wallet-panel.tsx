"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, ShieldCheck, Wallet } from "lucide-react";
import { useConnect, useConnection, useConnectors, useDisconnect, useReadContract, useSwitchChain } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { BorderBeam } from "@/components/ui/border-beam";
import { NetworkChip } from "@/components/site/network-chip";
import { useMode } from "@/lib/mode";
import { useDemoWallet } from "@/lib/demo-wallet";
import { readConfig } from "@/lib/config";
import { erc20BalanceAbi } from "@/lib/wagmi";
import { formatUsdc, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Bagian "Dompet" di halaman aplikasi: hubungkan MetaMask (mode asli) atau dompet contoh (mode contoh). */
export function WalletPanel() {
  const { mode, ready } = useMode();
  if (!ready) return <PanelShell className="h-[188px] animate-pulse" />;
  return mode === "demo" ? <DemoWallet /> : <RealWallet />;
}

function DemoWallet() {
  const wallet = useDemoWallet();
  if (!wallet.address) {
    return (
      <ConnectCard
        title="Hubungkan dompet contoh"
        body="Di mode contoh kamu memakai dompet karangan dengan 250 USDC buatan. Tidak ada MetaMask atau uang sungguhan yang dipakai."
        action={<Button onClick={wallet.connect} data-testid="connect-button"><Wallet size={16} /> Hubungkan dompet contoh</Button>}
      />
    );
  }
  return (
    <ConnectedCard
      address={wallet.address}
      balance={wallet.balance}
      label="Dompet contoh"
      onDisconnect={wallet.disconnect}
    />
  );
}

function RealWallet() {
  const { address, status, chainId } = useConnection();
  const connectors = useConnectors();
  const { connect, isPending, error } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain, isPending: switching, error: switchError } = useSwitchChain();
  const [hasWallet, setHasWallet] = useState<boolean | null>(null);
  const { usdcAddress } = readConfig();

  useEffect(() => {
    const eth = (window as unknown as { ethereum?: unknown }).ethereum;
    setHasWallet(!!eth);
  }, []);

  const wrongNetwork = status === "connected" && chainId !== baseSepolia.id;
  const balance = useReadContract({
    address: usdcAddress as `0x${string}`,
    abi: erc20BalanceAbi,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    chainId: baseSepolia.id,
    query: { enabled: !!address && !wrongNetwork },
  });

  if (hasWallet === null || status === "reconnecting") return <PanelShell className="h-[188px] animate-pulse" />;

  if (!hasWallet) {
    return <NoWalletCard />;
  }

  if (status !== "connected" || !address) {
    const metaMask = connectors[0];
    return (
      <ConnectCard
        title="Hubungkan MetaMask"
        body="MetaMask akan menanyakan izin untuk menunjukkan alamat dompetmu ke Stampudu. Itu saja. Private key tetap di MetaMask."
        error={error ? friendlyError(error) : null}
        action={
          <Button onClick={() => connect({ connector: metaMask, chainId: baseSepolia.id })} disabled={isPending} data-testid="connect-button">
            <Wallet size={16} /> {isPending ? "Menunggu MetaMask…" : "Hubungkan MetaMask"}
          </Button>
        }
      />
    );
  }

  return (
    <ConnectedCard
      address={address}
      balance={wrongNetwork ? undefined : balance.data}
      balanceError={!wrongNetwork && balance.isError}
      label="MetaMask"
      onDisconnect={() => disconnect()}
      warning={
        wrongNetwork ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-btn)] border border-red/40 bg-red-soft p-3 text-sm" data-testid="wrong-network">
            <AlertTriangle size={16} className="text-red" />
            <span>MetaMask sedang di jaringan lain. Stampudu hanya jalan di Base Sepolia testnet.</span>
            <Button size="sm" className="ml-auto" onClick={() => switchChain({ chainId: baseSepolia.id })} disabled={switching}>
              {switching ? "Menunggu MetaMask…" : "Pindah ke Base Sepolia"}
            </Button>
            {switchError && <p className="w-full text-red">{friendlyError(switchError)}</p>}
          </div>
        ) : null
      }
    />
  );
}

function friendlyError(error: Error): string {
  const msg = `${error.name} ${error.message}`.toLowerCase();
  if (msg.includes("rejected") || msg.includes("denied")) return "Permintaan ditolak di MetaMask. Coba lagi kalau kamu berubah pikiran.";
  if (msg.includes("pending")) return "MetaMask masih membuka permintaan sebelumnya. Buka MetaMask dan selesaikan dulu.";
  return "MetaMask tidak bisa dihubungkan. Coba buka MetaMask lalu ulangi.";
}

function PanelShell({ className, children }: { className?: string; children?: React.ReactNode }) {
  return (
    <section className={cn("relative rounded-[var(--radius-btn)] border border-line bg-surface p-6", className)} data-testid="wallet-panel">
      {children}
    </section>
  );
}

function ConnectCard({ title, body, action, error }: { title: string; body: string; action: React.ReactNode; error?: string | null }) {
  return (
    <PanelShell className="overflow-hidden">
      <BorderBeam size={90} duration={8} colorFrom="var(--blue)" colorTo="var(--blue-soft)" borderWidth={1.5} />
      <div className="flex flex-col gap-5 md:flex-row md:items-center">
        <div className="max-w-xl">
          <h2 className="font-wide text-2xl font-bold">{title}</h2>
          <p className="mt-2 text-ink-soft">{body}</p>
          <SafetyNote />
        </div>
        <div className="md:ml-auto">{action}</div>
      </div>
      {error && <p className="mt-4 text-sm text-red" role="alert">{error}</p>}
    </PanelShell>
  );
}

function NoWalletCard() {
  const { setMode } = useMode();
  return (
    <PanelShell>
      <h2 data-testid="no-wallet" className="font-wide text-2xl font-bold">MetaMask belum ada di browser ini</h2>
      <p className="mt-2 max-w-xl text-ink-soft">
        Pasang ekstensi MetaMask dari situs resminya, lalu muat ulang halaman ini. Atau coba dulu dengan dompet contoh.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <a className="inline-flex h-10 items-center rounded-[var(--radius-btn)] border border-line px-4 font-medium hover:border-ink-soft" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
          Situs resmi MetaMask
        </a>
        <Button variant="secondary" onClick={() => setMode("demo")}>Pakai mode contoh</Button>
      </div>
    </PanelShell>
  );
}

function SafetyNote() {
  return (
    <p className="mt-4 flex items-start gap-2 text-[13px] text-ink-soft">
      <ShieldCheck size={16} className="mt-px shrink-0 text-green" />
      Stampudu tidak pernah meminta private key atau seed phrase. Kalau ada yang memintanya atas nama Stampudu, itu penipuan.
    </p>
  );
}

function ConnectedCard({
  address,
  balance,
  balanceError,
  label,
  onDisconnect,
  warning,
}: {
  address: string;
  balance?: bigint;
  balanceError?: boolean;
  label: string;
  onDisconnect: () => void;
  warning?: React.ReactNode;
}) {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    navigator.clipboard?.writeText(address).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };
  return (
    <PanelShell>
      <div className="flex flex-col gap-6 md:flex-row md:items-center" data-testid="wallet-connected">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-sm text-ink-soft">
            <span className="size-2 rounded-full bg-green" /> {label} terhubung
          </p>
          <p className="mt-2 flex items-center gap-2">
            <span className="font-mono text-lg" title={address} data-testid="wallet-address">{shortAddress(address)}</span>
            <Button variant="ghost" size="icon" onClick={copy} aria-label={copied ? "Alamat tersalin" : "Salin alamat"}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </Button>
          </p>
          <div className="mt-3"><NetworkChip /></div>
        </div>
        <div className="md:ml-auto md:text-right">
          <p className="text-sm text-ink-soft">Saldo USDC test</p>
          <p className="font-wide text-3xl font-extrabold tabular-nums" data-testid="wallet-balance">
            {balance !== undefined ? formatUsdc(balance) : balanceError ? "tidak terbaca" : "…"}
          </p>
          <Button variant="ghost" size="sm" className="mt-2 md:-mr-3" onClick={onDisconnect}>Putuskan</Button>
        </div>
      </div>
      {warning && <div className="mt-5">{warning}</div>}
      <div className="mt-5 border-t border-line pt-4"><SafetyNote /></div>
    </PanelShell>
  );
}
