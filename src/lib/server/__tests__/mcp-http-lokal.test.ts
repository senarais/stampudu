/**
 * Tes ujung ke ujung dengan klien MCP sungguhan lewat HTTP (langkah "Tes dengan AI agent sungguhan lewat MCP").
 *
 * Semuanya jalan di komputer ini, tanpa key Yang Mulia:
 * - anvil (blockchain lokal) dengan chain id Base Sepolia, kontrak StampuduEscrow sungguhan dan USDC tiruan;
 * - Supabase tiruan kecil (hanya tabel agent_tokens dan release_runs, di memori);
 * - aplikasi Stampudu hasil `next build` + `next start` (mode asli), di folder build terpisah `.next/mcp-lokal`;
 * - klien MCP resmi (@modelcontextprotocol/sdk) yang menyambung ke http://127.0.0.1:<port>/api/mcp seperti AI agent.
 *
 * Kunci operator diambil dari daftar akun bawaan yang dicetak anvil saat mulai, hanya disimpan di memori proses ini
 * dan diteruskan ke `next start` lewat ENV. Tidak pernah dicetak dan tidak ada di repo.
 *
 * Jalankan: `npm run test:mcp-lokal` (butuh ANVIL_BIN atau anvil di PATH, dan `forge build` di folder contracts).
 * Tanpa STAMPUDU_MCP_LOKAL=1 tes ini dilewati karena membangun aplikasi sendiri (sekitar 1-2 menit).
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Address, type PublicClient } from "viem";
import { escrowAbi } from "@/lib/escrow-abi";
import { tokenMessage } from "@/lib/agent-token";
import { textOf } from "./mcp-client";

const root = path.resolve(__dirname, "../../../..");
const anvilBin = process.env.ANVIL_BIN || "anvil";
const out = path.join(root, "contracts/out");
const enabled = process.env.STAMPUDU_MCP_LOKAL === "1";
const ready =
  enabled && spawnSync(anvilBin, ["--version"]).status === 0 && existsSync(path.join(out, "StampuduEscrow.sol/StampuduEscrow.json"));

const CHAIN_ID = 84532; // sama dengan Base Sepolia, supaya kode server yang dipakai persis kode untuk testnet
const DIST = ".next/mcp-lokal";
const U = (n: number) => BigInt(Math.round(n * 1_000_000));
const usdcAbi = parseAbi([
  "function mint(address to, uint256 amount)",
  "function approve(address spender, uint256 amount) returns (bool)",
  "function balanceOf(address) view returns (uint256)",
]);
const artifact = (name: string) => {
  const j = JSON.parse(readFileSync(path.join(out, `${name}.sol/${name}.json`), "utf8"));
  return { abi: j.abi, bytecode: j.bytecode.object as `0x${string}` };
};
const freePort = () => 20000 + Math.floor(Math.random() * 20000);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Supabase tiruan: cukup untuk SupabaseTokenStore dan SupabaseReleaseRunStore. */
function fakeSupabase(serviceKey: string) {
  const tokens: Array<Record<string, string | null>> = [];
  const runs: Array<Record<string, unknown>> = [];
  const server = createServer((req, res) => {
    const send = (status: number, body?: unknown) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(body === undefined ? "" : JSON.stringify(body));
    };
    if (req.headers.apikey !== serviceKey || req.headers.authorization !== `Bearer ${serviceKey}`) return send(401, { message: "bad key" });
    const url = new URL(req.url ?? "/", "http://x");
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      if (url.pathname === "/rest/v1/agent_tokens" && req.method === "GET") {
        const hash = (url.searchParams.get("token_hash") ?? "").replace(/^eq\./, "");
        return send(200, tokens.filter((t) => t.token_hash === hash).slice(0, 1));
      }
      if (url.pathname === "/rest/v1/agent_tokens" && req.method === "POST") {
        const r = JSON.parse(raw);
        tokens.push({ ...r, created_at: new Date().toISOString(), revoked_at: null });
        return send(201);
      }
      if (url.pathname === "/rest/v1/release_runs" && req.method === "POST") {
        runs.unshift(JSON.parse(raw));
        return send(201);
      }
      if (url.pathname === "/rest/v1/release_runs" && req.method === "GET") return send(200, runs.slice(0, 1));
      send(404, { message: "not found" });
    });
  });
  return { server, tokens, runs };
}

