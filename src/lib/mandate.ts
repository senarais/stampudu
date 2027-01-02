import { decimalToUsdc, usdcToDecimal } from "@/lib/usdc";

/**
 * Izin bayar otomatis (di kontrak disebut mandate): pemilik dompet sekali menyetujui batasnya,
 * lalu agent boleh membayar sendiri di dalam batas itu tanpa minta persetujuan tiap kali.
 */
export type MandateLimits = {
  /** USDC (6 desimal) */
  maxPerPayment: bigint;
  /** USDC (6 desimal) */
  totalLimit: bigint;
  /** detik */
  delaySeconds: number;
  /** detik unix */
  expiresAt: number;
};

export const DELAY_OPTIONS = [
  { seconds: 60, label: "1 menit", hint: "Untuk mencoba penerusan" },
  { seconds: 60 * 60, label: "1 jam", hint: "Untuk tes cepat" },
  { seconds: 6 * 60 * 60, label: "6 jam", hint: "Masih bisa dicek hari itu" },
  { seconds: 24 * 60 * 60, label: "24 jam", hint: "Disarankan" },
  { seconds: 3 * 24 * 60 * 60, label: "3 hari", hint: "Untuk tagihan besar" },
  { seconds: 7 * 24 * 60 * 60, label: "7 hari", hint: "Untuk tagihan bulanan" },
] as const;

/** "24 jam", "3 hari", "1 hari 6 jam", "90 mnt" ... untuk menampilkan masa tunggu. */
export function delayLabel(seconds: number): string {
  const preset = DELAY_OPTIONS.find((o) => o.seconds === seconds);
  if (preset) return preset.label;
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return [d && `${d} hari`, h && `${h} jam`, m && `${m} mnt`].filter(Boolean).join(" ") || `${seconds} dtk`;
}

export const EXPIRY_OPTIONS = [
  { days: 7, label: "7 hari" },
  { days: 30, label: "30 hari" },
  { days: 90, label: "90 hari" },
] as const;

/** Batas atas di aplikasi supaya salah ketik tidak jadi izin raksasa. Kontrak sendiri tidak membatasi. */
export const MAX_TOTAL_USDC = BigInt(1_000_000) * BigInt(1_000_000);
const MIN_DELAY = 60;
const MAX_DELAY = 30 * 24 * 60 * 60;

export type MandateForm = { perPayment: string; total: string; delaySeconds: number; days: number };

export function parseMandateForm(form: MandateForm, nowMs: number):
  | { ok: true; limits: MandateLimits }
  | { ok: false; error: string } {
  const per = decimalToUsdc(form.perPayment.trim().replace(",", "."));
  const total = decimalToUsdc(form.total.trim().replace(",", "."));
  if (per == null || per <= BigInt(0)) return { ok: false, error: "Batas per pembayaran harus angka lebih dari 0, misalnya 25." };
  if (total == null || total <= BigInt(0)) return { ok: false, error: "Batas total harus angka lebih dari 0, misalnya 100." };
  if (per % BigInt(10_000) !== BigInt(0) || total % BigInt(10_000) !== BigInt(0))
    return { ok: false, error: "Pakai paling banyak dua angka di belakang koma." };
  if (per > total) return { ok: false, error: "Batas per pembayaran tidak boleh lebih besar dari batas total." };
  if (total > MAX_TOTAL_USDC) return { ok: false, error: "Batas total paling besar 1.000.000 USDC." };
  if (!Number.isInteger(form.delaySeconds) || form.delaySeconds < MIN_DELAY || form.delaySeconds > MAX_DELAY)
    return { ok: false, error: "Masa tunggu harus antara 1 menit dan 30 hari." };
  if (!Number.isInteger(form.days) || form.days < 1 || form.days > 365)
    return { ok: false, error: "Masa berlaku harus antara 1 dan 365 hari." };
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

// ------------------------------------------------------------------ izin di token mode contoh

const DEMO_LIMITS_RE = /^stp_demo_L(\d{1,9})-(\d{1,9})-(\d{2,7})-(\d{10})_/;

/** Batas izin contoh ditulis di dalam token contoh, supaya server tanpa database tetap tahu batasnya. */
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
 * Kunci data contoh di server: bagian acak token saja, tanpa batasnya. Jadi kalau pemilik mengubah masa tunggu
 * atau batas izin, pembayaran contoh yang sudah ada dan jumlah yang sudah terpakai tetap ikut, seperti di kontrak.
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

// ------------------------------------------------------------------ simpan di browser (mode contoh)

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
