/** The data shape the MCP server returns to the AI agent. Amounts are always USDC decimal strings, for example "4.20". */
export type PaymentView = {
  id: string;
  status: "held" | "cancelled" | "released";
  recipient: string;
  amount_usdc: string;
  note: string;
  created_at: string;
  release_at: string;
  /** While the status is "held" and before release_at, the wallet owner can still cancel. */
  cancellable_until: string | null;
  /** When the payment was cancelled or released, if known (demo mode). */
  closed_at?: string | null;
  tx_hash?: string;
  mode: "real" | "demo";
};

export type SpendingLimit = {
  active: boolean;
  max_per_payment_usdc: string;
  remaining_usdc: string;
  waiting_period_seconds: number;
  expires_at: string;
  mode: "real" | "demo";
};

export class PaymentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentError";
  }
}

/** One payment source for one agent token: live (the contract on Base Sepolia) or demo (made-up data). */
export interface PaymentBackend {
  mode: "real" | "demo";
  agentLabel: string;
  pay(input: { recipient: `0x${string}`; amount: bigint; note: string }): Promise<PaymentView>;
  list(input: { status?: PaymentView["status"]; limit: number }): Promise<PaymentView[]>;
  get(id: string): Promise<PaymentView | null>;
  limits(): Promise<SpendingLimit>;
}
