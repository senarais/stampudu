import { describe, expect, it } from "vitest";
import { createMcpHandler } from "@/lib/server/mcp-handler";
import { connect, textOf } from "./mcp-client";

const notReady = () => ({ ok: false as const, missing: ["NEXT_PUBLIC_ESCROW_ADDRESS", "RELAYER_PRIVATE_KEY"] });
const handle = createMcpHandler({ loadReal: notReady });
const RECIPIENT = "0x5ea7000000000000000000000000000000000a01";

describe("MCP server, demo mode (no keys at all)", () => {
  it("the official MCP client connects and sees 4 tools", async () => {
    const client = await connect(handle, "stp_demo_testtoken01");
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(["get_payment", "get_spending_limit", "list_payments", "pay"]);
    const pay = tools.tools.find((t) => t.name === "pay")!;
    expect(pay.annotations?.readOnlyHint).toBe(false);
    expect(tools.tools.find((t) => t.name === "list_payments")!.annotations?.readOnlyHint).toBe(true);
    expect(client.getInstructions()).toContain("demo mode");
    await client.close();
  });

  it("the agent pays, the money is held and can still be cancelled", async () => {
    const client = await connect(handle, "stp_demo_testtoken02");
    const res = await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "4.20", note: "Weather data" } });
    expect(res.isError).toBeFalsy();
    const p = res.structuredContent as Record<string, string>;
    expect(p.status).toBe("held");
    expect(p.amount_usdc).toBe("4.20");
    expect(p.mode).toBe("demo");
    expect(Date.parse(p.release_at) - Date.parse(p.created_at)).toBe(24 * 3600 * 1000);
    expect(p.cancellable_until).toBe(p.release_at);

    const got = await client.callTool({ name: "get_payment", arguments: { payment_id: p.id } });
    expect((got.structuredContent as Record<string, string>).id).toBe(p.id);

    const list = await client.callTool({ name: "list_payments", arguments: { status: "held" } });
    const rows = (list.structuredContent as { payments: Array<{ id: string; status: string }> }).payments;
    expect(rows[0].id).toBe(p.id);
    expect(rows.every((r) => r.status === "held")).toBe(true);

    const lim = await client.callTool({ name: "get_spending_limit", arguments: {} });
    expect((lim.structuredContent as Record<string, string>).remaining_usdc).toBe("195.80");
    await client.close();
  });

  it("refuses amounts over the limit and bad addresses", async () => {
    const client = await connect(handle, "stp_demo_testtoken03");
    const big = await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "75" } });
    expect(big.isError).toBe(true);
    expect(textOf(big)).toContain("per-payment limit");
    const bad = await client.callTool({ name: "pay", arguments: { recipient: "0x123", amount_usdc: "1" } });
    expect(bad.isError).toBe(true);
    const zero = await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "0" } });
    expect(zero.isError).toBe(true);
    const missing = await client.callTool({ name: "get_payment", arguments: { payment_id: "missing" } });
    expect(missing.isError).toBe(true);
    await client.close();
  });

  it("no token gets 401, a live token without server keys gets 503 with the missing key names", async () => {
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    const none = await handle(new Request("http://x/api/mcp", { method: "POST", headers, body }));
    expect(none.status).toBe(401);
    expect(none.headers.get("www-authenticate")).toContain("Bearer");

    const live = `stp_live_${"a".repeat(43)}`;
    const res = await handle(new Request("http://x/api/mcp", { method: "POST", headers: { ...headers, Authorization: `Bearer ${live}` }, body }));
    expect(res.status).toBe(503);
    const j = await res.json();
    expect(j.missing).toEqual(["NEXT_PUBLIC_ESCROW_ADDRESS", "RELAYER_PRIVATE_KEY"]);
    expect(JSON.stringify(j)).not.toContain(live);
  });
});

describe("mandate from the page (feature 3): limits travel in the demo token", () => {
  it("the agent pays automatically within the token's limits, and is refused outside them", async () => {
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    const now = Date.now();
    const r = parseMandateForm({ perPayment: "10", total: "15", delaySeconds: 3600, days: 7 }, now);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const client = await connect(handle, token);

    const limit = await client.callTool({ name: "get_spending_limit", arguments: {} });
    expect(limit.structuredContent).toMatchObject({ max_per_payment_usdc: "10.00", remaining_usdc: "15.00", waiting_period_seconds: 3600 });

    const ok = await client.callTool({ name: "pay", arguments: { recipient: "0x5ea7000000000000000000000000000000000e05", amount_usdc: "9" } });
    expect(ok.isError).toBeFalsy();
    const held = ok.structuredContent as { release_at: string; created_at: string };
    expect(Date.parse(held.release_at) - Date.parse(held.created_at)).toBe(3600 * 1000);

    const over = await client.callTool({ name: "pay", arguments: { recipient: "0x5ea7000000000000000000000000000000000e05", amount_usdc: "10.5" } });
    expect(over.isError).toBe(true);
    expect(textOf(over)).toContain("per-payment limit");
    const budget = await client.callTool({ name: "pay", arguments: { recipient: "0x5ea7000000000000000000000000000000000e05", amount_usdc: "7" } });
    expect(budget.isError).toBe(true);
    expect(textOf(budget)).toContain("total budget");
    await client.close();
  });
});

