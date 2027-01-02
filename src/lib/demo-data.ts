/**
 * Data buatan untuk "mode contoh". Semua nama, alamat dan nominal di sini karangan,
 * bukan dompet atau toko sungguhan.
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

/** Pembayaran contoh relatif terhadap waktu `now` (ms). */
export function demoPayments(now: number): DemoPayment[] {
  const min = 60_000;
  const hour = 60 * min;
  return [
    {
      id: "contoh-1",
      agent: "Agen Riset",
      recipientName: "API data cuaca",
      recipient: "0x5ea7000000000000000000000000000000000a01",
      amount: usdc(4.2),
      memo: "Langganan data 1 bulan",
      createdAt: now - 20 * min,
      releaseAt: now - 20 * min + 24 * hour,
      status: "held",
    },
    {
      id: "contoh-2",
      agent: "Agen Belanja",
      recipientName: "Toko alat tulis",
      recipient: "0x5ea7000000000000000000000000000000000b02",
      amount: usdc(18.5),
      memo: "Kertas A4 dan tinta",
      createdAt: now - 3 * hour,
      releaseAt: now - 3 * hour + 24 * hour,
      status: "held",
    },
    {
      id: "contoh-3",
      agent: "Agen Perjalanan",
      recipientName: "Penyewaan sepeda",
      recipient: "0x5ea7000000000000000000000000000000000c03",
      amount: usdc(12),
      memo: "Sewa 2 hari",
      createdAt: now - 30 * hour,
      releaseAt: now - 6 * hour,
      status: "released",
    },
    {
      id: "contoh-4",
      agent: "Agen Belanja",
      recipientName: "Toko langganan tidak dikenal",
      recipient: "0x5ea7000000000000000000000000000000000d04",
      amount: usdc(49.99),
      memo: "Perpanjangan otomatis",
      createdAt: now - 26 * hour,
      releaseAt: now - 2 * hour,
      status: "cancelled",
    },
  ];
}

/** Notifikasi contoh untuk feed di halaman depan. */
export const demoFeed = [
  { agent: "Agen Riset", what: "membayar API data cuaca", amount: usdc(4.2) },
  { agent: "Agen Belanja", what: "membayar toko alat tulis", amount: usdc(18.5) },
  { agent: "Agen Perjalanan", what: "membayar penyewaan sepeda", amount: usdc(12) },
  { agent: "Agen Belanja", what: "mencoba bayar langganan tidak dikenal", amount: usdc(49.99) },
  { agent: "Agen Riset", what: "membayar akses jurnal", amount: usdc(2.5) },
];
