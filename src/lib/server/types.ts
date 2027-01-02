/** Bentuk data yang dikembalikan server MCP ke AI agent. Nominal selalu string desimal USDC, misalnya "4.20". */
export type PaymentView = {
  id: string;
  status: "held" | "cancelled" | "released";
  recipient: string;
  amount_usdc: string;
  note: string;
  created_at: string;
  release_at: string;
  /** Selama status "held" dan sebelum release_at, pemilik dompet masih bisa membatalkan. */
  cancellable_until: string | null;
  /** Kapan pembayaran dibatalkan atau diteruskan, kalau diketahui (mode contoh). */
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

/** Satu sumber pembayaran untuk satu token agent: asli (kontrak di Base Sepolia) atau contoh (data karangan). */
export interface PaymentBackend {
  mode: "real" | "demo";
  agentLabel: string;
  pay(input: { recipient: `0x${string}`; amount: bigint; note: string }): Promise<PaymentView>;
  list(input: { status?: PaymentView["status"]; limit: number }): Promise<PaymentView[]>;
  get(id: string): Promise<PaymentView | null>;
  limits(): Promise<SpendingLimit>;
}
