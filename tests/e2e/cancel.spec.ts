import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("feature 5: cancel payment button", () => {
  test("demo mode: cancel during the waiting period, with a confirmation, the limit comes back", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=demo");
    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByLabel("Total limit").fill("20");
    await mandate.getByRole("radio", { name: "1 hour" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Mandate #1");

    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await agent.getByLabel("USDC").fill("8");
    await agent.getByLabel("Note").fill("Wrong payment");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/paid automatically, no approval needed: 8\.00 USDC/)).toBeVisible();
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("12.00");

    // In the "Held now" list: click cancel, a confirmation appears, "Keep it" changes nothing.
    const waiting = page.getByTestId("waiting-panel");
    const row = waiting.getByTestId("held-row").filter({ hasText: "Wrong payment" });
    await row.getByTestId("cancel-button").click();
    const confirm = row.getByTestId("cancel-confirm");
    await expect(confirm).toContainText("Cancel 8.00 USDC");
    await expect(confirm).toContainText("goes back to your wallet");
    if (shots) await row.screenshot({ path: `${shots}/cancel-confirm-${info.project.name}.png` });
    await confirm.getByTestId("cancel-no").click();
    await expect(row.getByTestId("cancel-confirm")).toHaveCount(0);
    await expect(row).toBeVisible();

    await row.getByTestId("cancel-button").click();
    await row.getByTestId("cancel-yes").click();
    // Gone from the held list, the stamp is marked Cancelled, and the limit comes back.
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Wrong payment" })).toHaveCount(0);
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Wrong payment" });
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await expect(stamp).toContainText("Cancelled");
    await expect(stamp.getByTestId("cancel-button")).toHaveCount(0);
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("20.00");

    // Cancel also works straight from the stamp in the agent section.
    await agent.getByLabel("USDC").fill("3");
    await agent.getByLabel("Note").fill("Second payment");
    await agent.getByTestId("agent-pay").click();
    const stamp2 = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Second payment" });
    await expect(stamp2).toHaveAttribute("data-status", "held");
    await stamp2.getByTestId("cancel-button").click();
    await stamp2.getByTestId("cancel-yes").click();
    await expect(stamp2).toHaveAttribute("data-status", "cancelled");
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Second payment" })).toHaveCount(0);

    await page.getByTestId("agent-payments").scrollIntoViewIfNeeded();
    if (shots) await page.getByTestId("agent-payments").screenshot({ path: `${shots}/cancel-stamp-${info.project.name}.png` });
    // The page's numbers end right after two cancels: only the two demo payments (18.50 + 4.20) are still held,
    // and the mandate limit is full again. The numbers animate only once visible, so scroll first, then check and shoot.
    await page.getByTestId("held-total").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("held-total")).toHaveText("22.70");
    await expect(waiting.getByTestId("held-list")).toContainText("2 payments");
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Mandate limit left\s*20.00\s*USDC/);
    if (shots) await page.screenshot({ path: `${shots}/cancel-page-${info.project.name}.png`, fullPage: true });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract: no crash, no fake cancel button", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=live");
    await expect(page.getByTestId("waiting-not-ready")).toBeVisible();
    await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
