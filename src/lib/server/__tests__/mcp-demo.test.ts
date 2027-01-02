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

describe("izin dari halaman (fitur 3): batas ikut di token contoh", () => {
  it("agent bayar otomatis sesuai batas izin di token, dan ditolak di luar batas", async () => {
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

describe("masa tunggu bisa diubah (fitur 4)", () => {
  it("masa tunggu baru berlaku untuk pembayaran berikutnya, pembayaran lama dan sisa batas tetap", async () => {
    const { parseMandateForm, demoStateKey } = await import("@/lib/mandate");
    const { newDemoToken, retargetDemoToken } = await import("@/lib/agent-token");
    const r = parseMandateForm({ perPayment: "10", total: "30", delaySeconds: 3600, days: 7 }, Date.now());
    if (!r.ok) throw new Error(r.error);
    const before = newDemoToken(r.limits);
    const after = retargetDemoToken(before, { ...r.limits, delaySeconds: 3 * 86400 });
    expect(after).not.toBe(before);
    expect(demoStateKey(after)).toBe(demoStateKey(before));

    const a = await connect(handle, before);
    const first = (await a.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "8", note: "lama" } })).structuredContent as Record<string, string>;
    await a.close();

    const b = await connect(handle, after);
    const limit = await b.callTool({ name: "get_spending_limit", arguments: {} });
    expect(limit.structuredContent).toMatchObject({ remaining_usdc: "22.00", waiting_period_seconds: 3 * 86400 });
    const second = (await b.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "5", note: "baru" } })).structuredContent as Record<string, string>;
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

describe("tombol batalkan (fitur 5), mode contoh", () => {
  it("pemilik membatalkan selama masa tunggu: status dibatalkan, sisa batas kembali, agent tidak bisa membatalkan", async () => {
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    const { cancelDemoPayment } = await import("@/lib/server/backends");
    const r = parseMandateForm({ perPayment: "10", total: "20", delaySeconds: 3600, days: 7 }, Date.now());
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const client = await connect(handle, token);
    const tools = await client.listTools();
    expect(tools.tools.some((t) => /cancel/i.test(t.name))).toBe(false);

    const paid = (await client.callTool({ name: "pay", arguments: { recipient: RECIPIENT, amount_usdc: "8", note: "salah bayar" } }))
      .structuredContent as Record<string, string>;
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "12.00" });

    const cancelled = cancelDemoPayment(token, paid.id);
    expect(cancelled.status).toBe("cancelled");
    expect(cancelled.cancellable_until).toBeNull();
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "20.00" });
    const got = (await client.callTool({ name: "get_payment", arguments: { payment_id: paid.id } })).structuredContent as Record<string, string>;
    expect(got.status).toBe("cancelled");

    // Tidak bisa dibatalkan dua kali.
    expect(() => cancelDemoPayment(token, paid.id)).toThrow(/sudah tidak ditahan/);
    // Pembayaran contoh bawaan juga bisa dibatalkan, dan hanya untuk token ini.
    expect(cancelDemoPayment(token, "contoh-1").status).toBe("cancelled");
    const other = await connect(handle, newDemoToken(r.limits));
    const otherList = (await other.callTool({ name: "list_payments", arguments: { status: "held", limit: 20 } })).structuredContent as {
      payments: { id: string }[];
    };
    expect(otherList.payments.some((p) => p.id === "contoh-1")).toBe(true);
    await other.close();
    await client.close();
  });

  it("setelah masa tunggu habis tidak bisa dibatalkan lagi", async () => {
    const { demoBackend, cancelDemoPayment } = await import("@/lib/server/backends");
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    let now = Date.now();
    const clock = () => now;
    const r = parseMandateForm({ perPayment: "10", total: "20", delaySeconds: 3600, days: 7 }, now);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const p = await demoBackend(token, "tes", clock).pay({ recipient: RECIPIENT, amount: BigInt(5_000_000), note: "" });
    now += 3600 * 1000;
    // Begitu masa tunggu habis, penjadwal contoh sudah meneruskannya, jadi tidak bisa dibatalkan lagi.
    expect(() => cancelDemoPayment(token, p.id, clock)).toThrow(/sudah tidak ditahan/);
    expect(() => cancelDemoPayment(token, "tidak-ada", clock)).toThrow(/tidak ditemukan/);
  });
});

describe("penerusan otomatis (fitur 6), mode contoh", () => {
  it("setelah masa tunggu habis, pembayaran diteruskan sendiri; sebelum itu tetap ditahan", async () => {
    const { demoBackend } = await import("@/lib/server/backends");
    const { parseMandateForm } = await import("@/lib/mandate");
    const { newDemoToken } = await import("@/lib/agent-token");
    let now = Date.now();
    const clock = () => now;
    const r = parseMandateForm({ perPayment: "10", total: "20", delaySeconds: 60, days: 7 }, now);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    const b = demoBackend(token, "tes", clock);
    const p = await b.pay({ recipient: RECIPIENT, amount: BigInt(3_000_000), note: "Kopi" });
    expect(Date.parse(p.release_at) - Date.parse(p.created_at)).toBe(60_000);

    now += 59_000;
    expect((await b.get(p.id))!.status).toBe("held");
    now += 1_000;
    const got = (await b.get(p.id))!;
    expect(got.status).toBe("released");
    expect(got.cancellable_until).toBeNull();
    expect((await b.list({ status: "held", limit: 20 })).some((x) => x.id === p.id)).toBe(false);
    expect((await b.list({ status: "released", limit: 20 })).some((x) => x.id === p.id)).toBe(true);
    // Uang yang sudah diteruskan tetap terhitung terpakai: sisa batas tidak kembali.
    expect((await b.limits()).remaining_usdc).toBe("17.00");
  });
});
