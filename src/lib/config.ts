/**
 * Konfigurasi dari ENV. Semua boleh kosong: yang kosong membuat fitur terkait jalan di "mode contoh".
 * Hanya nama variabel NEXT_PUBLIC_* yang boleh dibaca di browser. Rahasia (service role, relayer key)
 * hanya dibaca di server dan tidak pernah dikirim ke klien.
 */

/** Alamat USDC test resmi Circle di Base Sepolia (alamat publik, bukan rahasia). */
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

// Next.js hanya mengganti process.env.NEXT_PUBLIC_X kalau ditulis lengkap seperti ini.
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
    /** Blok saat kontrak dipasang; kosong = baca 9.000 blok terakhir saja. */
    escrowDeployBlock: /^\d{1,12}$/.test(env.NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK?.trim() ?? "")
      ? BigInt(env.NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK!.trim())
      : null,
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL?.trim() || null,
    supabaseAnonKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || null,
  };
}

/** Nama ENV publik yang dibutuhkan mode asli tapi masih kosong. */
export function missingPublicKeys(env: PublicEnv = publicEnv): string[] {
  const missing: string[] = [];
  if (!isAddress(env.NEXT_PUBLIC_ESCROW_ADDRESS)) missing.push("NEXT_PUBLIC_ESCROW_ADDRESS");
  if (!env.NEXT_PUBLIC_SUPABASE_URL?.trim()) missing.push("NEXT_PUBLIC_SUPABASE_URL");
  if (!env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()) missing.push("NEXT_PUBLIC_SUPABASE_ANON_KEY");
  return missing;
}

export type Mode = "real" | "demo";

/**
 * Pilih mode tampilan.
 * - `?mode=contoh` atau `?mode=asli` di URL menang dan diingat.
 * - Kalau tidak ada, pakai pilihan yang diingat.
 * - Kalau belum pernah memilih: mode asli kalau kontrak sudah diisi, selain itu mode contoh.
 */
export function resolveMode(opts: { param?: string | null; stored?: string | null; configured: boolean }): Mode {
  const pick = (v?: string | null): Mode | null =>
    v === "contoh" || v === "demo" ? "demo" : v === "asli" || v === "real" ? "real" : null;
  return pick(opts.param) ?? pick(opts.stored) ?? (opts.configured ? "real" : "demo");
}
