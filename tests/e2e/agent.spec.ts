import { expect, test } from "@playwright/test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const shots = process.env.SCREENSHOT_DIR;

test.describe("fitur 2: pembayaran oleh AI agent lewat MCP", () => {
  test("mode contoh: buat token, salin konfigurasi, agent bayar, uang ditahan", async ({ page }, info) => {
    await page.goto("/app?mode=contoh");
    const panel = page.getByTestId("agent-panel");
    await expect(panel.getByRole("heading", { name: "Hubungkan AI agent lewat MCP" })).toBeVisible();
    // Sejak fitur 3, token agent selalu terikat ke izin bayar otomatis.
    await expect(panel.getByTestId("agent-needs-mandate")).toBeVisible();
    await page.getByTestId("connect-button").click();
    await page.getByTestId("mandate-submit").click();
    await panel.getByTestId("create-token").click();

    await expect(page.getByTestId("agent-token")).toContainText("stp_demo_");
    await expect(page.getByTestId("claude-command")).toContainText("claude mcp add --transport http stampudu");
    await expect(page.getByTestId("claude-command")).toContainText("/api/mcp");

    const list = page.getByTestId("agent-payments");
    await expect(list.getByTestId("stamp")).toHaveCount(4);
    if (shots) await page.screenshot({ path: `${shots}/app-contoh-token-${info.project.name}.png`, fullPage: true });

    await page.getByTestId("agent-pay").click();
    await expect(page.getByText(/dibayar otomatis tanpa persetujuan: 4\.20 USDC ditahan sampai/)).toBeVisible();
    await expect(list.getByTestId("stamp")).toHaveCount(5);
    await expect(list.getByTestId("stamp").first()).toHaveAttribute("data-status", "held");
    await expect(list.getByTestId("stamp").first()).toContainText("Langganan API data");
    await expect(list.getByTestId("stamp").first().getByTestId("countdown")).toContainText("23 jam");

    await page.getByLabel("USDC").fill("75");
    await page.getByTestId("agent-pay").click();
    await expect(page.getByText("ditolak: Nominalnya melebihi batas per pembayaran yang kamu atur.")).toBeVisible();
    await expect(list.getByTestId("stamp")).toHaveCount(5);
    if (shots) await page.screenshot({ path: `${shots}/app-contoh-agent-bayar-${info.project.name}.png`, fullPage: true });

    // Token tetap ada setelah halaman dimuat ulang
    await page.reload();
    await expect(page.getByTestId("agent-token")).toContainText("stp_demo_");
  });

  test("mode asli tanpa key server: tidak crash, menyebut pengaturan yang kosong", async ({ page }, info) => {
    await page.goto("/app?mode=asli");
    const box = page.getByTestId("server-not-ready");
    await expect(box).toBeVisible();
    await expect(box).toContainText("RELAYER_PRIVATE_KEY");
    await expect(box).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    if (shots) await page.screenshot({ path: `${shots}/app-asli-server-belum-siap-${info.project.name}.png`, fullPage: true });
    await box.getByRole("button", { name: "Coba di mode contoh" }).click();
    await expect(page.getByTestId("mode-banner")).toContainText("Mode contoh");
    await expect(page.getByTestId("agent-needs-mandate")).toBeVisible();
  });
});

test.describe("server MCP lewat HTTP sungguhan", () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== "desktop", "cukup sekali"));

  test("klien MCP resmi menyambung ke /api/mcp dengan token contoh dan membayar", async ({ baseURL }) => {
    const transport = new StreamableHTTPClientTransport(new URL(`${baseURL}/api/mcp`), {
      requestInit: { headers: { Authorization: "Bearer stp_demo_e2e_http_01" } },
    });
    const client = new Client({ name: "tes-e2e", version: "1.0.0" });
    await client.connect(transport);
    const tools = await client.listTools();
    expect(tools.tools.map((t) => t.name).sort()).toEqual(["get_payment", "get_spending_limit", "list_payments", "pay"]);
    const res = await client.callTool({
      name: "pay",
      arguments: { recipient: "0x5ea7000000000000000000000000000000000e05", amount_usdc: "1.5", note: "tes http" },
    });
    expect(res.isError).toBeFalsy();
    expect((res.structuredContent as { status: string }).status).toBe("held");
    await client.close();
  });

  test("tanpa token ditolak, token asli tanpa key server dijawab 503", async ({ request }) => {
    const body = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const headers = { Accept: "application/json, text/event-stream" };
    expect((await request.post("/api/mcp", { data: body, headers })).status()).toBe(401);
    const res = await request.post("/api/mcp", { data: body, headers: { ...headers, Authorization: `Bearer stp_live_${"b".repeat(43)}` } });
    expect(res.status()).toBe(503);
    expect((await res.json()).missing).toContain("RELAYER_PRIVATE_KEY");
  });
});
