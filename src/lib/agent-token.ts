/**
 * Agent token: the key an AI agent uses to connect to the Stampudu MCP server.
 * It is not a wallet private key. All it says is "may pay through mandate number X".
 * - stp_demo_...  demo-mode token, made in the browser, works only with made-up data.
 * - stp_live_...  live-mode token, made by the server after the wallet owner signs a message in MetaMask.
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
 * A new demo token. When mandate limits are given, they are written into the token
 * (for example: stp_demo_L2500-10000-86400-1767225600_xxxxxxxxxxxxxxxx).
 */
export const newDemoToken = (limits?: MandateLimits) =>
  `stp_demo_${limits ? `${encodeDemoLimits(limits)}_` : ""}${randomPart(12)}`;

/** The same demo token (its random part kept) with new mandate limits, for example after the waiting period changes. */
export const retargetDemoToken = (token: string, limits: MandateLimits) =>
  `stp_demo_${encodeDemoLimits(limits)}_${demoStateKey(token)}`;

/** The message the wallet owner signs in MetaMask to create a live token. It moves no money. */
export function tokenMessage(p: { address: string; mandateId: string; label: string; issuedAt: string }): string {
  return [
    "Stampudu: create an AI agent token",
    "",
    `Wallet: ${p.address.toLowerCase()}`,
    `Mandate number: ${p.mandateId}`,
    `Agent name: ${p.label}`,
    `Time: ${p.issuedAt}`,
    "",
    "This signature moves no money and does not give away your private key.",
  ].join("\n");
}

/** Agent name: 1-40 letters, digits, spaces, dots, dashes. */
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
