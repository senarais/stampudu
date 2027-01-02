"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, ShieldCheck, Wallet } from "lucide-react";
import { useConnect, useConnection, useConnectors, useDisconnect, useReadContract, useSwitchChain } from "wagmi";
import { baseSepolia } from "wagmi/chains";
import { Button } from "@/components/ui/button";
import { BorderBeam } from "@/components/ui/border-beam";
import { NetworkChip } from "@/components/site/network-chip";
import { BrandLogo } from "@/components/site/brand-logo";
import { useMode } from "@/lib/mode";
import { useDemoWallet } from "@/lib/demo-wallet";
import { readConfig } from "@/lib/config";
import { erc20BalanceAbi } from "@/lib/wagmi";
import { formatUsdc, shortAddress } from "@/lib/format";
import { cn } from "@/lib/utils";

/** The "Wallet" section on the app page: connect MetaMask (live mode) or the demo wallet (demo mode). */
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
        title="Connect the demo wallet"
        body="In demo mode you use a made-up wallet with 250 fake USDC. No MetaMask or real money is used."
        action={<Button onClick={wallet.connect} data-testid="connect-button"><Wallet size={16} /> Connect demo wallet</Button>}
      />
    );
  }
  return (
    <ConnectedCard
      address={wallet.address}
      balance={wallet.balance}
      label="Demo wallet"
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
        title="Connect MetaMask"
        body="MetaMask will ask permission to show your wallet address to Stampudu. That's all. Your private key stays in MetaMask."
        error={error ? friendlyError(error) : null}
        action={
          <Button onClick={() => connect({ connector: metaMask, chainId: baseSepolia.id })} disabled={isPending} data-testid="connect-button">
            <BrandLogo name="metamask" size={18} decorative /> {isPending ? "Waiting for MetaMask…" : "Connect MetaMask"}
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
      logo="metamask"
      onDisconnect={() => disconnect()}
      warning={
        wrongNetwork ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[var(--radius-btn)] border border-red/40 bg-red-soft p-3 text-sm" data-testid="wrong-network">
            <AlertTriangle size={16} className="text-red" />
            <span>MetaMask is on another network. Stampudu only runs on the Base Sepolia testnet.</span>
            <Button size="sm" className="ml-auto" onClick={() => switchChain({ chainId: baseSepolia.id })} disabled={switching}>
              {switching ? "Waiting for MetaMask…" : "Switch to Base Sepolia"}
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
  if (msg.includes("rejected") || msg.includes("denied")) return "The request was rejected in MetaMask. Try again if you change your mind.";
  if (msg.includes("pending")) return "MetaMask still has an earlier request open. Open MetaMask and finish it first.";
  return "MetaMask couldn't be connected. Try opening MetaMask, then again.";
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
      <h2 data-testid="no-wallet" className="font-wide text-2xl font-bold">MetaMask isn't installed in this browser</h2>
      <p className="mt-2 max-w-xl text-ink-soft">
        Install the MetaMask extension from its official site, then reload this page. Or try it first with the demo wallet.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <a className="inline-flex h-10 items-center rounded-[var(--radius-btn)] border border-line px-4 font-medium hover:border-ink-soft" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
          <BrandLogo name="metamask" size={18} decorative className="mr-2" /> Official MetaMask site
        </a>
        <Button variant="secondary" onClick={() => setMode("demo")}>Use demo mode</Button>
      </div>
    </PanelShell>
  );
}

function SafetyNote() {
  return (
    <p className="mt-4 flex items-start gap-2 text-[13px] text-ink-soft">
      <ShieldCheck size={16} className="mt-px shrink-0 text-green" />
      Stampudu never asks for your private key or seed phrase. If anyone asks for it in Stampudu's name, it's a scam.
    </p>
  );
}

function ConnectedCard({
  address,
  balance,
  balanceError,
  label,
  logo,
  onDisconnect,
  warning,
}: {
  address: string;
  balance?: bigint;
  balanceError?: boolean;
  label: string;
  logo?: "metamask";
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
            <span className="size-2 rounded-full bg-green" />
            {logo && <BrandLogo name={logo} size={16} decorative />} {label} connected
          </p>
          <p className="mt-2 flex items-center gap-2">
            <span className="font-mono text-lg" title={address} data-testid="wallet-address">{shortAddress(address)}</span>
            <Button variant="ghost" size="icon" onClick={copy} aria-label={copied ? "Address copied" : "Copy address"}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </Button>
          </p>
          <div className="mt-3"><NetworkChip /></div>
        </div>
        <div className="md:ml-auto md:text-right">
          <p className="flex items-center gap-1.5 text-sm text-ink-soft md:justify-end">
            <BrandLogo name="usdc" size={16} decorative /> Test USDC balance
          </p>
          <p className="font-wide text-3xl font-extrabold tabular-nums" data-testid="wallet-balance">
            {balance !== undefined ? formatUsdc(balance) : balanceError ? "unreadable" : "…"}
          </p>
          <Button variant="ghost" size="sm" className="mt-2 md:-mr-3" onClick={onDisconnect}>Disconnect</Button>
        </div>
      </div>
      {warning && <div className="mt-5">{warning}</div>}
      <div className="mt-5 border-t border-line pt-4"><SafetyNote /></div>
    </PanelShell>
  );
}
