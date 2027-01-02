import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("feature 4: waiting period before the money is released", () => {
  test("demo mode: see and change the waiting period, only new payments follow it", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=demo");
    const waiting = page.getByTestId("waiting-panel");
    await expect(waiting.getByRole("heading", { name: "The money is held first, then released" })).toBeVisible();
    await expect(waiting.getByTestId("waiting-needs-mandate")).toBeVisible();

    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByLabel("Total limit").fill("30");
    await mandate.getByRole("radio", { name: "1 hour" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Mandate #1");

    await expect(waiting.getByTestId("waiting-current")).toHaveText("1 hour");
    await expect(waiting.getByTestId("waiting-example")).toContainText("reaches the recipient on");
    await expect(waiting.getByTestId("waiting-save")).toBeDisabled();

    // The agent pays with a 1-hour waiting period.
    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await agent.getByLabel("USDC").fill("9");
    await agent.getByLabel("Note").fill("Old payment");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/paid automatically, no approval needed: 9\.00 USDC/)).toBeVisible();
    const oldRow = waiting.getByTestId("held-row").filter({ hasText: "Old payment" });
    await expect(oldRow).toContainText("left of 1 hour");
    await expect(oldRow.getByTestId("held-left")).toContainText("59 min");

    // Change to 3 days: still mandate #1, the agent token keeps working.
    await waiting.getByRole("radio", { name: "3 days" }).click();
    await waiting.getByTestId("waiting-save").click();
    await expect(waiting.getByTestId("waiting-saved")).toBeVisible();
    await expect(waiting.getByTestId("waiting-current")).toHaveText("3 days");
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Mandate #1");
    await expect(mandate.getByTestId("mandate-summary")).toContainText("3 days");
    await expect(agent.getByTestId("agent-needs-mandate")).toHaveCount(0);
    const saved = await page.evaluate(() => localStorage.getItem("stampudu-demo-agent"));
    expect(JSON.parse(saved!).token).toMatch(/^stp_demo_L1000-3000-259200-\d{10}_/);

    await agent.getByLabel("USDC").fill("4");
    await agent.getByLabel("Note").fill("New payment");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/paid automatically, no approval needed: 4\.00 USDC/)).toBeVisible();
    const newRow = waiting.getByTestId("held-row").filter({ hasText: "New payment" });
    await expect(newRow).toContainText("left of 3 days");
    // The old payment keeps its old waiting period.
    await expect(oldRow).toContainText("left of 1 hour");
    // The limit left still counts earlier payments: 30 - 9 - 4.
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("17.00");

    await waiting.scrollIntoViewIfNeeded();
    await waiting.getByTestId("held-total").scrollIntoViewIfNeeded();
    // 9 + 4 from the agent, plus the two built-in demo payments still held (18.50 and 4.20).
    await expect(waiting.getByTestId("held-total")).toHaveText("35.70", { timeout: 10_000 });
    await expect(waiting).toContainText("4 payments");
    // Nothing overflows sideways, phone width included.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (shots) await waiting.screenshot({ path: `${shots}/waiting-${info.project.name}.png` });
    if (shots) await page.screenshot({ path: `${shots}/waiting-page-${info.project.name}.png`, fullPage: true });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract address: no crash, names what is missing", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=live");
    const box = page.getByTestId("waiting-not-ready");
    await expect(box).toBeVisible();
    await expect(box).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    if (shots) await page.getByTestId("waiting-panel").screenshot({ path: `${shots}/waiting-live-not-ready-${info.project.name}.png` });
    await box.getByRole("button", { name: "Try it in demo mode" }).click();
    await expect(page.getByTestId("waiting-needs-mandate")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
