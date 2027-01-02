import { getAddress, isAddress, verifyMessage } from "viem";
import { cleanLabel, tokenMessage } from "@/lib/agent-token";
import { hashToken, newLiveToken } from "@/lib/server/token-store";
import type { RealContext } from "@/lib/server/real-context";

const json = (status: number, body: object) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const MAX_AGE_MS = 10 * 60 * 1000;

/**
 * Buat token agent mode asli. Pemilik dompet membuktikan dirinya dengan tanda tangan pesan di MetaMask
 * (bukan transaksi, tidak memindahkan uang). Token hanya dikirim sekali di jawaban ini; server menyimpan hash-nya.
 */
export function createAgentTokenHandler(opts: { loadReal: () => RealContext; now?: () => number }) {
  return async function POST(req: Request): Promise<Response> {
    const real = opts.loadReal();
    if (!real.ok) return json(503, { error: "real_mode_not_ready", missing: real.missing });

    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return json(400, { error: "bad_request", message: "Isi permintaan bukan JSON." });
    }
    const address = typeof body.address === "string" && isAddress(body.address) ? getAddress(body.address) : null;
    const mandateId = typeof body.mandateId === "string" && /^[1-9]\d{0,20}$/.test(body.mandateId) ? body.mandateId : null;
    const label = typeof body.label === "string" ? cleanLabel(body.label) : null;
    const issuedAt = typeof body.issuedAt === "string" ? body.issuedAt : null;
    const signature = typeof body.signature === "string" && /^0x[0-9a-fA-F]{130}$/.test(body.signature) ? (body.signature as `0x${string}`) : null;
    if (!address || !mandateId || !label || !issuedAt || !signature) {
      return json(400, { error: "bad_request", message: "Alamat, nomor izin, nama agent, waktu dan tanda tangan wajib diisi dengan benar." });
    }
    const issued = Date.parse(issuedAt);
    const now = (opts.now ?? Date.now)();
    if (!Number.isFinite(issued) || Math.abs(now - issued) > MAX_AGE_MS) {
      return json(400, { error: "expired", message: "Tanda tangan sudah kedaluwarsa. Tanda tangani lagi." });
    }

    const message = tokenMessage({ address, mandateId, label, issuedAt });
    const valid = await verifyMessage({ address, message, signature }).catch(() => false);
    if (!valid) return json(401, { error: "bad_signature", message: "Tanda tangan tidak cocok dengan dompet ini." });

    const mandate = await real.service.getMandate(BigInt(mandateId)).catch(() => undefined);
    if (mandate === undefined) return json(503, { error: "chain_unavailable", message: "Base Sepolia sedang tidak bisa dibaca. Coba lagi." });
    if (!mandate) return json(404, { error: "no_mandate", message: `Izin nomor ${mandateId} tidak ada.` });
    if (mandate.owner.toLowerCase() !== address.toLowerCase()) {
      return json(403, { error: "not_owner", message: "Izin ini bukan milik dompet yang menandatangani." });
    }
    if (!mandate.active) return json(409, { error: "inactive", message: "Izin ini sudah dicabut." });
    if (mandate.operator.toLowerCase() !== real.service.operatorAddress.toLowerCase()) {
      return json(409, { error: "wrong_operator", message: "Izin ini tidak memberi akses ke server Stampudu ini." });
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
      return json(503, { error: "store_unavailable", message: "Token belum bisa disimpan. Coba lagi." });
    }
    return json(201, { token, mandateId, label });
  };
}
