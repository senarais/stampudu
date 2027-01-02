/**
 * Mode asli di blockchain lokal (anvil): kontrak StampuduEscrow sungguhan, USDC tiruan, dan klien MCP resmi.
 * Akun anvil yang dipakai adalah akun bawaan yang sudah terbuka di node lokal; tidak ada private key di tes ini.
 * Butuh: `forge build` di folder contracts dan program anvil (ANVIL_BIN atau di PATH). Tanpa itu tes dilewati.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPublicClient, createWalletClient, http, parseAbi, type Address, type PublicClient } from "viem";
import { foundry } from "viem/chains";
import { escrowAbi } from "@/lib/escrow-abi";
import { cancelRevertMessage } from "@/lib/cancel-errors";
import { tokenMessage } from "@/lib/agent-token";
import { createEscrowService } from "@/lib/server/escrow-service";
import { createMcpHandler } from "@/lib/server/mcp-handler";
import { createAgentTokenHandler } from "@/lib/server/agent-token-handler";
import { hashToken, MemoryTokenStore, newLiveToken } from "@/lib/server/token-store";
import type { RealContext } from "@/lib/server/real-context";
import { connect, textOf } from "./mcp-client";

const anvilBin = process.env.ANVIL_BIN || "anvil";
const out = path.resolve(__dirname, "../../../../contracts/out");
const hasAnvil = spawnSync(anvilBin, ["--version"]).status === 0;
const hasArtifacts = existsSync(path.join(out, "StampuduEscrow.sol/StampuduEscrow.json"));
const ready = hasAnvil && hasArtifacts;

const artifact = (name: string) => {
  const j = JSON.parse(readFileSync(path.join(out, `${name}.sol/${name}.json`), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object as `0x${string}` };
};
const usdcAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
const U = (n: number) => BigInt(Math.round(n * 1_000_000));

describe.skipIf(!ready)("server MCP, mode asli di blockchain lokal (anvil)", () => {
  const port = 18545 + Math.floor(Math.random() * 1000);
  const rpc = `http://127.0.0.1:${port}`;
  let anvil: ChildProcess;
  let pub: PublicClient;
  let owner: Address, operator: Address, stranger: Address, shop: Address;
  let escrow: Address, usdc: Address;
  let mandateId: bigint;
  const store = new MemoryTokenStore();
  let real: RealContext;
  const liveToken = newLiveToken();

  beforeAll(async () => {
    anvil = spawn(anvilBin, ["--port", String(port), "--silent"], { stdio: "ignore" });
    const wallet = createWalletClient({ chain: foundry, transport: http(rpc) });
    pub = createPublicClient({ chain: foundry, transport: http(rpc) }) as unknown as PublicClient;
    for (let i = 0; i < 50; i++) {
      try {
        await pub.getBlockNumber();
        break;
      } catch {
        await new Promise((r) => setTimeout(r, 100));
      }
    }
    [owner, operator, stranger, shop] = (await wallet.getAddresses()) as Address[];

    const deploy = async (name: string, args: unknown[] = []) => {
      const a = artifact(name);
      const hash = await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, account: owner });
      return (await pub.waitForTransactionReceipt({ hash })).contractAddress!;
    };
    usdc = await deploy("MockUSDC");
    escrow = await deploy("StampuduEscrow", [usdc]);

    const send = async (p: Promise<`0x${string}`>) => pub.waitForTransactionReceipt({ hash: await p });
    await send(wallet.writeContract({ address: usdc, abi: usdcAbi, functionName: "mint", args: [owner, U(100)], account: owner }));
    await send(wallet.writeContract({ address: usdc, abi: usdcAbi, functionName: "approve", args: [escrow, U(100)], account: owner }));
    const now = Number((await pub.getBlock()).timestamp);
    await send(
      wallet.writeContract({
        address: escrow,
        abi: escrowAbi,
        functionName: "createMandate",
        args: [operator, U(20), U(30), BigInt(3600), BigInt(now + 86_400)],
        account: owner,
      }),
    );
    mandateId = BigInt(1);

    const service = createEscrowService({ publicClient: pub, walletClient: wallet, account: operator, escrow, fromBlock: BigInt(0) });
    real = { ok: true, service, store };
    await store.insert({ tokenHash: hashToken(liveToken), mandateId: "1", owner: owner.toLowerCase(), label: "Agen Riset", createdAt: new Date().toISOString(), revokedAt: null });
  }, 30_000);

  afterAll(() => {
    anvil?.kill();
  });

  const handle = () => createMcpHandler({ loadReal: () => real });

  it("agent bayar lewat MCP: USDC pindah dari dompet pemilik ke kontrak dan ditahan 1 jam", async () => {
    const client = await connect(handle(), liveToken);
    expect(client.getInstructions()).not.toContain("demo mode");
    const res = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "12.5", note: "Sewa server" } });
    expect(res.isError, textOf(res)).toBeFalsy();
    const p = res.structuredContent as Record<string, string>;
    expect(p).toMatchObject({ id: "1", status: "held", amount_usdc: "12.50", note: "Sewa server", mode: "real" });
    expect(p.tx_hash).toMatch(/^0x[0-9a-f]{64}$/);
    expect(Date.parse(p.release_at) - Date.parse(p.created_at)).toBe(3600 * 1000);

    const balance = (a: Address) => pub.readContract({ address: usdc, abi: usdcAbi, functionName: "balanceOf", args: [a] });
    expect(await balance(escrow)).toBe(U(12.5));
    expect(await balance(owner)).toBe(U(87.5));
    expect(await balance(shop)).toBe(BigInt(0));

    const list = await client.callTool({ name: "list_payments", arguments: {} });
    expect((list.structuredContent as { payments: Array<{ id: string }> }).payments.map((x) => x.id)).toEqual(["1"]);
    const got = await client.callTool({ name: "get_payment", arguments: { payment_id: "1" } });
    expect((got.structuredContent as Record<string, string>).status).toBe("held");
    const lim = await client.callTool({ name: "get_spending_limit", arguments: {} });
    expect(lim.structuredContent).toMatchObject({ max_per_payment_usdc: "20.00", remaining_usdc: "17.50", waiting_period_seconds: 3600, active: true });
    await client.close();
  });

  it("batas dari pemilik ditegakkan kontrak, dan pesannya jelas untuk agent", async () => {
    const client = await connect(handle(), liveToken);
    const perPayment = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "25" } });
    expect(perPayment.isError).toBe(true);
    expect(textOf(perPayment)).toContain("per-payment limit");
    const total = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "18" } });
    expect(total.isError).toBe(true);
    expect(textOf(total)).toContain("total budget");
    await client.close();
  });

  it("token yang dicabut atau asal-asalan ditolak", async () => {
    const revoked = newLiveToken();
    await store.insert({ tokenHash: hashToken(revoked), mandateId: "1", owner: owner.toLowerCase(), label: "x", createdAt: "", revokedAt: new Date().toISOString() });
    const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" });
    const headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream" };
    for (const t of [revoked, newLiveToken()]) {
      const res = await handle()(new Request("http://x/api/mcp", { method: "POST", headers: { ...headers, Authorization: `Bearer ${t}` }, body }));
      expect(res.status).toBe(401);
    }
  });

  it("pemilik membuat token baru dengan tanda tangan, tanpa transaksi", async () => {
    const wallet = createWalletClient({ chain: foundry, transport: http(rpc) });
    const issuedAt = new Date().toISOString();
    const make = async (signer: Address, address: Address, id = "1") => {
      const message = tokenMessage({ address, mandateId: id, label: "Agen Belanja", issuedAt });
      const signature = await wallet.signMessage({ account: signer, message });
      return createAgentTokenHandler({ loadReal: () => real })(
        new Request("http://x/api/agent-tokens", {
          method: "POST",
          body: JSON.stringify({ address, mandateId: id, label: "Agen Belanja", issuedAt, signature }),
        }),
      );
    };
    const nonceBefore = await pub.getTransactionCount({ address: owner });
    const res = await make(owner, owner);
    expect(res.status).toBe(201);
    const { token } = await res.json();
    expect(await store.find(hashToken(token))).toMatchObject({ mandateId: "1", label: "Agen Belanja" });
    expect(await pub.getTransactionCount({ address: owner })).toBe(nonceBefore);

    const client = await connect(createMcpHandler({ loadReal: () => real }), token);
    const lim = await client.callTool({ name: "get_spending_limit", arguments: {} });
    expect(lim.isError).toBeFalsy();
    await client.close();

    expect((await make(stranger, stranger)).status).toBe(403); // bukan pemilik izin
    expect((await make(stranger, owner)).status).toBe(401); // tanda tangan bukan dari pemilik
    expect((await make(owner, owner, "9")).status).toBe(404); // izin tidak ada
  });
  it("pemilik mengubah masa tunggu (fitur 4) lalu membatalkan pembayaran (fitur 5): uang kembali ke dompetnya", async () => {
    const wallet = createWalletClient({ chain: foundry, transport: http(rpc) });
    const send = async (p: Promise<`0x${string}`>) => pub.waitForTransactionReceipt({ hash: await p });
    const balance = (a: Address) => pub.readContract({ address: usdc, abi: usdcAbi, functionName: "balanceOf", args: [a] });
    const m = await pub.readContract({ address: escrow, abi: escrowAbi, functionName: "getMandate", args: [mandateId] });
    await send(
      wallet.writeContract({
        address: escrow,
        abi: escrowAbi,
        functionName: "updateMandate",
        args: [mandateId, m.maxPerPayment, m.totalLimit, BigInt(7200), m.expiresAt],
        account: owner,
      }),
    );

    const client = await connect(handle(), liveToken);
    const res = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "5", note: "Salah kirim" } });
    expect(res.isError, textOf(res)).toBeFalsy();
    const p = res.structuredContent as Record<string, string>;
    expect(p.id).toBe("2");
    expect(Date.parse(p.release_at) - Date.parse(p.created_at)).toBe(7200 * 1000);
    const first = (await client.callTool({ name: "get_payment", arguments: { payment_id: "1" } })).structuredContent as Record<string, string>;
    expect(Date.parse(first.release_at) - Date.parse(first.created_at)).toBe(3600 * 1000);
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "12.50" });

    // Orang lain (termasuk dompet operator agent) tidak bisa membatalkan.
    for (const who of [stranger, operator]) {
      const err = await pub
        .simulateContract({ address: escrow, abi: escrowAbi, functionName: "cancel", args: [BigInt(2)], account: who })
        .then(() => null, (e: unknown) => e);
      expect(cancelRevertMessage(err)).toContain("Hanya dompet yang membayar");
    }

    const ownerBefore = await balance(owner);
    await send(wallet.writeContract({ address: escrow, abi: escrowAbi, functionName: "cancel", args: [BigInt(2)], account: owner }));
    expect(await balance(owner)).toBe(ownerBefore + U(5));
    expect(await balance(shop)).toBe(BigInt(0));
    const got = (await client.callTool({ name: "get_payment", arguments: { payment_id: "2" } })).structuredContent as Record<string, string>;
    expect(got.status).toBe("cancelled");
    expect(got.cancellable_until).toBeNull();
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "17.50" });

    const again = await pub
      .simulateContract({ address: escrow, abi: escrowAbi, functionName: "cancel", args: [BigInt(2)], account: owner })
      .then(() => null, (e: unknown) => e);
    expect(cancelRevertMessage(again)).toContain("sudah tidak ditahan");

    // Setelah masa tunggu pembayaran pertama habis, tombol batal tidak bisa dipakai lagi.
    await pub.request({ method: "evm_increaseTime" as never, params: [3601] as never });
    await pub.request({ method: "evm_mine" as never, params: [] as never });
    const late = await pub
      .simulateContract({ address: escrow, abi: escrowAbi, functionName: "cancel", args: [BigInt(1)], account: owner })
      .then(() => null, (e: unknown) => e);
    expect(cancelRevertMessage(late)).toContain("sudah habis");
    await client.close();
  });
});
