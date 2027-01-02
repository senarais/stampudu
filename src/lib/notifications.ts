import type { AgentPayment } from "@/lib/held-payments";

/** One "agent paid" notification, stored in localStorage per wallet or per demo token. */
export type PaymentNotice = {
  id: string;
  /** Amount in USDC's smallest unit, as text so it can be stored as JSON. */
  amount: string;
  recipient: string;
  note: string;
  createdAt: number;
  releaseAt: number;
  read: boolean;
};

export type NoticeStore = {
  items: PaymentNotice[];
  /** When watching this wallet or token started. Payments before this time count as already-read history. */
  since: number;
};

/** How many notifications are kept. */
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
 * Merges the latest payments into the notification list.
 * - Payments made before watching started (`since`) count as already-read history, so opening
 *   the app for the first time doesn't bring up a pile of old notifications.
 * - Other payments not seen before become new (unread) notifications and are returned in `fresh`.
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
