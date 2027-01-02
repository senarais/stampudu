/**
 * End-to-end test with a real MCP client over HTTP (the "Test with a real AI agent over MCP" step).
 *
 * Everything runs on this machine, with no real keys:
 * - anvil (local blockchain) with the Base Sepolia chain id, the real StampuduEscrow contract and a mock USDC;
 * - a small fake Supabase (only the agent_tokens and release_runs tables, in memory);
 * - the Stampudu app from `next build` + `next start` (live mode), in a separate build folder `.next/mcp-local`;
 * - the official MCP client (@modelcontextprotocol/sdk) connecting to http://127.0.0.1:<port>/api/mcp like an AI agent.
 *
 * The operator key comes from the list of built-in accounts anvil prints at start. It is kept only in this process's
 * memory and passed to `next start` through ENV. It is never printed and is not in the repo.
 *
 * Run: `npm run test:mcp-local` (needs ANVIL_BIN or anvil on PATH, and `forge build` in the contracts folder).
 * Without STAMPUDU_MCP_LOCAL=1 this test is skipped, because it builds the app itself (about 1-2 minutes).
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
const enabled = process.env.STAMPUDU_MCP_LOCAL === "1";
const ready =
  enabled && spawnSync(anvilBin, ["--version"]).status === 0 && existsSync(path.join(out, "StampuduEscrow.sol/StampuduEscrow.json"));

const CHAIN_ID = 84532; // same as Base Sepolia, so the server runs exactly the testnet code
const DIST = ".next/mcp-local";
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

/** Fake Supabase: enough for SupabaseTokenStore and SupabaseReleaseRunStore. */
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

