import { describe, expect, it } from "vitest";
import type { AgentPayment } from "@/lib/held-payments";
import { markAllRead, mergeNotices, parseStore, unreadCount } from "@/lib/notifications";

const pay = (id: string, createdAt: number, amount = BigInt(1_000_000)): AgentPayment => ({
  id,
  amount,
  recipient: "0x0000000000000000000000000000000000000001",
  note: `pay ${id}`,
  createdAt,
  releaseAt: createdAt + 3_600_000,
  status: "held",
});

describe("agent payment notifications", () => {
  it("first time: old payments become read history, with no new notification", () => {
    const { store, fresh } = mergeNotices(null, [pay("a", 1), pay("b", 2)], 100);
    expect(fresh).toEqual([]);
    expect(store.since).toBe(100);
    expect(store.items.map((n) => n.id)).toEqual(["b", "a"]);
    expect(unreadCount(store)).toBe(0);
  });

  it("a payment made after watching started is still notified, even when read in the first load", () => {
    const { fresh } = mergeNotices(null, [pay("old", 50), pay("new", 120)], 100);
    expect(fresh.map((n) => n.id)).toEqual(["new"]);
  });

  it("new payments become unread notifications, newest first", () => {
    const first = mergeNotices(null, [pay("a", 1)], 100).store;
    const { store, fresh } = mergeNotices(first, [pay("a", 1), pay("c", 300, BigInt(8_000_000)), pay("b", 200)], 400);
    expect(fresh.map((n) => n.id)).toEqual(["b", "c"]);
    expect(fresh[1].amount).toBe("8000000");
    expect(store.items.map((n) => n.id)).toEqual(["c", "b", "a"]);
    expect(store.since).toBe(100);
    expect(unreadCount(store)).toBe(2);
  });

  it("a known payment is not notified twice", () => {
    const s1 = mergeNotices(mergeNotices(null, [], 0).store, [pay("x", 5)], 10).store;
    const again = mergeNotices(s1, [pay("x", 5)], 20);
    expect(again.fresh).toEqual([]);
    expect(unreadCount(again.store)).toBe(1);
  });

  it("mark as read, and a broken store counts as empty", () => {
    const s = mergeNotices(mergeNotices(null, [], 0).store, [pay("x", 5)], 10).store;
    expect(unreadCount(markAllRead(s))).toBe(0);
    expect(parseStore("not json")).toBeNull();
    expect(parseStore(JSON.stringify({ items: [] }))).toBeNull();
    expect(parseStore(JSON.stringify(s))?.items).toHaveLength(1);
  });

  it("keeps at most 50", () => {
    const many = Array.from({ length: 60 }, (_, i) => pay(String(i), i + 1));
    const s = mergeNotices(mergeNotices(null, [], 0).store, many, 100).store;
    expect(s.items).toHaveLength(50);
    expect(s.items[0].id).toBe("59");
  });
});
