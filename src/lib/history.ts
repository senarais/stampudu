import type { HistoryPayment } from "@/lib/held-payments";
import { paymentFromView } from "@/lib/held-payments";

export type HistoryFilter = "all" | "held" | "released" | "cancelled";

/** Ubah pembayaran dari server MCP (mode contoh) ke baris riwayat. */
export function historyFromView(
  p: Parameters<typeof paymentFromView>[0] & { closed_at?: string | null; tx_hash?: string },
): HistoryPayment {
  const closed = p.closed_at ? Date.parse(p.closed_at) : NaN;
  return { ...paymentFromView(p), closedAt: Number.isFinite(closed) ? closed : null, payTx: p.tx_hash };
}

/** Saring menurut status dan kata kunci (catatan atau alamat penerima), terbaru di atas. */
export function filterHistory(rows: HistoryPayment[], filter: HistoryFilter, query: string): HistoryPayment[] {
  const q = query.trim().toLowerCase();
  return rows
    .filter((p) => filter === "all" || p.status === filter)
    .filter((p) => !q || p.note.toLowerCase().includes(q) || p.recipient.toLowerCase().includes(q))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export type HistorySummary = {
  count: Record<HistoryFilter, number>;
  total: Record<HistoryFilter, bigint>;
};

export function summarizeHistory(rows: HistoryPayment[]): HistorySummary {
  const count: Record<HistoryFilter, number> = { all: 0, held: 0, released: 0, cancelled: 0 };
  const total: Record<HistoryFilter, bigint> = { all: BigInt(0), held: BigInt(0), released: BigInt(0), cancelled: BigInt(0) };
  for (const p of rows) {
    count.all += 1;
    count[p.status] += 1;
    total.all += p.amount;
    total[p.status] += p.amount;
  }
  return { count, total };
}

const dayKey = (ms: number) => {
  const d = new Date(ms);
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
};

/** Kelompokkan per hari (zona waktu browser): "Hari ini", "Kemarin", lalu tanggalnya. Urutan baris tetap. */
export function groupByDay(rows: HistoryPayment[], now: number): { key: string; label: string; rows: HistoryPayment[] }[] {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(new Date(now).setDate(new Date(now).getDate() - 1)).getTime());
  const groups: { key: string; label: string; rows: HistoryPayment[] }[] = [];
  for (const p of rows) {
    const key = dayKey(p.createdAt);
    let g = groups.find((x) => x.key === key);
    if (!g) {
      const label =
        key === today
          ? "Hari ini"
          : key === yesterday
            ? "Kemarin"
            : new Date(p.createdAt).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric" });
      g = { key, label, rows: [] };
      groups.push(g);
    }
    g.rows.push(p);
  }
  return groups;
}
