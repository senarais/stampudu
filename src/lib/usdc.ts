/** A USDC amount for machines (decimal point, no thousands separator): 4200000n -> "4.20". */
export function usdcToDecimal(units: bigint): string {
  const neg = units < BigInt(0);
  const abs = neg ? -units : units;
  const whole = abs / BigInt(1_000_000);
  const frac = (abs % BigInt(1_000_000)).toString().padStart(6, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${whole}.${frac.length < 2 ? frac.padEnd(2, "0") : frac}`;
}

/** "4.2" or "4.20" -> 4200000n. Rejects commas, minus signs and more than 6 decimals. */
export function decimalToUsdc(text: string): bigint | null {
  const t = text.trim();
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(t)) return null;
  const [w, f = ""] = t.split(".");
  return BigInt(w) * BigInt(1_000_000) + BigInt((f + "000000").slice(0, 6));
}
