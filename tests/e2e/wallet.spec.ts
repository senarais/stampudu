import { expect, test, type Page } from "@playwright/test";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, multicall3Abi } from "viem";

const shots = process.env.SCREENSHOT_DIR;
const ADDRESS = "0x1111111111111111111111111111111111111111";

/**
 * A fake wallet on window.ethereum (EIP-1193) for live-mode tests.
 * Not real MetaMask: it only answers the requests used when connecting a wallet.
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
              throw Object.assign(new Error(`not supported: ${method}`), { code: 4200 });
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

/** Every read call gets a balance of 125.5 USDC; multicall3 calls are wrapped in its format. */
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

/** Answers the public Base Sepolia RPC: a USDC balance of 125.5 for the test address. */
async function fakeRpc(page: Page) {
  const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
  await page.route("https://sepolia.base.org/**", async (route) => {
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const body = route.request().postDataJSON();
    const one = (req: { id: number; method: string }) => {
      if (req.method === "eth_call") return { jsonrpc: "2.0", id: req.id, result: answerCall((req as unknown as { params: [{ data: `0x${string}` }] }).params[0].data) };
      if (req.method === "eth_chainId") return { jsonrpc: "2.0", id: req.id, result: "0x14a34" };
      if (req.method === "eth_blockNumber") return { jsonrpc: "2.0", id: req.id, result: "0x1" };
      return { jsonrpc: "2.0", id: req.id, error: { code: -32601, message: "not supported in tests" } };
    };
    await route.fulfill({ headers: cors, json: Array.isArray(body) ? body.map(one) : one(body) });
  });
}

test.describe("connect wallet", () => {
  test("demo mode: the demo wallet can be connected and disconnected", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=demo");
    await expect(page.getByTestId("mode-banner")).toContainText("Demo mode");
    if (shots) await page.screenshot({ path: `${shots}/app-demo-not-connected-${info.project.name}.png` });
    await page.getByTestId("connect-button").click();
    await expect(page.getByTestId("wallet-connected")).toContainText("Demo wallet connected");
    await expect(page.getByTestId("wallet-balance")).toHaveText("250.00");
    if (shots) await page.screenshot({ path: `${shots}/app-demo-connected-${info.project.name}.png` });
    await page.reload();
    await expect(page.getByTestId("wallet-connected")).toBeVisible();
    await page.getByRole("button", { name: "Disconnect" }).click();
    await expect(page.getByTestId("connect-button")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without MetaMask: no crash, with a way to demo mode", async ({ page }, info) => {
    await page.goto("/app?mode=live");
    await expect(page.getByTestId("no-wallet")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/app-live-no-metamask-${info.project.name}.png` });
    await page.getByRole("button", { name: "Use demo mode" }).click();
    await expect(page.getByTestId("mode-banner")).toContainText("Demo mode");
  });

  test("live mode with a fake wallet: connected, balance read, no private key asked", async ({ page }, info) => {
    await fakeMetaMask(page, { chainId: "0x14a34" });
    await fakeRpc(page);
    await page.goto("/app?mode=live");
    await page.getByTestId("connect-button").click();
    await expect(page.getByTestId("wallet-connected")).toContainText("MetaMask connected");
    await expect(page.getByTestId("wallet-connected").locator('img[data-logo="metamask"]')).toBeVisible();
    await expect(page.getByTestId("wallet-address")).toHaveText("0x1111…1111");
    await expect(page.getByTestId("wallet-balance")).toHaveText("125.50");
    const calls = await page.evaluate(() => (window as unknown as { __walletCalls: string[] }).__walletCalls);
    expect(calls).toContain("eth_requestAccounts");
    expect(calls.some((c) => /sign|private|export/i.test(c))).toBe(false);
    if (shots) await page.screenshot({ path: `${shots}/app-live-connected-${info.project.name}.png` });
  });

  test("live mode on another network: asked to switch to Base Sepolia", async ({ page }, info) => {
    await fakeMetaMask(page, { chainId: "0x1" });
    await fakeRpc(page);
    await page.goto("/app?mode=live");
    await page.getByTestId("connect-button").click();
    // On connect, Stampudu asks MetaMask to switch to Base Sepolia right away.
    await expect(page.getByTestId("wallet-balance")).toHaveText("125.50");
    const calls = await page.evaluate(() => (window as unknown as { __walletCalls: string[] }).__walletCalls);
    expect(calls).toContain("wallet_switchEthereumChain");
    // If the user switches network in MetaMask, a warning and a switch-back button appear.
    await page.evaluate(() => (window as unknown as { __setChain: (c: string) => void }).__setChain("0x1"));
    await expect(page.getByTestId("wrong-network")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/app-live-wrong-network-${info.project.name}.png` });
    await page.getByRole("button", { name: "Switch to Base Sepolia" }).click();
    await expect(page.getByTestId("wrong-network")).toHaveCount(0);
    await expect(page.getByTestId("wallet-balance")).toHaveText("125.50");
  });

  test("live mode, request rejected in MetaMask: clear message", async ({ page }) => {
    await fakeMetaMask(page, { chainId: "0x14a34", reject: true });
    await page.goto("/app?mode=live");
    await page.getByTestId("connect-button").click();
    await expect(page.getByText("The request was rejected in MetaMask")).toBeVisible();
  });
});
