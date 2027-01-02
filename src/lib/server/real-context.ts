import "server-only";
import { createPublicClient, createWalletClient, http, type Address, type PublicClient } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { baseSepolia } from "viem/chains";
import { readConfig } from "@/lib/config";
import { createEscrowService, type EscrowService } from "@/lib/server/escrow-service";
import { SupabaseTokenStore, type TokenStore } from "@/lib/server/token-store";

export type RealContext = { ok: true; service: EscrowService; store: TokenStore } | { ok: false; missing: string[] };

/** Names of ENV values the MCP server's live mode needs that are still empty. Names only; values are never read out. */
export function missingServerKeys(env: NodeJS.ProcessEnv = process.env): string[] {
  const missing: string[] = [];
  const cfg = readConfig();
  if (!cfg.escrowAddress) missing.push("NEXT_PUBLIC_ESCROW_ADDRESS");
  if (!/^0x[0-9a-fA-F]{64}$/.test(env.RELAYER_PRIVATE_KEY?.trim() ?? "")) missing.push("RELAYER_PRIVATE_KEY");
  if (!cfg.supabaseUrl) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!env.SUPABASE_SERVICE_ROLE_KEY?.trim()) missing.push("SUPABASE_SERVICE_ROLE_KEY");
  return missing;
}

let cached: RealContext | null = null;

export function loadRealContext(): RealContext {
  if (cached) return cached;
  const missing = missingServerKeys();
  if (missing.length) return { ok: false, missing };
  const cfg = readConfig();
  const account = privateKeyToAccount(process.env.RELAYER_PRIVATE_KEY!.trim() as `0x${string}`);
  const transport = http(cfg.rpcUrl);
  const deployBlock = process.env.NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK?.trim();
  cached = {
    ok: true,
    service: createEscrowService({
      publicClient: createPublicClient({ chain: baseSepolia, transport }) as unknown as PublicClient,
      walletClient: createWalletClient({ chain: baseSepolia, transport, account }),
      account,
      escrow: cfg.escrowAddress as Address,
      fromBlock: deployBlock && /^\d+$/.test(deployBlock) ? BigInt(deployBlock) : undefined,
    }),
    store: new SupabaseTokenStore(cfg.supabaseUrl!, process.env.SUPABASE_SERVICE_ROLE_KEY!.trim()),
  };
  return cached;
}
