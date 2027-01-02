import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi } from "viem";

const shots = process.env.SCREENSHOT_DIR;
const ADDRESS = "0x1111111111111111111111111111111111111111";

/**
 * Dompet tiruan di window.ethereum (EIP-1193) untuk tes mode asli.
 * Ini bukan MetaMask sungguhan: hanya menjawab permintaan yang dipakai saat menghubungkan dompet.
 */
async function fakeMetaMask(page: Page, opts: { chainId: string; reject?: boolean }) {
  await page.addInitScript(
    ({ address, chainId, reject }) => {
      let chain = chainId;
      const listeners: Record<string, ((...a: unknown[]) => void)[]> = {};
      const calls: string[] = [];
      (window as unknown as { __walletCalls: string[] }).__walletCalls = calls;
      (window as unknown as { __setChain: (c: string) => void }).__setChain = (c: string) => {
        chain = c;
        (listeners.chainChanged ?? []).forEach((l) => l(c));
      };
      (window as unknown as { ethereum: unknown }).ethereum = {
        isMetaMask: true,
        request: async ({ method, params }: { method: string; params?: unknown[] }) => {
          calls.push(method);
          switch (method) {
            case "eth_requestAccounts":
              if (reject) throw Object.assign(new Error("User rejected the request."), { code: 4001 });
              return [address];
            case "eth_accounts":
              return calls.includes("eth_requestAccounts") && !reject ? [address] : [];
            case "eth_chainId":
              return chain;
            case "wallet_requestPermissions":
              return [{ parentCapability: "eth_accounts" }];
            case "wallet_switchEthereumChain": {
              chain = (params?.[0] as { chainId: string }).chainId;
              (listeners.chainChanged ?? []).forEach((l) => l(chain));
              return null;
            }
            default:
              throw Object.assign(new Error(`tidak didukung: ${method}`), { code: 4200 });
          }
        },
        on: (event: string, l: (...a: unknown[]) => void) => {
          (listeners[event] ??= []).push(l);
        },
        removeListener: (event: string, l: (...a: unknown[]) => void) => {
          listeners[event] = (listeners[event] ?? []).filter((x) => x !== l);
        },
      };
    },
    { address: ADDRESS, chainId: opts.chainId, reject: !!opts.reject },
  );
}

const BALANCE = encodeAbiParameters([{ type: "uint256" }], [BigInt(125_500_000)]);

/** Semua panggilan baca dijawab saldo 125,5 USDC; panggilan lewat multicall3 dibungkus sesuai formatnya. */
function answerCall(data: `0x${string}`): `0x${string}` {
  if (data.startsWith("0x82ad56cb")) {
    const { args } = decodeFunctionData({ abi: multicall3Abi, data });
    const calls = args[0] as readonly unknown[];
    return encodeFunctionResult({
      abi: multicall3Abi,
      functionName: "aggregate3",
      result: calls.map(() => ({ success: true, returnData: BALANCE })),
    });
  }
  return BALANCE;
}

/** Jawab RPC publik Base Sepolia: saldo USDC 125,5 untuk alamat tes. */
async function fakeRpc(page: Page) {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
  await page.route("https://sepolia.base.org/**", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = route.request().postDataJSON();
    const one = (req: { id: number; method: string }) => {
      if (req.method === "eth_call") return { jsonrpc: "2.0", id: req.id, result: answerCall((req as unknown as { params: [{ data: `0x${string}` }] }).params[0].data) };
      if (req.method === "eth_chainId") return { jsonrpc: "2.0", id: req.id, result: "0x14a34" };
      if (req.method === "eth_blockNumber") return { jsonrpc: "2.0", id: req.id, result: "0x1" };
      return { jsonrpc: "2.0", id: req.id, error: { code: -32601, message: "tidak didukung di tes" } };
    };
    await route.fulfill({ headers: cors, json: Array.isArray(body) ? body.map(one) : one(body) });
  });
}

