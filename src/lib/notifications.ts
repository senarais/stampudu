import type { AgentPayment } from "@/lib/held-payments";

/** Satu notifikasi "agent membayar", disimpan di localStorage per dompet atau per token contoh. */
export type PaymentNotice = {
  id: string;
  /** Nominal dalam satuan terkecil USDC, sebagai teks supaya bisa disimpan sebagai JSON. */
  amount: string;
  recipient: string;
  note: string;
  createdAt: number;
  releaseAt: number;
  read: boolean;
};

export type NoticeStore = {
  items: PaymentNotice[];
  /** Kapan dompet atau token ini mulai diawasi. Pembayaran sebelum waktu ini masuk sebagai riwayat yang sudah dibaca. */
  since: number;
};

/** Batas jumlah notifikasi yang disimpan. */
export const MAX_NOTICES = 50;

export function parseStore(raw: string | null | undefined): NoticeStore | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as NoticeStore;
    return Array.isArray(v?.items) && typeof v.since === "number" ? v : null;
  } catch {
    return null;
  }
}

/**
 * Gabungkan pembayaran terbaru ke daftar notifikasi.
 * - Pembayaran yang dibuat sebelum pengawasan dimulai (`since`) masuk sebagai riwayat yang sudah dibaca, supaya membuka
 *   aplikasi pertama kali tidak memunculkan tumpukan notifikasi lama.
 * - Pembayaran lain yang belum pernah terlihat jadi notifikasi baru (belum dibaca) dan dikembalikan di `fresh`.
 */
export function mergeNotices(prev: NoticeStore | null, payments: AgentPayment[], now: number): { store: NoticeStore; fresh: PaymentNotice[] } {
  const since = prev?.since ?? now;
  const known = new Set((prev?.items ?? []).map((n) => n.id));
  const added: PaymentNotice[] = [];
  for (const p of [...payments].sort((a, b) => a.createdAt - b.createdAt)) {
    if (known.has(p.id)) continue;
    known.add(p.id);
    added.push({
      id: p.id,
      amount: p.amount.toString(),
      recipient: p.recipient,
      note: p.note,
      createdAt: p.createdAt,
      releaseAt: p.releaseAt,
      read: p.createdAt < since,
    });
  }
  const items = [...added, ...(prev?.items ?? [])].sort((a, b) => b.createdAt - a.createdAt).slice(0, MAX_NOTICES);
  return { store: { items, since }, fresh: added.filter((n) => !n.read) };
}

export const unreadCount = (s: NoticeStore | null) => (s?.items ?? []).filter((n) => !n.read).length;

export const markAllRead = (s: NoticeStore): NoticeStore => ({ ...s, items: s.items.map((n) => ({ ...n, read: true })) });