describe.skipIf(!ready)("klien MCP sungguhan lewat HTTP ke aplikasi Stampudu (mode asli, blockchain lokal)", () => {
  const rpcPort = freePort();
  const appPort = rpcPort + 1;
  const rpc = `http://127.0.0.1:${rpcPort}`;
  const app = `http://127.0.0.1:${appPort}`;
  const chain = defineChain({
    id: CHAIN_ID,
    name: "anvil (Base Sepolia lokal)",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const serviceKey = randomBytes(24).toString("hex"); // kunci acak sekali pakai untuk Supabase tiruan
  const cronSecret = randomBytes(24).toString("hex");
  const supa = fakeSupabase(serviceKey);
  let supaUrl = "";
  let anvil: ChildProcess;
  let next: ChildProcess;
  let pub: PublicClient;
  const wallet = createWalletClient({ chain, transport: http(rpc) });
  let owner: Address, operator: Address, shop: Address;
  let escrow: Address, usdc: Address;
  let agentToken = "";
  const balance = (a: Address) => pub.readContract({ address: usdc, abi: usdcAbi, functionName: "balanceOf", args: [a] });
  const send = async (p: Promise<`0x${string}`>) => pub.waitForTransactionReceipt({ hash: await p });

  const mcp = async (token = agentToken) => {
    const transport = new StreamableHTTPClientTransport(new URL(`${app}/api/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
    const client = new Client({ name: "agen-tes-lokal", version: "1.0.0" });
    await client.connect(transport);
    return client;
  };

  beforeAll(async () => {
    // 1. blockchain lokal; kunci akun bawaan dibaca dari keluaran anvil, tidak dicetak
    let anvilOut = "";
    anvil = spawn(anvilBin, ["--port", String(rpcPort), "--chain-id", String(CHAIN_ID)], { stdio: ["ignore", "pipe", "ignore"] });
    anvil.stdout!.on("data", (c) => (anvilOut += c));
    pub = createPublicClient({ chain, transport: http(rpc) }) as unknown as PublicClient;
    for (let i = 0; i < 100; i++) {
      try {
        await pub.getBlockNumber();
        break;
      } catch {
        await sleep(100);
      }
    }
    const keys = [...anvilOut.matchAll(/\(\d+\) (0x[0-9a-f]{64})/g)].map((m) => m[1]);
    anvil.stdout!.removeAllListeners("data");
    anvil.stdout!.resume();
    const relayerKey = keys[1];
    expect(relayerKey, "kunci akun bawaan anvil tidak terbaca").toMatch(/^0x[0-9a-f]{64}$/);
    anvilOut = "";
    [owner, operator, , shop] = (await wallet.getAddresses()) as Address[];

    // 2. kontrak sungguhan + USDC tiruan, izin bayar otomatis dengan masa tunggu 1 menit
    const deploy = async (name: string, args: unknown[] = []) => {
      const a = artifact(name);
      return (await pub.waitForTransactionReceipt({ hash: await wallet.deployContract({ abi: a.abi, bytecode: a.bytecode, args, account: owner }) }))
        .contractAddress!;
    };
    usdc = await deploy("MockUSDC");
    escrow = await deploy("StampuduEscrow", [usdc]);
    await send(wallet.writeContract({ address: usdc, abi: usdcAbi, functionName: "mint", args: [owner, U(100)], account: owner }));
    await send(wallet.writeContract({ address: usdc, abi: usdcAbi, functionName: "approve", args: [escrow, U(50)], account: owner }));
    const now = Number((await pub.getBlock()).timestamp);
    await send(
      wallet.writeContract({
        address: escrow,
        abi: escrowAbi,
        functionName: "createMandate",
        args: [operator, U(20), U(50), BigInt(60), BigInt(now + 86_400)],
        account: owner,
      }),
    );

    // 3. Supabase tiruan
    await new Promise<void>((r) => supa.server.listen(0, "127.0.0.1", r));
    supaUrl = `http://127.0.0.1:${(supa.server.address() as AddressInfo).port}`;

    // 4. aplikasi Stampudu mode asli: build lalu start
    const env = {
      ...process.env,
      STAMPUDU_DIST_DIR: DIST,
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_ESCROW_ADDRESS: escrow,
      NEXT_PUBLIC_USDC_ADDRESS: usdc,
      NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK: "0",
      NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL: rpc,
      NEXT_PUBLIC_SUPABASE_URL: supaUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-lokal",
      SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      RELAYER_PRIVATE_KEY: relayerKey,
      CRON_SECRET: cronSecret,
    };
    const build = spawnSync("npx", ["next", "build"], { cwd: root, env, encoding: "utf8" });
    expect(build.status, "next build gagal").toBe(0);
    next = spawn("npx", ["next", "start", "-p", String(appPort), "-H", "127.0.0.1"], { cwd: root, env, stdio: "ignore", detached: true });
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${app}/api/status`)).ok) break;
      } catch {
        /* belum siap */
      }
      await sleep(500);
    }
  }, 300_000);

  afterAll(() => {
    if (next?.pid) {
      try {
        process.kill(-next.pid);
      } catch {
        /* sudah berhenti */
      }
    }
    anvil?.kill();
    supa.server.close();
  });

  it("server melaporkan mode asli siap, dengan alamat operator dari kunci relayer", async () => {
    const s = await (await fetch(`${app}/api/status`)).json();
    expect(s.real).toMatchObject({ ready: true, missing: [] });
    expect(s.real.operator.toLowerCase()).toBe(operator.toLowerCase());
    expect(s.release.ready).toBe(true);
  });

  it("pemilik membuat token agent lewat HTTP dengan tanda tangan dompet, tanpa transaksi", async () => {
    const issuedAt = new Date().toISOString();
    const body = { address: owner, mandateId: "1", label: "Agen Lokal", issuedAt };
    const signature = await wallet.signMessage({ account: owner, message: tokenMessage(body) });
    const nonce = await pub.getTransactionCount({ address: owner });
    const res = await fetch(`${app}/api/agent-tokens`, { method: "POST", body: JSON.stringify({ ...body, signature }) });
    expect(res.status).toBe(201);
    agentToken = (await res.json()).token;
    expect(agentToken).toMatch(/^stp_live_/);
    expect(supa.tokens).toHaveLength(1);
    expect(supa.tokens[0].token_hash).not.toContain(agentToken); // hanya hash yang disimpan
    expect(await pub.getTransactionCount({ address: owner })).toBe(nonce);
  });

  it("klien MCP melihat alat bayar Stampudu dan instruksi mode asli", async () => {
    const client = await mcp();
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(["get_payment", "get_spending_limit", "list_payments", "pay"]);
    expect(client.getInstructions()).not.toContain("demo mode");
    const lim = await client.callTool({ name: "get_spending_limit", arguments: {} });
    expect(lim.structuredContent).toMatchObject({ max_per_payment_usdc: "20.00", remaining_usdc: "50.00", waiting_period_seconds: 60, active: true });
    await client.close();
  });

  it("alur dibatalkan: agent bayar, uang ditahan kontrak, pemilik batalkan, uang kembali", async () => {
    const client = await mcp();
    const res = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "12.5", note: "Salah kirim" } });
    expect(res.isError, textOf(res)).toBeFalsy();
    const p = res.structuredContent as Record<string, string>;
    expect(p).toMatchObject({ id: "1", status: "held", amount_usdc: "12.50", mode: "real" });
    expect(await balance(escrow)).toBe(U(12.5));
    expect(await balance(owner)).toBe(U(87.5));

    await send(wallet.writeContract({ address: escrow, abi: escrowAbi, functionName: "cancel", args: [BigInt(1)], account: owner }));
    expect(await balance(owner)).toBe(U(100));
    expect(await balance(escrow)).toBe(BigInt(0));
    const got = await client.callTool({ name: "get_payment", arguments: { payment_id: "1" } });
    expect((got.structuredContent as Record<string, string>).status).toBe("cancelled");
    expect((await client.callTool({ name: "get_spending_limit", arguments: {} })).structuredContent).toMatchObject({ remaining_usdc: "50.00" });
    await client.close();
  });

  it("alur didiamkan: setelah masa tunggu, penjadwal meneruskan uang ke penerima", async () => {
    const client = await mcp();
    const res = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "7", note: "Langganan API" } });
    expect(res.isError, textOf(res)).toBeFalsy();
    expect((res.structuredContent as Record<string, string>).id).toBe("2");

    const early = await fetch(`${app}/api/release`, { method: "POST", headers: { Authorization: `Bearer ${cronSecret}` } });
    expect((await early.json()).released).toEqual([]);
    expect(await balance(shop)).toBe(BigInt(0));

    await pub.request({ method: "evm_increaseTime" as never, params: [61] as never });
    await pub.request({ method: "evm_mine" as never, params: [] as never });
    const wrong = await fetch(`${app}/api/release`, { method: "POST", headers: { Authorization: "Bearer salah-salah-salah-salah" } });
    expect(wrong.status).toBe(401);
    const run = await fetch(`${app}/api/release`, { method: "POST", headers: { Authorization: `Bearer ${cronSecret}` } });
    expect(run.status).toBe(200);
    expect((await run.json()).released).toEqual(["2"]);
    expect(await balance(shop)).toBe(U(7));
    expect(await balance(escrow)).toBe(BigInt(0));
    expect(supa.runs[0]).toMatchObject({ released: 1, error: null });

    const got = await client.callTool({ name: "get_payment", arguments: { payment_id: "2" } });
    expect((got.structuredContent as Record<string, string>).status).toBe("released");
    const list = await client.callTool({ name: "list_payments", arguments: {} });
    expect((list.structuredContent as { payments: Array<{ id: string; status: string }> }).payments).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "1", status: "cancelled" }), expect.objectContaining({ id: "2", status: "released" })]),
    );
    await client.close();
  });

  it("batas izin dan penerima aneh ditolak dengan pesan yang dimengerti agent", async () => {
    const client = await mcp();
    const over = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "25" } });
    expect(over.isError).toBe(true);
    expect(textOf(over)).toContain("per-payment limit");
    const self = await client.callTool({ name: "pay", arguments: { recipient: escrow, amount_usdc: "1" } });
    expect(self.isError).toBe(true);
    expect(textOf(self)).toContain("escrow contract itself");
    expect(await balance(owner)).toBe(U(93));
    await client.close();
  });

  it("token palsu ditolak sebelum sampai ke alat MCP", async () => {
    await expect(mcp("stp_live_" + "x".repeat(43))).rejects.toThrow();
  });
});
