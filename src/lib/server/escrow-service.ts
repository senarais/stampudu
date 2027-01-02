import {
  BaseError,
  ContractFunctionRevertedError,
  decodeEventLog,
  hexToString,
  stringToHex,
  type Account,
  type Address,
  type Chain,
  type PublicClient,
  type Transport,
  type WalletClient,
} from "viem";
import { escrowAbi, STATUS_NAMES } from "@/lib/escrow-abi";
import { usdcToDecimal } from "@/lib/usdc";
import { PaymentError, type PaymentView, type SpendingLimit } from "@/lib/server/types";
import { releaseDuePayments } from "@/lib/server/release-due";

export type EscrowDeps = {
  publicClient: PublicClient;
  walletClient: WalletClient<Transport, Chain | undefined, Account | undefined>;
  /** Operator (relayer) account. On the server: the RELAYER_PRIVATE_KEY account. In local tests: an unlocked anvil account. */
  account: Account | Address;
  escrow: Address;
  /** Block the contract was deployed at, so history searches don't go too far back. */
  fromBlock?: bigint;
};

export type Mandate = {
  owner: Address;
  operator: Address;
  maxPerPayment: bigint;
  totalLimit: bigint;
  spent: bigint;
  delay: bigint;
  expiresAt: bigint;
  active: boolean;
};

const iso = (seconds: bigint | number) => new Date(Number(seconds) * 1000).toISOString();

/** The payment note is stored in the contract as bytes32: at most 31 bytes of text. */
export function noteToMemo(note: string): `0x${string}` {
  const bytes = new TextEncoder().encode(note);
  if (bytes.length > 31) throw new PaymentError("note is too long: keep it under 32 bytes");
  return stringToHex(note, { size: 32 });
}

export function memoToNote(memo: `0x${string}`): string {
  try {
    return hexToString(memo, { size: 32 }).replace(/\0+$/, "");
  } catch {
    return "";
  }
}

const REVERT_TEXT: Record<string, string> = {
  NotOperator: "This Stampudu server is not the operator of this spending permission.",
  MandateInactive: "The owner has revoked this spending permission.",
  MandateExpired: "This spending permission has expired. Ask the owner to create a new one.",
  OverPerPaymentLimit: "The amount is above the per-payment limit the owner set.",
  OverTotalLimit: "The amount is above what is left of the total budget the owner set.",
  ZeroAmount: "The amount must be more than 0.",
  ZeroAddress: "The recipient address is not valid.",
  BadRecipient: "The recipient address is not valid: it is the Stampudu escrow contract itself.",
  TransferAmountMismatch: "The token moved a different amount than requested, so the payment was stopped.",
  ERC20InsufficientAllowance: "The owner has not approved enough USDC for Stampudu yet.",
  ERC20InsufficientBalance: "The owner's wallet does not have enough USDC.",
};

/** Turns a contract revert into a message an AI agent can understand. The raw node message is not passed on. */
export function explainRevert(err: unknown): PaymentError {
  if (err instanceof PaymentError) return err;
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName ?? "";
      if (REVERT_TEXT[name]) return new PaymentError(REVERT_TEXT[name]);
      const reason = (revert.reason ?? "").toLowerCase();
      if (reason.includes("allowance")) return new PaymentError(REVERT_TEXT.ERC20InsufficientAllowance);
      if (reason.includes("balance")) return new PaymentError(REVERT_TEXT.ERC20InsufficientBalance);
    }
  }
  return new PaymentError("The payment could not be sent to Base Sepolia right now. Try again later.");
}

