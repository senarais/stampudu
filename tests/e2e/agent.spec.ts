import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const shots = process.env.SCREENSHOT_DIR;

test.describe("feature 2: payments by an AI agent through MCP", () => {
  test("demo mode: create a token, copy the config, the agent pays, the money is held", async ({ page }, info) => {
    await page.goto("/app?mode=demo");
    const panel = page.getByTestId("agent-panel");
    await expect(panel.getByRole("heading", { name: "Connect an AI agent through MCP" })).toBeVisible();
    // Since feature 3, an agent token is always tied to an automatic payment mandate.
    await expect(panel.getByTestId("agent-needs-mandate")).toBeVisible();
    await page.getByTestId("connect-button").click();
    await page.getByTestId("mandate-submit").click();
    await panel.getByTestId("create-token").click();

    await expect(page.getByTestId("agent-token")).toContainText("stp_demo_");
    await expect(page.getByTestId("claude-command")).toContainText("claude mcp add --transport http stampudu");
    await expect(page.getByTestId("claude-command")).toContainText("/api/mcp");

    const list = page.getByTestId("agent-payments");
    await expect(list.getByTestId("stamp")).toHaveCount(4);
    if (shots) await page.screenshot({ path: `${shots}/app-demo-token-${info.project.name}.png`, fullPage: true });

    await page.getByTestId("agent-pay").click();
    await expect(page.getByText(/paid automatically, no approval needed: 4\.20 USDC held until/)).toBeVisible();
    await expect(list.getByTestId("stamp")).toHaveCount(5);
    await expect(list.getByTestId("stamp").first()).toHaveAttribute("data-status", "held");
    await expect(list.getByTestId("stamp").first()).toContainText("Data API subscription");
    await expect(list.getByTestId("stamp").first().getByTestId("countdown")).toContainText("23 h");

    await page.getByLabel("USDC").fill("75");
    await page.getByTestId("agent-pay").click();
    await expect(page.getByText("refused: The amount is above the per-payment limit you set.")).toBeVisible();
    await expect(list.getByTestId("stamp")).toHaveCount(5);
    if (shots) await page.screenshot({ path: `${shots}/app-demo-agent-pays-${info.project.name}.png`, fullPage: true });

    // The token is still there after a reload
    await page.reload();
    await expect(page.getByTestId("agent-token")).toContainText("stp_demo_");
  });

  test("live mode without server keys: no crash, names the empty settings", async ({ page }, info) => {
    await page.goto("/app?mode=live");
    const box = page.getByTestId("server-not-ready");
    await expect(box).toBeVisible();
    await expect(box).toContainText("RELAYER_PRIVATE_KEY");
    await expect(box).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    if (shots) await page.screenshot({ path: `${shots}/app-live-server-not-ready-${info.project.name}.png`, fullPage: true });
    await box.getByRole("button", { name: "Try it in demo mode" }).click();
    await expect(page.getByTestId("mode-banner")).toContainText("Demo mode");
    await expect(page.getByTestId("agent-needs-mandate")).toBeVisible();
  });
});

test.describe("MCP server over real HTTP", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "once is enough"));

  test("the official MCP client connects to /api/mcp with a demo token and pays", async ({ baseURL }) => {
    const transport = new StreamableHTTPClientTransport(new URL(`${baseURL}/api/mcp`), {
      requestInit: { headers: { Authorization: "Bearer stp_demo_e2e_http_01" } },
    });
    const client = new Client({ name: "e2e-test", version: "1.0.0" });
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(["get_payment", "get_spending_limit", "list_payments", "pay"]);
    const res = await client.callTool({
      name: "pay",
      arguments: { recipient: "0x5ea7000000000000000000000000000000000e05", amount_usdc: "1.5", note: "http test" },
    });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as { status: string }).status).toBe("held");
    await client.close();
  });

  test("no token is refused, a live token without server keys gets 503", async ({ request }) => {
    const body = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const headers = { Accept: "application/json, text/event-stream" };
    expect((await request.post("/api/mcp", { data: body, headers })).status()).toBe(401);
    const res = await request.post("/api/mcp", { data: body, headers: { ...headers, Authorization: `Bearer stp_live_${"b".repeat(43)}` } });
    expect(res.status()).toBe(503);
    expect((await res.json()).missing).toContain("RELAYER_PRIVATE_KEY");
  });
});
