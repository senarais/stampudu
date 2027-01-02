/**
 * Configuration from ENV. Everything may be empty: an empty value makes the related feature run in demo mode.
 * Only NEXT_PUBLIC_* variables may be read in the browser. Secrets (service role, relayer key)
 * are read on the server only and never sent to the client.
 */

/** Circle's official test USDC address on Base Sepolia (a public address, not a secret). */
export const DEFAULT_USDC_BASE_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e";
export const DEFAULT_BASE_SEPOLIA_RPC = "https://sepolia.base.org";
export const BASE_SEPOLIA_CHAIN_ID = 84532;

export type PublicEnv = {
  NEXT_PUBLIC_ESCROW_ADDRESS?: string;
  NEXT_PUBLIC_USDC_ADDRESS?: string;
  NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK?: string;
  NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL?: string;
  NEXT_PUBLIC_SUPABASE_URL?: string;
  NEXT_PUBLIC_SUPABASE_ANON_KEY?: string;
};

// Next.js only inlines process.env.NEXT_PUBLIC_X when it is written out in full like this.
export const publicEnv: PublicEnv = {
  NEXT_PUBLIC_ESCROW_ADDRESS: process.env.NEXT_PUBLIC_ESCROW_ADDRESS,
  NEXT_PUBLIC_USDC_ADDRESS: process.env.NEXT_PUBLIC_USDC_ADDRESS,
  NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK: process.env.NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK,
  NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL: process.env.NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
};

const isAddress = (v?: string) => !!v && /^0x[0-9a-fA-F]{40}$/.test(v.trim());

export function readConfig(env: PublicEnv = publicEnv) {
  return {
    escrowAddress: isAddress(env.NEXT_PUBLIC_ESCROW_ADDRESS) ? env.NEXT_PUBLIC_ESCROW_ADDRESS!.trim() : null,
    usdcAddress: isAddress(env.NEXT_PUBLIC_USDC_ADDRESS)
      ? env.NEXT_PUBLIC_USDC_ADDRESS!.trim()
      : DEFAULT_USDC_BASE_SEPOLIA,
    rpcUrl: env.NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL?.trim() || DEFAULT_BASE_SEPOLIA_RPC,
    /** Block the contract was deployed at; empty = read only the last 9,000 blocks. */
    escrowDeployBlock: /^\d{1,12}$/.test(env.NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK?.trim() ?? "")
      ? BigInt(env.NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK!.trim())
      : null,
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null,
    supabaseAnonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || null,
  };
}

/** Names of public ENV values live mode needs that are still empty. */
export function missingPublicKeys(env: PublicEnv = publicEnv): string[] {
  const missing: string[] = [];
  if (!isAddress(env.NEXT_PUBLIC_ESCROW_ADDRESS)) missing.push("NEXT_PUBLIC_ESCROW_ADDRESS");
  if (!env.NEXT_PUBLIC_SUPABASE_URL?.trim()) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return missing;
}

export type Mode = "real" | "demo";

/**
 * Picks the display mode.
 * - `?mode=demo` or `?mode=live` in the URL wins and is remembered.
 * - Otherwise the remembered choice is used.
 * - With no choice yet: live mode when the contract is set, otherwise demo mode.
 */
export function resolveMode(opts: { param?: string | null; stored?: string | null; configured: boolean }): Mode {
  const pick = (v?: string | null): Mode | null =>
    v === "demo" ? "demo" : v === "live" || v === "real" ? "real" : null;
  return pick(opts.param) ?? pick(opts.stored) ?? (opts.configured ? "real" : "demo");
}
