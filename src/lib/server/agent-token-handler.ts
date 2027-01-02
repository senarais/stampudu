import { getAddress, isAddress, verifyMessage } from "viem";
import { cleanLabel, tokenMessage } from "@/lib/agent-token";
import { hashToken, newLiveToken } from "@/lib/server/token-store";
import type { RealContext } from "@/lib/server/real-context";

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Creates a live-mode agent token. The wallet owner proves who they are by signing a message in MetaMask
 * (not a transaction, no money moves). The token is sent only once, in this response; the server stores its hash.
 */
export function createAgentTokenHandler(opts: { loadReal: () => RealContext; now?: () => number }) {
  return async function POST(req: Request): Promise<Response> {
    const real = opts.loadReal();
    if (!real.ok) return json(503, { error: "real_mode_not_ready", missing: real.missing });

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return json(400, { error: "bad_request", message: "The request body is not JSON." });
    }
    const address = typeof body.address === "string" && isAddress(body.address) ? getAddress(body.address) : null;
    const mandateId = typeof body.mandateId === "string" && /^[1-9]\d{0,20}$/.test(body.mandateId) ? body.mandateId : null;
    const label = typeof body.label === "string" ? cleanLabel(body.label) : null;
    const issuedAt = typeof body.issuedAt === "string" ? body.issuedAt : null;
    const signature = typeof body.signature === "string" && /^0x[0-9a-fA-F]{130}$/.test(body.signature) ? (body.signature as `0x${string}`) : null;
    if (!address || !mandateId || !label || !issuedAt || !signature) {
      return json(400, { error: "bad_request", message: "Address, mandate number, agent name, time and signature are all required and must be valid." });
    }
    const issued = Date.parse(issuedAt);
    const now = (opts.now ?? Date.now)();
    if (!Number.isFinite(issued) || Math.abs(now - issued) > MAX_AGE_MS) {
      return json(400, { error: "expired", message: "The signature has expired. Please sign again." });
    }

    const message = tokenMessage({ address, mandateId, label, issuedAt });
    const valid = await verifyMessage({ address, message, signature }).catch(() => false);
    if (!valid) return json(401, { error: "bad_signature", message: "The signature does not match this wallet." });

    const mandate = await real.service.getMandate(BigInt(mandateId)).catch(() => undefined);
    if (mandate === undefined) return json(503, { error: "chain_unavailable", message: "Base Sepolia can't be read right now. Try again." });
    if (!mandate) return json(404, { error: "no_mandate", message: `Mandate ${mandateId} does not exist.` });
    if (mandate.owner.toLowerCase() !== address.toLowerCase()) {
      return json(403, { error: "not_owner", message: "This mandate does not belong to the signing wallet." });
    }
    if (!mandate.active) return json(409, { error: "inactive", message: "This mandate was revoked." });
    if (mandate.operator.toLowerCase() !== real.service.operatorAddress.toLowerCase()) {
      return json(409, { error: "wrong_operator", message: "This mandate does not give access to this Stampudu server." });
    }

    const token = newLiveToken();
    try {
      await real.store.insert({
        tokenHash: hashToken(token),
        mandateId,
        owner: address.toLowerCase(),
        label,
        createdAt: new Date(now).toISOString(),
        revokedAt: null,
      });
    } catch {
      return json(503, { error: "store_unavailable", message: "The token couldn't be saved. Try again." });
    }
    return json(201, { token, mandateId, label });
  };
}
