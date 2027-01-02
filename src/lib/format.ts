/** USDC punya 6 desimal. Semua nominal di aplikasi disimpan dalam satuan terkecil (bigint). */
export const USDC_DECIMALS = 6;

export function formatUsdc(units: bigint | number, opts: { decimals?: number } = {}): string {
  const value = typeof units === "bigint" ? units : BigInt(Math.round(units));
  const negative = value < BigInt(0);
  const abs = negative ? -value : value;
  const base = BigInt(10 ** USDC_DECIMALS);
  const whole = abs / base;
  const frac = abs % base;
  const shown = opts.decimals ?? 2;
  const fracStr = frac.toString().padStart(USDC_DECIMALS, "0").slice(0, shown);
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${wholeStr}${shown > 0 ? "," + fracStr : ""}`;
}

export function parseUsdc(text: string): bigint | null {
  const clean = text.trim().replace(/\./g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,6})?$/.test(clean)) return null;
  const [w, f = ""] = clean.split(".");
  return BigInt(w) * BigInt(10 ** USDC_DECIMALS) + BigInt((f + "000000").slice(0, USDC_DECIMALS));
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** "23 jam 59 mnt", "4 mnt 10 dtk", "12 dtk". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} hari ${h} jam`;
  if (h > 0) return `${h} jam ${m} mnt`;
  if (m > 0) return `${m} mnt ${sec} dtk`;
  return `${sec} dtk`;
}
