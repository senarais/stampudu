import { describe, expect, it } from "vitest";
import { createMcpHandler } from "@/lib/server/mcp-handler";
import { connect, textOf } from "./mcp-client";

const notReady = () => ({ ok: false as const, missing: ["NEXT_PUBLIC_ESCROW_ADDRESS", "RELAYER_PRIVATE_KEY"] });
const handle = createMcpHandler({ loadReal: notReady });
const RECIPIENT = "0x5ea7000000000000000000000000000000000a01";

describe("server MCP, mode contoh (tanpa key apa pun)", () => {
  it("klien MCP resmi bisa menyambung dan melihat 4 tool", async () => {
    const client = await connect(handle, "stp_demo_testtoken01");
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(["get_payment", "get_spending_limit", "list_payments", "pay"]);
    const pay = tools.tools.find((t) => t.name === "pay")!;
    expect(pay.annotations?.readOnlyHint).toBe(false);
    expect(tools.tools.find((t) => t.name === "list_payments")!.annotations?.readOnlyHint).toBe(true);
    expect(client.getInstructions()).toContain("demo mode");
    await client.close();
  });

  it("agent bayar, uang ditahan dan masih bisa dibatalkan", async () => {
    const client = await connect(handle, "stp_demo_testtoken02");
    const res = await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "4.20", note: "Data cuaca" } });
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

  it("menolak nominal di atas batas dan alamat yang salah", async () => {
    const client = await connect(handle, "stp_demo_testtoken03");
    const big = await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "75" } });
    expect(big.isError).toBe(true);
    expect(textOf(big)).toContain("per-payment limit");
    const bad = await client.callTool({ name: "pay", arguments: { recipient: "0x123", amount_usdc: "1" } });
    expect(bad.isError).toBe(true);
    const zero = await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "0" } });
    expect(zero.isError).toBe(true);
    const missing = await client.callTool({ name: "get_payment", arguments: { payment_id: "tidak-ada" } });
    expect(missing.isError).toBe(true);
    await client.close();
  });

  it("tanpa token ditolak 401, token asli tanpa key server dijawab 503 dengan nama key yang kurang", async () => {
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
