import { hexToString, type Address, type PublicClient } from "viem";
import { escrowAbi } from "@/lib/escrow-abi";
import { decimalToUsdc } from "@/lib/usdc";

/** Satu pembayaran yang uangnya masih ditahan. */
export type HeldPayment = { id: string; amount: bigint; recipient: string; note: string; createdAt: number; releaseAt: number };

/** Ubah pembayaran dari server MCP (mode contoh) ke bentuk yang dipakai halaman. */
export function heldFromView(p: { id: string; amount_usdc: string; recipient: string; note: string; created_at: string; release_at: string }): HeldPayment {
  return {
    id: p.id,
    amount: decimalToUsdc(p.amount_usdc) ?? BigInt(0),
    recipient: p.recipient,
    note: p.note,
    createdAt: Date.parse(p.created_at),
    releaseAt: Date.parse(p.release_at),
  };
}

/**
 * Pembayaran milik dompet `payer` yang masih ditahan di kontrak (mode asli). Dibaca dari event PaymentHeld milik dompet
 * itu, lalu status terbarunya lewat getPayment. Tanpa NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK, hanya 9000 blok terakhir.
 */
export async function readHeldPayments(
  client: PublicClient,
  escrow: Address,
  payer: Address,
  deployBlock: bigint | null | undefined,
  max = 30,
): Promise<HeldPayment[]> {
  const latest = await client.getBlockNumber({ cacheTime: 0 });
  const fromBlock = deployBlock ?? (latest > BigInt(9000) ? latest - BigInt(9000) : BigInt(0));
  const logs = await client.getContractEvents({ address: escrow, abi: escrowAbi, eventName: "PaymentHeld", args: { payer }, fromBlock, toBlock: "latest" });
  const ids = [...new Set(logs.map((l) => l.args.paymentId!))].slice(-max);
  const rows = await Promise.all(
    ids.map(async (id): Promise<HeldPayment | null> => {
      const p = await client.readContract({ address: escrow, abi: escrowAbi, functionName: "getPayment", args: [id] });
      if (p.status !== 1) return null; // 1 = masih ditahan
      let note = "";
      try {
        note = hexToString(p.memo, { size: 32 }).replace(/\0+$/, "");
      } catch {}
      return { id: id.toString(), amount: p.amount, recipient: p.recipient, note, createdAt: Number(p.createdAt) * 1000, releaseAt: Number(p.releaseAt) * 1000 };
    }),
  );
  return rows.filter((r) => r !== null);
}
