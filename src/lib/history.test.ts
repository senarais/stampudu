import { describe, expect, it } from "vitest";
import { filterHistory, groupByDay, historyFromView, summarizeHistory } from "@/lib/history";
import type { HistoryPayment } from "@/lib/held-payments";

const U = (n: number) => BigInt(Math.round(n * 1_000_000));
const day = 86_400_000;
const now = new Date(2026, 11, 28, 10, 0).getTime();
const row = (id: string, status: HistoryPayment["status"], amount: number, createdAt: number, note = ""): HistoryPayment => ({
  id,
  status,
  amount: U(amount),
  recipient: `0x5ea70000000000000000000000000000000000${id.padStart(2, "0")}`,
  note,
  createdAt,
  releaseAt: createdAt + day,
  closedAt: status === "held" ? null : createdAt + 60_000,
});

const rows = [
  row("1", "released", 12, now - 30 * 3600_000, "Bike rental"),
  row("2", "held", 4.2, now - 20 * 60_000, "Weather data"),
  row("3", "cancelled", 49.99, now - 26 * 3600_000, "Odd subscription"),
  row("4", "held", 8, now - 60_000, "Office coffee"),
];

describe("payment history", () => {
  it("filters by status and keyword, newest first", () => {
    expect(filterHistory(rows, "all", "").map((p) => p.id)).toEqual(["4", "2", "3", "1"]);
    expect(filterHistory(rows, "held", "").map((p) => p.id)).toEqual(["4", "2"]);
    expect(filterHistory(rows, "cancelled", "").map((p) => p.id)).toEqual(["3"]);
    expect(filterHistory(rows, "all", "COFFEE").map((p) => p.id)).toEqual(["4"]);
    expect(filterHistory(rows, "all", "0x5ea7").length).toBe(4);
    expect(filterHistory(rows, "released", "coffee")).toEqual([]);
  });

  it("sums per status", () => {
    const s = summarizeHistory(rows);
    expect(s.count).toEqual({ all: 4, held: 2, released: 1, cancelled: 1 });
    expect(s.total.all).toBe(U(74.19));
    expect(s.total.held).toBe(U(12.2));
    expect(s.total.cancelled).toBe(U(49.99));
  });

  it("groups by day: today, yesterday, then the date", () => {
    const old = row("5", "released", 1, now - 3 * day);
    const groups = groupByDay(filterHistory([...rows, old], "all", ""), now);
    expect(groups.map((g) => g.label.split(",")[0])).toEqual(["Today", "Yesterday", groups[2].label.split(",")[0]]);
    expect(groups[0].rows.map((p) => p.id)).toEqual(["4", "2"]);
    expect(groups[1].rows.map((p) => p.id)).toEqual(["3", "1"]);
    expect(groups[2].label).toMatch(/2026/);
  });

  it("reads demo data from the MCP server, with or without a close time", () => {
    const base = { id: "demo-4", amount_usdc: "49.99", recipient: "0x1", note: "x", created_at: "2026-12-27T08:00:00.000Z", release_at: "2026-12-28T08:00:00.000Z" };
    const closed = historyFromView({ ...base, status: "cancelled", closed_at: "2026-12-27T08:15:00.000Z" });
    expect(closed.closedAt).toBe(Date.parse("2026-12-27T08:15:00.000Z"));
    expect(closed.amount).toBe(U(49.99));
    expect(historyFromView({ ...base, status: "held" }).closedAt).toBeNull();
    expect(historyFromView({ ...base, status: "held", closed_at: null }).closedAt).toBeNull();
  });
});
