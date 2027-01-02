import { hexToString, type Address, type PublicClient } from "viem";
import { escrowAbi } from "@/lib/escrow-abi";
import { decimalToUsdc } from "@/lib/usdc";

/** One payment whose money is still held. */
export type HeldPayment = { id: string; amount: bigint; recipient: string; note: string; createdAt: number; releaseAt: number };

/** An agent payment in any status (used by notifications). */
export type AgentPayment = HeldPayment & { status: "held" | "cancelled" | "released" };

const STATUS: Record<number, AgentPayment["status"] | undefined> = { 1: "held", 2: "cancelled", 3: "released" };

/** Turns a payment from the MCP server (demo mode) into the shape the pages use. */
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

export function paymentFromView(p: Parameters<typeof heldFromView>[0] & { status: AgentPayment["status"] }): AgentPayment {
  return { ...heldFromView(p), status: p.status };
}

/**
 * The latest agent payments of wallet `payer` (live mode), in any status: read from that wallet's PaymentHeld events,
 * then their current status through getPayment. Without NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK, only the last 9000 blocks.
 */
export async function readAgentPayments(
  client: PublicClient,
  escrow: Address,
  payer: Address,
  deployBlock: bigint | null | undefined,
  max = 30,
): Promise<AgentPayment[]> {
  const latest = await client.getBlockNumber({ cacheTime: 0 });
  const fromBlock = deployBlock ?? (latest > BigInt(9000) ? latest - BigInt(9000) : BigInt(0));
  const logs = await client.getContractEvents({ address: escrow, abi: escrowAbi, eventName: "PaymentHeld", args: { payer }, fromBlock, toBlock: "latest" });
  const ids = [...new Set(logs.map((l) => l.args.paymentId!))].slice(-max);
  const rows = await Promise.all(
    ids.map(async (id): Promise<AgentPayment | null> => {
      const p = await client.readContract({ address: escrow, abi: escrowAbi, functionName: "getPayment", args: [id] });
      const status = STATUS[p.status];
      if (!status) return null;
      let note = "";
      try {
        note = hexToString(p.memo, { size: 32 }).replace(/\0+$/, "");
      } catch {}
      return { id: id.toString(), amount: p.amount, recipient: p.recipient, note, createdAt: Number(p.createdAt) * 1000, releaseAt: Number(p.releaseAt) * 1000, status };
    }),
  );
  return rows.filter((r) => r !== null);
}

/**
 * Payments of wallet `payer` still held in the contract (live mode). Read from that wallet's PaymentHeld events,
 * then their current status through getPayment. Without NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK, only the last 9000 blocks.
 */
export async function readHeldPayments(
  client: PublicClient,
  escrow: Address,
  payer: Address,
  deployBlock: bigint | null | undefined,
  max = 30,
): Promise<HeldPayment[]> {
  const all = await readAgentPayments(client, escrow, payer, deployBlock, max);
  return all.filter((p) => p.status === "held").map(({ status: _status, ...p }) => p);
}

/** One history row: an agent payment, when it closed (cancelled or released), and its transaction if any. */
export type HistoryPayment = AgentPayment & { closedAt: number | null; payTx?: string; closeTx?: string };

/**
 * Agent payment history of wallet `payer` (live mode): every status, plus the time and transaction of the
 * cancel (PaymentCancelled event) or release (PaymentReleased event). The time comes from that transaction's block.
 */
export async function readPaymentHistory(
  client: PublicClient,
  escrow: Address,
  payer: Address,
  deployBlock: bigint | null | undefined,
  max = 100,
): Promise<HistoryPayment[]> {
  const latest = await client.getBlockNumber({ cacheTime: 0 });
  const fromBlock = deployBlock ?? (latest > BigInt(9000) ? latest - BigInt(9000) : BigInt(0));
  const range = { address: escrow, abi: escrowAbi, fromBlock, toBlock: "latest" as const };
  const held = await client.getContractEvents({ ...range, eventName: "PaymentHeld", args: { payer } });
  const payTx = new Map<string, string>();
  for (const l of held) payTx.set(l.args.paymentId!.toString(), l.transactionHash);
  const ids = [...new Set(held.map((l) => l.args.paymentId!))].slice(-max);
  if (ids.length === 0) return [];

  const [cancelled, released] = await Promise.all([
    client.getContractEvents({ ...range, eventName: "PaymentCancelled", args: { payer } }),
    client.getContractEvents({ ...range, eventName: "PaymentReleased", args: { paymentId: ids } }),
  ]);
  const closes = new Map<string, { tx: string; block: bigint }>();
  for (const l of [...cancelled, ...released]) closes.set(l.args.paymentId!.toString(), { tx: l.transactionHash, block: l.blockNumber });
  const blocks = [...new Set([...closes.values()].map((c) => c.block))];
  const times = new Map<bigint, number>();
  await Promise.all(
    blocks.map(async (b) => {
      const block = await client.getBlock({ blockNumber: b });
      times.set(b, Number(block.timestamp) * 1000);
    }),
  );

  const rows = await Promise.all(
    ids.map(async (id): Promise<HistoryPayment | null> => {
      const p = await client.readContract({ address: escrow, abi: escrowAbi, functionName: "getPayment", args: [id] });
      const status = STATUS[p.status];
      if (!status) return null;
      let note = "";
      try {
        note = hexToString(p.memo, { size: 32 }).replace(/\0+$/, "");
      } catch {}
      const key = id.toString();
      const close = status === "held" ? undefined : closes.get(key);
      return {
        id: key,
        amount: p.amount,
        recipient: p.recipient,
        note,
        createdAt: Number(p.createdAt) * 1000,
        releaseAt: Number(p.releaseAt) * 1000,
        status,
        closedAt: close ? (times.get(close.block) ?? null) : null,
        payTx: payTx.get(key),
        closeTx: close?.tx,
      };
    }),
  );
  return rows.filter((r) => r !== null);
}
