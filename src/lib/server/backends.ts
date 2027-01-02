import { demoPayments } from "@/lib/demo-data";
import { usdcToDecimal } from "@/lib/usdc";
import { demoStateKey, parseDemoLimits } from "@/lib/mandate";
import type { EscrowService } from "@/lib/server/escrow-service";
import type { TokenRecord } from "@/lib/server/token-store";
import { PaymentError, type PaymentBackend, type PaymentView } from "@/lib/server/types";

/** Pembayaran asli: satu token = satu izin (mandate) di kontrak. */
export function realBackend(service: EscrowService, record: TokenRecord): PaymentBackend {
  const mandateId = BigInt(record.mandateId);
  return {
    mode: "real",
    agentLabel: record.label,
    pay: ({ recipient, amount, note }) => service.pay({ mandateId, recipient, amount, note }),
    async list({ status, limit }) {
      const rows = await service.listPayments(mandateId, status ? 50 : limit);
      return (status ? rows.filter((r) => r.status === status) : rows).slice(0, limit);
    },
    async get(id) {
      if (!/^\d{1,30}$/.test(id)) return null;
      return service.getPayment(BigInt(id), mandateId);
    },
    limits: () => service.limits(mandateId),
  };
}

// ------------------------------------------------------------------ mode contoh

export const DEMO_LIMITS = {
  maxPerPayment: BigInt(50_000_000),
  totalLimit: BigInt(200_000_000),
  delaySeconds: 24 * 60 * 60,
};

type DemoState = { spent: bigint; payments: PaymentView[] };
/**
 * Pembayaran contoh disimpan di memori server per token, hanya sebagai contoh. Bisa hilang kapan saja
 * (misalnya server Vercel tidur), dan tidak ada uang atau blockchain yang dipakai.
 */
const demoStates = new Map<string, DemoState>();

function demoState(token: string): DemoState {
  let s = demoStates.get(token);
  if (!s) {
    if (demoStates.size > 500) demoStates.clear();
    s = { spent: BigInt(0), payments: [] };
    demoStates.set(token, s);
  }
  return s;
}

function sampleViews(now: number): PaymentView[] {
  return demoPayments(now).map((p) => ({
    id: p.id,
    status: p.status,
    recipient: p.recipient,
    amount_usdc: usdcToDecimal(p.amount),
    note: p.memo,
    created_at: new Date(p.createdAt).toISOString(),
    release_at: new Date(p.releaseAt).toISOString(),
    cancellable_until: p.status === "held" && p.releaseAt > now ? new Date(p.releaseAt).toISOString() : null,
    mode: "demo",
  }));
}

export function demoBackend(token: string, label = "Agent contoh", clock: () => number = Date.now): PaymentBackend {
  const state = demoState(demoStateKey(token));
  // Token contoh dari halaman membawa batas izin yang diatur pemilik. Token lama tanpa batas memakai batas bawaan.
  const own = parseDemoLimits(token);
  const L = own ?? DEMO_LIMITS;
  const expiresAtMs = () => (own ? own.expiresAt * 1000 : clock() + 30 * 86_400_000);
  const all = () => [...state.payments, ...sampleViews(clock())];
  return {
    mode: "demo",
    agentLabel: label,
    async pay({ recipient, amount, note }) {
      if (amount <= BigInt(0)) throw new PaymentError("The amount must be more than 0.");
      if (clock() >= expiresAtMs()) throw new PaymentError("This spending permission has expired. Ask the owner to create a new one.");
      if (amount > L.maxPerPayment) throw new PaymentError("The amount is above the per-payment limit the owner set.");
      if (state.spent + amount > L.totalLimit) throw new PaymentError("The amount is above what is left of the total budget the owner set.");
      if (new TextEncoder().encode(note).length > 31) throw new PaymentError("note is too long: keep it under 32 bytes");
      state.spent += amount;
      const now = clock();
      const releaseAt = now + L.delaySeconds * 1000;
      const view: PaymentView = {
        id: `contoh-${state.payments.length + 101}`,
        status: "held",
        recipient,
        amount_usdc: usdcToDecimal(amount),
        note,
        created_at: new Date(now).toISOString(),
        release_at: new Date(releaseAt).toISOString(),
        cancellable_until: new Date(releaseAt).toISOString(),
        mode: "demo",
      };
      state.payments.unshift(view);
      return view;
    },
    async list({ status, limit }) {
      return all().filter((p) => !status || p.status === status).slice(0, limit);
    },
    async get(id) {
      return all().find((p) => p.id === id) ?? null;
    },
    async limits() {
      return {
        active: clock() < expiresAtMs(),
        max_per_payment_usdc: usdcToDecimal(L.maxPerPayment),
        remaining_usdc: usdcToDecimal(L.totalLimit - state.spent),
        waiting_period_seconds: L.delaySeconds,
        expires_at: new Date(expiresAtMs()).toISOString(),
        mode: "demo",
      };
    },
  };
}
