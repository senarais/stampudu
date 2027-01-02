/**
 * Token agent: kunci yang dipakai AI agent untuk menyambung ke server MCP Stampudu.
 * Token ini bukan private key dompet. Isinya cuma "boleh bayar lewat izin nomor X".
 * - stp_demo_...  token mode contoh, dibuat di browser, hanya bisa memakai data karangan.
 * - stp_live_...  token mode asli, dibuat server setelah pemilik dompet menandatangani pesan di MetaMask.
 */
import { demoStateKey, encodeDemoLimits, type MandateLimits } from "@/lib/mandate";

export const DEMO_TOKEN_RE = /^stp_demo_[A-Za-z0-9_-]{8,64}$/;
export const LIVE_TOKEN_RE = /^stp_live_[A-Za-z0-9_-]{43}$/;

export const isDemoToken = (t: string) => DEMO_TOKEN_RE.test(t);
export const isLiveToken = (t: string) => LIVE_TOKEN_RE.test(t);

export function randomPart(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  let s = "";
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Token contoh baru. Kalau batas izin diberikan, batasnya ikut ditulis di token
 * (contoh: stp_demo_L2500-10000-86400-1767225600_xxxxxxxxxxxxxxxx).
 */
export const newDemoToken = (limits?: MandateLimits) =>
  `stp_demo_${limits ? `${encodeDemoLimits(limits)}_` : ""}${randomPart(12)}`;

/** Token contoh yang sama (bagian acaknya tetap) dengan batas izin baru, misalnya setelah masa tunggu diubah. */
export const retargetDemoToken = (token: string, limits: MandateLimits) =>
  `stp_demo_${encodeDemoLimits(limits)}_${demoStateKey(token)}`;

/** Pesan yang ditandatangani pemilik dompet di MetaMask untuk membuat token asli. Tidak memindahkan uang. */
export function tokenMessage(p: { address: string; mandateId: string; label: string; issuedAt: string }): string {
  return [
    "Stampudu: buat token AI agent",
    "",
    `Dompet: ${p.address.toLowerCase()}`,
    `Nomor izin: ${p.mandateId}`,
    `Nama agent: ${p.label}`,
    `Waktu: ${p.issuedAt}`,
    "",
    "Tanda tangan ini tidak memindahkan uang dan tidak memberikan private key.",
  ].join("\n");
}

/** Nama agent: 1-40 huruf, angka, spasi, titik, strip. */
export function cleanLabel(label: string): string | null {
  const t = label.trim().replace(/\s+/g, " ");
  return /^[\p{L}\p{N} ._-]{1,40}$/u.test(t) ? t : null;
}

export function mcpUrl(origin: string) {
  return `${origin.replace(/\/$/, "")}/api/mcp`;
}

export function claudeCodeCommand(origin: string, token: string) {
  return `claude mcp add --transport http stampudu ${mcpUrl(origin)} --header "Authorization: Bearer ${token}"`;
}

export function mcpJsonConfig(origin: string, token: string) {
  return JSON.stringify(
    { mcpServers: { stampudu: { type: "http", url: mcpUrl(origin), headers: { Authorization: `Bearer ${token}` } } } },
    null,
    2,
  );
}