test.describe("hubungkan dompet", () => {
  test("mode contoh: dompet contoh bisa dihubungkan dan diputus", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=contoh");
    await expect(page.getByTestId("mode-banner")).toContainText("Mode contoh");
    if (shots) await page.screenshot({ path: `${shots}/app-contoh-belum-terhubung-${info.project.name}.png` });
    await page.getByTestId("connect-button").click();
    await expect(page.getByTestId("wallet-connected")).toContainText("Dompet contoh terhubung");
    await expect(page.getByTestId("wallet-balance")).toHaveText("250,00");
    if (shots) await page.screenshot({ path: `${shots}/app-contoh-terhubung-${info.project.name}.png` });
    await page.reload();
    await expect(page.getByTestId("wallet-connected")).toBeVisible();
    await page.getByRole("button", { name: "Putuskan" }).click();
    await expect(page.getByTestId("connect-button")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa MetaMask: tidak crash, ada jalan ke mode contoh", async ({ page }, info) => {
    await page.goto("/app?mode=asli");
    await expect(page.getByTestId("no-wallet")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/app-asli-tanpa-metamask-${info.project.name}.png` });
    await page.getByRole("button", { name: "Pakai mode contoh" }).click();
    await expect(page.getByTestId("mode-banner")).toContainText("Mode contoh");
  });

  test("mode asli dengan dompet tiruan: terhubung, saldo terbaca, tanpa minta private key", async ({ page }, info) => {
    await fakeMetaMask(page, { chainId: "0x14a34" });
    await fakeRpc(page);
    await page.goto("/app?mode=asli");
    await page.getByTestId("connect-button").click();
    await expect(page.getByTestId("wallet-connected")).toContainText("MetaMask terhubung");
    await expect(page.getByTestId("wallet-address")).toHaveText("0x1111…1111");
    await expect(page.getByTestId("wallet-balance")).toHaveText("125,50");
    const calls = await page.evaluate(() => (window as unknown as { __walletCalls: string[] }).__walletCalls);
    expect(calls).toContain("eth_requestAccounts");
    expect(calls.some((c) => /sign|private|export/i.test(c))).toBe(false);
    if (shots) await page.screenshot({ path: `${shots}/app-asli-terhubung-${info.project.name}.png` });
  });

  test("mode asli di jaringan lain: diminta pindah ke Base Sepolia", async ({ page }, info) => {
    await fakeMetaMask(page, { chainId: "0x1" });
    await fakeRpc(page);
    await page.goto("/app?mode=asli");
    await page.getByTestId("connect-button").click();
    // Saat menghubungkan, Stampudu langsung meminta MetaMask pindah ke Base Sepolia.
    await expect(page.getByTestId("wallet-balance")).toHaveText("125,50");
    const calls = await page.evaluate(() => (window as unknown as { __walletCalls: string[] }).__walletCalls);
    expect(calls).toContain("wallet_switchEthereumChain");
    // Kalau user pindah jaringan sendiri di MetaMask, muncul peringatan dan tombol pindah balik.
    await page.evaluate(() => (window as unknown as { __setChain: (c: string) => void }).__setChain("0x1"));
    await expect(page.getByTestId("wrong-network")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/app-asli-jaringan-salah-${info.project.name}.png` });
    await page.getByRole("button", { name: "Pindah ke Base Sepolia" }).click();
    await expect(page.getByTestId("wrong-network")).toHaveCount(0);
    await expect(page.getByTestId("wallet-balance")).toHaveText("125,50");
  });

  test("mode asli, permintaan ditolak di MetaMask: pesan jelas", async ({ page }) => {
    await fakeMetaMask(page, { chainId: "0x14a34", reject: true });
    await page.goto("/app?mode=asli");
    await page.getByTestId("connect-button").click();
    await expect(page.getByText("Permintaan ditolak di MetaMask")).toBeVisible();
  });
});
