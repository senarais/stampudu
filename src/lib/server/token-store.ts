import { createHash } from "node:crypto";
import { randomPart } from "@/lib/agent-token";

export type TokenRecord = {
  tokenHash: string;
  mandateId: string;
  owner: string;
  label: string;
  createdAt: string;
  revokedAt: string | null;
};

export interface TokenStore {
  find(tokenHash: string): Promise<TokenRecord | null>;
  insert(record: TokenRecord): Promise<void>;
}

/** A live token is never stored, only its SHA-256 hash. The token is shown to the owner once. */
export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
export const newLiveToken = () => `stp_live_${randomPart(32)}`;

export class MemoryTokenStore implements TokenStore {
  rows = new Map<string, TokenRecord>();
  async find(hash: string) {
    return this.rows.get(hash) ?? null;
  }
  async insert(r: TokenRecord) {
    this.rows.set(r.tokenHash, r);
  }
}

/**
 * Table stampudu.agent_tokens through Supabase REST (PostgREST), called with the service role on the server only.
 * The "stampudu" schema must be in the "Exposed schemas" list in the Supabase API settings.
 */
export class SupabaseTokenStore implements TokenStore {
  constructor(
    private url: string,
    private serviceKey: string,
    private fetchImpl: typeof fetch = fetch,
  ) {}

  private headers(write = false): Record<string, string> {
    return {
      apikey: this.serviceKey,
      Authorization: `Bearer ${this.serviceKey}`,
      [write ? "Content-Profile" : "Accept-Profile"]: "stampudu",
      "Content-Type": "application/json",
    };
  }

  async find(hash: string) {
    if (!/^[0-9a-f]{64}$/.test(hash)) return null;
    const res = await this.fetchImpl(
      `${this.url.replace(/\/$/, "")}/rest/v1/agent_tokens?token_hash=eq.${hash}&select=token_hash,mandate_id,owner,label,created_at,revoked_at&limit=1`,
      { headers: this.headers(), cache: "no-store" },
    );
    if (!res.ok) throw new Error(`Supabase refused to read the token (status ${res.status})`);
    const rows = (await res.json()) as Array<Record<string, string | null>>;
    const r = rows[0];
    if (!r) return null;
    return {
      tokenHash: r.token_hash!,
      mandateId: String(r.mandate_id),
      owner: r.owner!,
      label: r.label ?? "Agent",
      createdAt: r.created_at!,
      revokedAt: r.revoked_at,
    };
  }

  async insert(r: TokenRecord) {
    const res = await this.fetchImpl(`${this.url.replace(/\/$/, "")}/rest/v1/agent_tokens`, {
      method: "POST",
      headers: { ...this.headers(true), Prefer: "return=minimal" },
      body: JSON.stringify({ token_hash: r.tokenHash, mandate_id: r.mandateId, owner: r.owner, label: r.label }),
    });
    if (!res.ok) throw new Error(`Supabase refused to save the token (status ${res.status})`);
  }
}
