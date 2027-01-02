/**
 * Made-up data for demo mode. Every name, address and amount here is invented,
 * not a real wallet or shop.
 */
import type { PaymentStatus } from "@/components/ui/status";

export type DemoPayment = {
  id: string;
  agent: string;
  recipientName: string;
  recipient: string;
  amount: bigint;
  memo: string;
  createdAt: number;
  releaseAt: number;
  status: PaymentStatus;
};

export const DEMO_WALLET = "0xDe30000000000000000000000000000000c0de01";

const usdc = (n: number) => BigInt(Math.round(n * 1_000_000));

/** Demo payments relative to `now` (ms). */
export function demoPayments(now: number): DemoPayment[] {
  const min = 60_000;
  const hour = 60 * min;
  return [
    {
      id: "demo-1",
      agent: "Research agent",
      recipientName: "Weather data API",
      recipient: "0x5ea7000000000000000000000000000000000a01",
      amount: usdc(4.2),
      memo: "1-month data plan",
      createdAt: now - 20 * min,
      releaseAt: now - 20 * min + 24 * hour,
      status: "held",
    },
    {
      id: "demo-2",
      agent: "Shopping agent",
      recipientName: "Stationery shop",
      recipient: "0x5ea7000000000000000000000000000000000b02",
      amount: usdc(18.5),
      memo: "A4 paper and ink",
      createdAt: now - 3 * hour,
      releaseAt: now - 3 * hour + 24 * hour,
      status: "held",
    },
    {
      id: "demo-3",
      agent: "Travel agent",
      recipientName: "Bike rental",
      recipient: "0x5ea7000000000000000000000000000000000c03",
      amount: usdc(12),
      memo: "2-day rental",
      createdAt: now - 30 * hour,
      releaseAt: now - 6 * hour,
      status: "released",
    },
    {
      id: "demo-4",
      agent: "Shopping agent",
      recipientName: "Unknown subscription shop",
      recipient: "0x5ea7000000000000000000000000000000000d04",
      amount: usdc(49.99),
      memo: "Automatic renewal",
      createdAt: now - 26 * hour,
      releaseAt: now - 2 * hour,
      status: "cancelled",
    },
  ];
}

/** Demo notifications for the landing page feed. */
export const demoFeed = [
  { agent: "Research agent", what: "paid a weather data API", amount: usdc(4.2) },
  { agent: "Shopping agent", what: "paid a stationery shop", amount: usdc(18.5) },
  { agent: "Travel agent", what: "paid a bike rental", amount: usdc(12) },
  { agent: "Shopping agent", what: "tried to pay an unknown subscription", amount: usdc(49.99) },
  { agent: "Research agent", what: "paid for journal access", amount: usdc(2.5) },
];
