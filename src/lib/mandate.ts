import { decimalToUsdc, usdcToDecimal } from "@/lib/usdc";

/**
 * Automatic payment mandate: the wallet owner approves its limits once,
 * then the agent may pay by itself inside those limits without asking every time.
 */
export type MandateLimits = {
  /** USDC (6 decimals) */
  maxPerPayment: bigint;
  /** USDC (6 decimals) */
  totalLimit: bigint;
  /** seconds */
  delaySeconds: number;
  /** unix seconds */
  expiresAt: number;
};

export const DELAY_OPTIONS = [
  { seconds: 60, label: "1 minute", hint: "To try the release" },
  { seconds: 60 * 60, label: "1 hour", hint: "For a quick test" },
  { seconds: 6 * 60 * 60, label: "6 hours", hint: "You can still check the same day" },
  { seconds: 24 * 60 * 60, label: "24 hours", hint: "Recommended" },
  { seconds: 3 * 24 * 60 * 60, label: "3 days", hint: "For large bills" },
  { seconds: 7 * 24 * 60 * 60, label: "7 days", hint: "For monthly bills" },
] as const;

/** "24 hours", "3 days", "1 day 6 h", "90 min" ... to show a waiting period. */
export function delayLabel(seconds: number): string {
  const preset = DELAY_OPTIONS.find((o) => o.seconds === seconds);
  if (preset) return preset.label;
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return [d && `${d} ${d === 1 ? "day" : "days"}`, h && `${h} h`, m && `${m} min`].filter(Boolean).join(" ") || `${seconds} s`;
}

export const EXPIRY_OPTIONS = [
  { days: 7, label: "7 days" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
] as const;

/** An upper bound in the app so a typo doesn't become a huge mandate. The contract itself sets none. */
export const MAX_TOTAL_USDC = BigInt(1_000_000) * BigInt(1_000_000);
const MIN_DELAY = 60;
const MAX_DELAY = 30 * 24 * 60 * 60;

export type MandateForm = { perPayment: string; total: string; delaySeconds: number; days: number };

export function parseMandateForm(form: MandateForm, nowMs: number):
  | { ok: true; limits: MandateLimits }
  | { ok: false; error: string } {
  const per = decimalToUsdc(form.perPayment.trim().replace(/,/g, ""));
  const total = decimalToUsdc(form.total.trim().replace(/,/g, ""));
  if (per == null || per <= BigInt(0)) return { ok: false, error: "The per-payment limit must be a number above 0, for example 25." };
  if (total == null || total <= BigInt(0)) return { ok: false, error: "The total limit must be a number above 0, for example 100." };
  if (per % BigInt(10_000) !== BigInt(0) || total % BigInt(10_000) !== BigInt(0))
    return { ok: false, error: "Use at most two decimal places." };
  if (per > total) return { ok: false, error: "The per-payment limit can't be larger than the total limit." };
  if (total > MAX_TOTAL_USDC) return { ok: false, error: "The total limit is at most 1,000,000 USDC." };
  if (!Number.isInteger(form.delaySeconds) || form.delaySeconds < MIN_DELAY || form.delaySeconds > MAX_DELAY)
    return { ok: false, error: "The waiting period must be between 1 minute and 30 days." };
  if (!Number.isInteger(form.days) || form.days < 1 || form.days > 365)
    return { ok: false, error: "Validity must be between 1 and 365 days." };
  return {
    ok: true,
    limits: {
      maxPerPayment: per,
      totalLimit: total,
      delaySeconds: form.delaySeconds,
      expiresAt: Math.floor(nowMs / 1000) + form.days * 24 * 60 * 60,
    },
  };
}

// ------------------------------------------------------------------ mandate inside the demo-mode token

const DEMO_LIMITS_RE = /^stp_demo_L(\d{1,9})-(\d{1,9})-(\d{2,7})-(\d{10})_/;

/** Demo mandate limits are written into the demo token, so a server without a database still knows them. */
export function encodeDemoLimits(l: MandateLimits): string {
  const cents = (v: bigint) => (v / BigInt(10_000)).toString();
  return `L${cents(l.maxPerPayment)}-${cents(l.totalLimit)}-${l.delaySeconds}-${l.expiresAt}`;
}

export function parseDemoLimits(token: string): MandateLimits | null {
  const m = DEMO_LIMITS_RE.exec(token);
  if (!m) return null;
  const per = BigInt(m[1]) * BigInt(10_000);
  const total = BigInt(m[2]) * BigInt(10_000);
  const delay = Number(m[3]);
  if (per <= BigInt(0) || per > total || delay < MIN_DELAY || delay > MAX_DELAY) return null;
  return { maxPerPayment: per, totalLimit: total, delaySeconds: delay, expiresAt: Number(m[4]) };
}

/**
 * Key for demo data on the server: only the random part of the token, without its limits. So when the owner changes
 * the waiting period or limits, existing demo payments and the amount already spent carry over, as in the contract.
 */
export function demoStateKey(token: string): string {
  const m = DEMO_LIMITS_RE.exec(token);
  return m ? token.slice(m[0].length) : token;
}

export const sameLimits = (a: MandateLimits | null, b: MandateLimits | null) =>
  !!a &&
  !!b &&
  a.maxPerPayment === b.maxPerPayment &&
  a.totalLimit === b.totalLimit &&
  a.delaySeconds === b.delaySeconds &&
  a.expiresAt === b.expiresAt;

// ------------------------------------------------------------------ stored in the browser (demo mode)

export type StoredMandate = { id: string; maxPerPayment: string; totalLimit: string; delaySeconds: number; expiresAt: number };

export const toStored = (id: string, l: MandateLimits): StoredMandate => ({
  id,
  maxPerPayment: usdcToDecimal(l.maxPerPayment),
  totalLimit: usdcToDecimal(l.totalLimit),
  delaySeconds: l.delaySeconds,
  expiresAt: l.expiresAt,
});

export function fromStored(raw: string | null | undefined): (MandateLimits & { id: string }) | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as StoredMandate;
    const per = decimalToUsdc(s.maxPerPayment);
    const total = decimalToUsdc(s.totalLimit);
    if (!per || !total || typeof s.delaySeconds !== "number" || typeof s.expiresAt !== "number") return null;
    return { id: String(s.id), maxPerPayment: per, totalLimit: total, delaySeconds: s.delaySeconds, expiresAt: s.expiresAt };
  } catch {
    return null;
  }
}