describe.skipIf(!ready)("real MCP client over HTTP to the Stampudu app (live mode, local blockchain)", () => {
  const rpcPort = freePort();
  const appPort = rpcPort + 1;
  const rpc = `http://127.0.0.1:${rpcPort}`;
  const app = `http://127.0.0.1:${appPort}`;
  const chain = defineChain({
    id: CHAIN_ID,
    name: "anvil (local Base Sepolia)",
    nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
    rpcUrls: { default: { http: [rpc] } },
  });
  const serviceKey = randomBytes(24).toString("hex"); // one-time random key for the fake Supabase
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
    const client = new Client({ name: "local-test-agent", version: "1.0.0" });
    await client.connect(transport);
    return client;
  };

  beforeAll(async () => {
    // 1. local blockchain; built-in account keys are read from anvil's output, never printed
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
    expect(relayerKey, "could not read anvil's built-in account key").toMatch(/^0x[0-9a-f]{64}$/);
    anvilOut = "";
    [owner, operator, , shop] = (await wallet.getAddresses()) as Address[];

    // 2. real contract + mock USDC, auto-pay mandate with a 1-minute waiting period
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

    // 3. fake Supabase
    await new Promise<void>((r) => supa.server.listen(0, "127.0.0.1", r));
    supaUrl = `http://127.0.0.1:${(supa.server.address() as AddressInfo).port}`;

    // 4. Stampudu app in live mode: build, then start
    const env = {
      ...process.env,
      STAMPUDU_DIST_DIR: DIST,
      NEXT_TELEMETRY_DISABLED: "1",
      NEXT_PUBLIC_ESCROW_ADDRESS: escrow,
      NEXT_PUBLIC_USDC_ADDRESS: usdc,
      NEXT_PUBLIC_ESCROW_DEPLOY_BLOCK: "0",
      NEXT_PUBLIC_BASE_SEPOLIA_RPC_URL: rpc,
      NEXT_PUBLIC_SUPABASE_URL: supaUrl,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-local",
      SUPABASE_SERVICE_ROLE_KEY: serviceKey,
      RELAYER_PRIVATE_KEY: relayerKey,
      CRON_SECRET: cronSecret,
    };
    const build = spawnSync("npx", ["next", "build"], { cwd: root, env, encoding: "utf8" });
    expect(build.status, "next build failed").toBe(0);
    next = spawn("npx", ["next", "start", "-p", String(appPort), "-H", "127.0.0.1"], { cwd: root, env, stdio: "ignore", detached: true });
    for (let i = 0; i < 120; i++) {
      try {
        if ((await fetch(`${app}/api/status`)).ok) break;
      } catch {
        /* not ready yet */
      }
      await sleep(500);
    }
  }, 300_000);

  afterAll(() => {
    if (next?.pid) {
      try {
        process.kill(-next.pid);
      } catch {
        /* already stopped */
      }
    }
    anvil?.kill();
    supa.server.close();
  });

  it("the server reports live mode ready, with the operator address from the relayer key", async () => {
    const s = await (await fetch(`${app}/api/status`)).json();
    expect(s.real).toMatchObject({ ready: true, missing: [] });
    expect(s.real.operator.toLowerCase()).toBe(operator.toLowerCase());
    expect(s.release.ready).toBe(true);
  });

  it("the owner creates an agent token over HTTP with a wallet signature, without a transaction", async () => {
    const issuedAt = new Date().toISOString();
    const body = { address: owner, mandateId: "1", label: "Local agent", issuedAt };
    const signature = await wallet.signMessage({ account: owner, message: tokenMessage(body) });
    const nonce = await pub.getTransactionCount({ address: owner });
    const res = await fetch(`${app}/api/agent-tokens`, { method: "POST", body: JSON.stringify({ ...body, signature }) });
    expect(res.status).toBe(201);
    agentToken = (await res.json()).token;
    expect(agentToken).toMatch(/^stp_live_/);
    expect(supa.tokens).toHaveLength(1);
    expect(supa.tokens[0].token_hash).not.toContain(agentToken); // only the hash is stored
    expect(await pub.getTransactionCount({ address: owner })).toBe(nonce);
  });

  it("the MCP client sees the Stampudu pay tools and the live-mode instructions", async () => {
    const client = await mcp();
    const tools = (await client.listTools()).tools.map((t) => t.name).sort();
    expect(tools).toEqual(["get_payment", "get_spending_limit", "list_payments", "pay"]);
    expect(client.getInstructions()).not.toContain("demo mode");
    const lim = await client.callTool({ name: "get_spending_limit", arguments: {} });
    expect(lim.structuredContent).toMatchObject({ max_per_payment_usdc: "20.00", remaining_usdc: "50.00", waiting_period_seconds: 60, active: true });
    await client.close();
  });

  it("cancelled flow: the agent pays, the contract holds the money, the owner cancels, the money comes back", async () => {
    const client = await mcp();
    const res = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "12.5", note: "Sent by mistake" } });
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

  it("left-alone flow: after the waiting period, the scheduler releases the money to the recipient", async () => {
    const client = await mcp();
    const res = await client.callTool({ name: "pay", arguments: { recipient: shop, amount_usdc: "7", note: "API subscription" } });
    expect(res.isError, textOf(res)).toBeFalsy();
    expect((res.structuredContent as Record<string, string>).id).toBe("2");

    const early = await fetch(`${app}/api/release`, { method: "POST", headers: { Authorization: `Bearer ${cronSecret}` } });
    expect((await early.json()).released).toEqual([]);
    expect(await balance(shop)).toBe(BigInt(0));

    await pub.request({ method: "evm_increaseTime" as never, params: [61] as never });
    await pub.request({ method: "evm_mine" as never, params: [] as never });
    const wrong = await fetch(`${app}/api/release`, { method: "POST", headers: { Authorization: "Bearer wrong-wrong-wrong-wrong" } });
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

  it("mandate limits and odd recipients are refused with messages the agent understands", async () => {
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

  it("a fake token is refused before it reaches the MCP tools", async () => {
    await expect(mcp("stp_live_" + "x".repeat(43))).rejects.toThrow();
  });
});
