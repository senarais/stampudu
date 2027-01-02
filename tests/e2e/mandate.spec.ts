import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("feature 3: automatic payment without waiting for approval", () => {
  test("demo mode: set the mandate once, the agent pays by itself within the limits, refused outside them", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=demo");
    const mandate = page.getByTestId("mandate-panel");
    await expect(mandate.getByRole("heading", { name: "The agent pays by itself, you set the limits" })).toBeVisible();

    // Without the demo wallet, the form is locked.
    await expect(mandate.getByTestId("mandate-submit")).toBeDisabled();
    await page.getByTestId("connect-button").click();

    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByLabel("Total limit").fill("15");
    await mandate.getByRole("radio", { name: "1 hour" }).click();
    // "7 days" is also a waiting-period choice since feature 6, so it is picked from the mandate validity group.
    await mandate.getByRole("radiogroup", { name: "Mandate valid for" }).getByRole("radio", { name: "7 days" }).click();
    if (shots) await page.screenshot({ path: `${shots}/mandate-form-${info.project.name}.png`, fullPage: true });

    // A per-payment limit above the total is refused with a clear message.
    await mandate.getByLabel("Max per payment").fill("20");
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByRole("alert")).toContainText("can't be larger than the total limit");
    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByTestId("mandate-submit").click();

    const summary = mandate.getByTestId("mandate-summary");
    await expect(summary).toContainText("Mandate #1");
    await expect(summary).toContainText("10.00 USDC");
    await expect(summary).toContainText("15.00 USDC");
    await expect(summary).toContainText("1 hour");
    await expect(summary.getByTestId("mandate-state")).toHaveText("Active");

    // The agent token is tied to mandate #1, then the agent pays without any approval click.
    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await expect(page.getByTestId("agent-token")).toContainText("stp_demo_L1000");
    const saved = await page.evaluate(() => localStorage.getItem("stampudu-demo-agent"));
    expect(JSON.parse(saved!).token).toMatch(/^stp_demo_L1000-1500-3600-\d{10}_/);
    // The Number Ticker only moves once it is on screen.
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("15.00");

    await agent.getByLabel("USDC").fill("9");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/paid automatically, no approval needed: 9\.00 USDC/)).toBeVisible();
    const first = page.getByTestId("agent-payments").getByTestId("stamp").first();
    await expect(first).toHaveAttribute("data-status", "held");
    await expect(first.getByTestId("countdown")).toContainText("59 min");
    await expect(page.getByTestId("budget-left")).toContainText("6.00");

    await agent.getByLabel("USDC").fill("10.5");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText("refused: The amount is above the per-payment limit you set.")).toBeVisible();
    await agent.getByLabel("USDC").fill("7");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText("refused: The amount is above what is left of the mandate's total limit.")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/mandate-agent-auto-pay-${info.project.name}.png`, fullPage: true });

    // Change limits: a new mandate; the old token stops working and must be created again.
    await mandate.getByRole("button", { name: "Change limits" }).click();
    await mandate.getByLabel("Total limit").fill("50");
    await mandate.getByTestId("mandate-submit").click();
    await expect(summary).toContainText("Mandate #2");
    await expect(agent.getByTestId("create-token")).toContainText("mandate #2");

    // Revoke the mandate: the agent has no way to pay any more.
    await mandate.getByTestId("mandate-revoke").click();
    await expect(agent.getByTestId("agent-needs-mandate")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract or server keys: no crash, names what is missing", async ({ page }, info) => {
    await page.goto("/app?mode=live");
    const box = page.getByTestId("mandate-not-ready");
    await expect(box).toBeVisible();
    await expect(box).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(box).toContainText("RELAYER_PRIVATE_KEY");
    if (shots) await page.screenshot({ path: `${shots}/mandate-live-not-ready-${info.project.name}.png` });
  });
});
