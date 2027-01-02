/** USDC has 6 decimals. Every amount in the app is stored in its smallest unit (bigint). */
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
  const wholeStr = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${wholeStr}${shown > 0 ? "." + fracStr : ""}`;
}

/** Reads "18.5", "1,000" or "1,000.25". */
export function parseUsdc(text: string): bigint | null {
  const clean = text.trim().replace(/,/g, "");
  if (!/^\d+(\.\d{0,6})?$/.test(clean)) return null;
  const [w, f = ""] = clean.split(".");
  return BigInt(w) * BigInt(10 ** USDC_DECIMALS) + BigInt((f + "000000").slice(0, USDC_DECIMALS));
}

export function shortAddress(address: string): string {
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

/** "23 h 59 min", "4 min 10 s", "12 s". */
export function formatDuration(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d} ${d === 1 ? "day" : "days"} ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${sec} s`;
  return `${sec} s`;
}
