import { demoPayments } from "@/lib/demo-data";
import { decimalToUsdc, usdcToDecimal } from "@/lib/usdc";
import { demoStateKey, parseDemoLimits } from "@/lib/mandate";
import type { EscrowService } from "@/lib/server/escrow-service";
import type { TokenRecord } from "@/lib/server/token-store";
import { PaymentError, type PaymentBackend, type PaymentView } from "@/lib/server/types";

/** Live payments: one token = one mandate in the contract. */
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

// ------------------------------------------------------------------ demo mode

export const DEMO_LIMITS = {
  maxPerPayment: BigInt(50_000_000),
  totalLimit: BigInt(200_000_000),
  delaySeconds: 24 * 60 * 60,
};

/** cancelledSamples: ids of built-in samples the owner cancelled, with the cancel time. */
type DemoState = { spent: bigint; payments: PaymentView[]; cancelledSamples: Map<string, number> };
/**
 * Demo payments live in server memory per token, as samples only. They may vanish at any time
 * (for example when the Vercel server sleeps), and no money or blockchain is used.
 */
const demoStates = new Map<string, DemoState>();

function demoState(token: string): DemoState {
  let s = demoStates.get(token);
  if (!s) {
    if (demoStates.size > 500) demoStates.clear();
    s = { spent: BigInt(0), payments: [], cancelledSamples: new Map() };
    demoStates.set(token, s);
  }
  return s;
}

/** A built-in sample that is already cancelled counts as cancelled 15 minutes after payment. */
const SAMPLE_CANCEL_AFTER_MS = 15 * 60_000;

function sampleViews(now: number, cancelled: Map<string, number> = new Map()): PaymentView[] {
  return demoPayments(now).map((p) => {
    const cancelledAt = cancelled.get(p.id);
    const status = cancelledAt !== undefined ? "cancelled" : p.status;
    const closedAt =
      cancelledAt ?? (p.status === "released" ? p.releaseAt : p.status === "cancelled" ? p.createdAt + SAMPLE_CANCEL_AFTER_MS : null);
    return {
    id: p.id,
    status,
    recipient: p.recipient,
    amount_usdc: usdcToDecimal(p.amount),
    note: p.memo,
    created_at: new Date(p.createdAt).toISOString(),
    release_at: new Date(p.releaseAt).toISOString(),
    cancellable_until: status === "held" && p.releaseAt > now ? new Date(p.releaseAt).toISOString() : null,
    closed_at: closedAt === null ? null : new Date(closedAt).toISOString(),
    mode: "demo",
  };
  });
}

export function demoBackend(token: string, label = "Demo agent", clock: () => number = Date.now): PaymentBackend {
  const state = demoState(demoStateKey(token));
  // A demo token from the page carries the limits the owner set. An older token without limits uses the default limits.
  const own = parseDemoLimits(token);
  const L = own ?? DEMO_LIMITS;
  const expiresAtMs = () => (own ? own.expiresAt * 1000 : clock() + 30 * 86_400_000);
  const all = () => {
    forwardDueDemo(state, clock());
    return [...state.payments, ...sampleViews(clock(), state.cancelledSamples)];
  };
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
        id: `demo-${state.payments.length + 101}`,
        status: "held",
        recipient,
        amount_usdc: usdcToDecimal(amount),
        note,
        created_at: new Date(now).toISOString(),
        release_at: new Date(releaseAt).toISOString(),
        cancellable_until: new Date(releaseAt).toISOString(),
        closed_at: null,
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

/**
 * Demo scheduler: like the live scheduler, payments still held whose waiting period is over are marked
 * "released". It runs every time demo data is read, so no background process is needed.
 */
function forwardDueDemo(state: DemoState, now: number) {
  for (const p of state.payments) {
    if (p.status === "held" && Date.parse(p.release_at) <= now) {
      p.status = "released";
      p.cancellable_until = null;
      p.closed_at = p.release_at;
    }
  }
}

export class CancelError extends Error {}

/**
 * Cancels a demo payment with the same rules as cancel() in the contract: only while held and before the waiting
 * period ends. The money "returns" to the owner, so the mandate's remaining limit goes back up. This is called from the
 * owner's page (not an MCP tool), because the agent is not allowed to cancel.
 */
export function cancelDemoPayment(token: string, id: string, clock: () => number = Date.now): PaymentView {
  const state = demoState(demoStateKey(token));
  const now = clock();
  forwardDueDemo(state, now);
  const own = state.payments.find((p) => p.id === id);
  if (own) {
    if (own.status !== "held") throw new CancelError("This payment is no longer held, so it can't be cancelled.");
    if (Date.parse(own.release_at) <= now) throw new CancelError("The waiting period is over, so this payment can no longer be cancelled.");
    own.status = "cancelled";
    own.cancellable_until = null;
    own.closed_at = new Date(now).toISOString();
    state.spent -= decimalToUsdc(own.amount_usdc) ?? BigInt(0);
    if (state.spent < BigInt(0)) state.spent = BigInt(0);
    return own;
  }
  const sample = sampleViews(now, state.cancelledSamples).find((p) => p.id === id);
  if (!sample) throw new CancelError("Payment not found.");
  if (sample.status !== "held") throw new CancelError("This payment is no longer held, so it can't be cancelled.");
  if (Date.parse(sample.release_at) <= now) throw new CancelError("The waiting period is over, so this payment can no longer be cancelled.");
  state.cancelledSamples.set(id, now);
  return { ...sample, status: "cancelled", cancellable_until: null, closed_at: new Date(now).toISOString() };
}