export function createEscrowService(deps: EscrowDeps) {
  const { publicClient, walletClient, account, escrow } = deps;
  const operatorAddress = typeof account === "string" ? account : account.address;

  async function getMandate(mandateId: bigint): Promise<Mandate | null> {
    const m = await publicClient.readContract({ address: escrow, abi: escrowAbi, functionName: "getMandate", args: [mandateId] });
    if (m.owner === "0x0000000000000000000000000000000000000000") return null;
    return {
      owner: m.owner,
      operator: m.operator,
      maxPerPayment: m.maxPerPayment,
      totalLimit: m.totalLimit,
      spent: m.spent,
      delay: m.delay,
      expiresAt: m.expiresAt,
      active: m.active,
    };
  }

  async function getPaymentRaw(paymentId: bigint) {
    const p = await publicClient.readContract({ address: escrow, abi: escrowAbi, functionName: "getPayment", args: [paymentId] });
    return p.status === 0 ? null : p;
  }

  function toView(id: bigint, p: NonNullable<Awaited<ReturnType<typeof getPaymentRaw>>>, nowSec: number, txHash?: string): PaymentView {
    const status = STATUS_NAMES[p.status] as PaymentView["status"];
    return {
      id: id.toString(),
      status,
      recipient: p.recipient,
      amount_usdc: usdcToDecimal(p.amount),
      note: memoToNote(p.memo),
      created_at: iso(p.createdAt),
      release_at: iso(p.releaseAt),
      cancellable_until: status === "held" && Number(p.releaseAt) > nowSec ? iso(p.releaseAt) : null,
      ...(txHash ? { tx_hash: txHash } : {}),
      mode: "real",
    };
  }

  async function nowSeconds() {
    const block = await publicClient.getBlock();
    return Number(block.timestamp);
  }

  return {
    operatorAddress,

    getMandate,

    async limits(mandateId: bigint): Promise<SpendingLimit> {
      const m = await getMandate(mandateId);
      if (!m) throw new PaymentError("This spending permission does not exist.");
      const now = await nowSeconds();
      return {
        active: m.active && Number(m.expiresAt) > now,
        max_per_payment_usdc: usdcToDecimal(m.maxPerPayment),
        remaining_usdc: usdcToDecimal(m.totalLimit - m.spent),
        waiting_period_seconds: Number(m.delay),
        expires_at: iso(m.expiresAt),
        mode: "real",
      };
    },

    async pay(input: { mandateId: bigint; recipient: Address; amount: bigint; note: string }): Promise<PaymentView> {
      const memo = noteToMemo(input.note);
      let hash: `0x${string}`;
      try {
        const { request } = await publicClient.simulateContract({
          address: escrow,
          abi: escrowAbi,
          functionName: "pay",
          args: [input.mandateId, input.recipient, input.amount, memo],
          account,
        });
        hash = await walletClient.writeContract(request);
      } catch (err) {
        throw explainRevert(err);
      }
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new PaymentError("The payment transaction failed on Base Sepolia.");
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== escrow.toLowerCase()) continue;
        try {
          const ev = decodeEventLog({ abi: escrowAbi, data: log.data, topics: log.topics });
          if (ev.eventName === "PaymentHeld") {
            const p = await getPaymentRaw(ev.args.paymentId);
            if (p) return toView(ev.args.paymentId, p, await nowSeconds(), hash);
          }
        } catch {
          /* other log */
        }
      }
      throw new PaymentError("The payment was sent but Stampudu could not read it back yet.");
    },

    async getPayment(paymentId: bigint, mandateId: bigint): Promise<PaymentView | null> {
      const p = await getPaymentRaw(paymentId);
      if (!p || p.mandateId !== mandateId) return null;
      return toView(paymentId, p, await nowSeconds());
    },

    /** Automatic release: releases every payment whose waiting period is over (called by the scheduler). */
    releaseDue: () => releaseDuePayments(deps),

    async listPayments(mandateId: bigint, limit: number): Promise<PaymentView[]> {
      const latest = await publicClient.getBlockNumber({ cacheTime: 0 });
      const window = BigInt(9_000);
      const fromBlock = deps.fromBlock ?? (latest > window ? latest - window : BigInt(0));
      const logs = await publicClient.getContractEvents({
        address: escrow,
        abi: escrowAbi,
        eventName: "PaymentHeld",
        // Filtered here so it doesn't depend on each RPC's topic filter support.
        fromBlock,
        toBlock: "latest",
      });
      const ids = logs
        .filter((l) => l.args.mandateId === mandateId)
        .map((l) => l.args.paymentId!)
        .reverse()
        .slice(0, limit);
      const now = await nowSeconds();
      const views: PaymentView[] = [];
      for (const id of ids) {
        const p = await getPaymentRaw(id);
        if (p) views.push(toView(id, p, now));
      }
      return views;
    },
  };
}

export type EscrowService = ReturnType<typeof createEscrowService>;