describe("the waiting period can be changed (feature 4)", () => {
  it("a new waiting period applies to the next payments; old payments and the limit left stay", async () => {
    const { parseMandateForm, demoStateKey } = await import("@/lib/mandate");
    const { newDemoToken, retargetDemoToken } = await import("@/lib/agent-token");
    const r = parseMandateForm({ perPayment: "10", total: "30", delaySeconds: 3600, days: 7 }, Date.now());
    if (!r.ok) throw new Error(r.error);
    const before = newDemoToken(r.limits);
    const after = retargetDemoToken(before, { ...r.limits, delaySeconds: 3 * 86400 });
    expect(after).not.toBe(before);
    expect(demoStateKey(after)).toBe(demoStateKey(before));

    const a = await connect(handle, before);
    const first = (await a.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "8", note: "old" } })).structuredContent as Record<string, string>;
    await a.close();

    const b = await connect(handle, after);
    const limit = await b.callTool({ name: "get_spending_limit", arguments: {} });
    expect(limit.structuredContent).toMatchObject({ remaining_usdc: "22.00", waiting_period_seconds: 3 * 86400 });
    const second = (await b.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "5", note: "new" } })).structuredContent as Record<string, string>;
    expect(Date.parse(second.release_at) - Date.parse(second.created_at)).toBe(3 * 86400 * 1000);

    const list = (await b.callTool({ name: "list_payments", arguments: { status: "held", limit: 20 } })).structuredContent as {
      payments: Record<string, string>[];
    };
    const old = list.payments.find((p) => p.id === first.id)!;
    expect(Date.parse(old.release_at) - Date.parse(old.created_at)).toBe(3600 * 1000);
    expect(list.payments.some((p) => p.id === second.id)).toBe(true);
    await b.close();
  });
});

describe("cancel button (feature 5), demo mode", () => {
  it("the owner cancels during the waiting period: status cancelled, limit restored, the agent can't cancel", async () => {
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    const { cancelDemoPayment } = await import("@/lib/server/backends");
    const r = parseMandateForm({ perPayment: "10", total: "20", delaySeconds: 3600, days: 7 }, Date.now());
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const client = await connect(handle, token);
    const tools = await client.listTools();
    expect(tools.tools.some((t) => /cancel/i.test(t.name))).toBe(false);

    const paid = (await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "8", note: "wrong payment" } }))
      .structuredContent as Record<string, string>;
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "12.00" });

    const cancelled = cancelDemoPayment(token, paid.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancellable_until).toBeNull();
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "20.00" });
    const got = (await client.callTool({ name: "get_payment", arguments: { payment_id: paid.id } })).structuredContent as Record<string, string>;
    expect(got.status).toBe("cancelled");

    // Can't be cancelled twice.
    expect(() => cancelDemoPayment(token, paid.id)).toThrow(/no longer held/);
    // The built-in demo payments can be cancelled too, and only for this token.
    expect(cancelDemoPayment(token, "demo-1").status).toBe("cancelled");
    const other = await connect(handle, newDemoToken(r.limits));
    const otherList = (await other.callTool({ name: "list_payments", arguments: { status: "held", limit: 20 } })).structuredContent as {
      payments: { id: string }[];
    };
    expect(otherList.payments.some((p) => p.id === "demo-1")).toBe(true);
    await other.close();
    await client.close();
  });

  it("after the waiting period it can no longer be cancelled", async () => {
    const { demoBackend, cancelDemoPayment } = await import("@/lib/server/backends");
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    let now = Date.now();
    const clock = () => now;
    const r = parseMandateForm({ perPayment: "10", total: "20", delaySeconds: 3600, days: 7 }, now);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const p = await demoBackend(token, "test", clock).pay({ recipient: RECIPIENT, amount: BigInt(5_000_000), note: "" });
    now += 3600 * 1000;
    // Once the waiting period is over, the demo scheduler has released it, so it can't be cancelled.
    expect(() => cancelDemoPayment(token, p.id, clock)).toThrow(/no longer held/);
    expect(() => cancelDemoPayment(token, "missing", clock)).toThrow(/not found/);
  });
});

describe("automatic release (feature 6), demo mode", () => {
  it("after the waiting period the payment is released by itself; before that it stays held", async () => {
    const { demoBackend } = await import("@/lib/server/backends");
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    let now = Date.now();
    const clock = () => now;
    const r = parseMandateForm({ perPayment: "10", total: "20", delaySeconds: 60, days: 7 }, now);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const b = demoBackend(token, "test", clock);
    const p = await b.pay({ recipient: RECIPIENT, amount: BigInt(3_000_000), note: "Coffee" });
    expect(Date.parse(p.release_at) - Date.parse(p.created_at)).toBe(60_000);

    now += 59_000;
    expect((await b.get(p.id))!.status).toBe("held");
    now += 1_000;
    const got = (await b.get(p.id))!;
    expect(got.status).toBe("released");
    expect(got.cancellable_until).toBeNull();
    expect((await b.list({ status: "held", limit: 20 })).some((x) => x.id === p.id)).toBe(false);
    expect((await b.list({ status: "released", limit: 20 })).some((x) => x.id === p.id)).toBe(true);
    // Released money still counts as spent: the limit left doesn't come back.
    expect((await b.limits()).remaining_usdc).toBe("17.00");
  });
});
