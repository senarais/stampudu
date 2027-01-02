import {
  BaseError,
  ContractFunctionRevertedError,
  decodeEventLog,
  type Account,
  type Address,
  type Chain,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import { escrowAbi } from "@/lib/escrow-abi";

/**
 * Automatic release. The Supabase scheduler calls /api/release every minute; this function finds payments
 * still held whose waiting period is over, then calls releaseMany() on the contract. Anyone may call release() after
 * the waiting period, and the money always goes to the recorded recipient, so the relayer wallet can't redirect it.
 * The contract itself refuses payments still in their waiting period or already cancelled.
 */
export type ReleaseDeps = {
  publicClient: PublicClient;
  walletClient: WalletClient<Transport, Chain | undefined, Account | undefined>;
  account: Account | Address;
  escrow: Address;
  fromBlock?: bigint;
};

export type ReleaseResult = {
  /** Payments still held that were checked. */
  checked: number;
  /** Those whose waiting period was over when checked. */
  due: string[];
  /** Those actually released in this transaction (from PaymentReleased events). */
  released: string[];
  tx_hash: `0x${string}` | null;
};

/** At most this many payments per transaction, to keep gas low. The rest go in the next run. */
export const RELEASE_BATCH = 25;

export async function findDuePayments(deps: Pick<ReleaseDeps, "publicClient" | "escrow" | "fromBlock">) {
  const { publicClient, escrow } = deps;
  const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
  const window = BigInt(9_000);
  const fromBlock = deps.fromBlock ?? (latest > window ? latest - window : BigInt(0));
  const held = await publicClient.getContractEvents({ address: escrow, abi: escrowAbi, eventName: "PaymentHeld", fromBlock, toBlock: "latest" });
  const ids = [...new Set(held.map((l) => l.args.paymentId!))];
  const now = BigInt((await publicClient.getBlock({ blockTag: "latest" })).timestamp);
  let checked = 0;
  const due: bigint[] = [];
  for (const id of ids) {
    const p = await publicClient.readContract({ address: escrow, abi: escrowAbi, functionName: "getPayment", args: [id] });
    if (p.status !== 1) continue; // 1 = still held
    checked++;
    if (p.releaseAt <= now) due.push(id);
  }
  return { checked, due };
}

export async function releaseDuePayments(deps: ReleaseDeps): Promise<ReleaseResult> {
  const { publicClient, walletClient, account, escrow } = deps;
  const { checked, due } = await findDuePayments(deps);
  const batch = due.slice(0, RELEASE_BATCH);
  if (!batch.length) return { checked, due: [], released: [], tx_hash: null };
  let hash: `0x${string}`;
  try {
    const { request } = await publicClient.simulateContract({ address: escrow, abi: escrowAbi, functionName: "releaseMany", args: [batch], account });
    hash = await walletClient.writeContract(request);
  } catch (err) {
    throw new ReleaseError(describe(err));
  }
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new ReleaseError("The release transaction failed.");
  const released: string[] = [];
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== escrow.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: escrowAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "PaymentReleased") released.push(ev.args.paymentId.toString());
    } catch {
      /* another log */
    }
  }
  return { checked, due: batch.map(String), released, tx_hash: hash };
}

export class ReleaseError extends Error {}

/** A short message without the raw node text (which could contain the RPC URL). */
function describe(err: unknown): string {
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) return `The contract refused: ${revert.data?.errorName ?? "revert"}.`;
    if (/insufficient funds/i.test(err.message)) return "The relayer wallet has no Base Sepolia ETH for gas.";
  }
  return "Could not send the release transaction right now.";
}
