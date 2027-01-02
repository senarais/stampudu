import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("feature 6: automatic release after the waiting period", () => {
  test("demo mode: a 1-minute waiting period ends and the money is released without pressing anything", async ({ page }, info) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=demo");
    await page.getByTestId("connect-button").click();

    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByLabel("Total limit").fill("20");
    await mandate.getByRole("radio", { name: /1 minute/ }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Mandate #1");

    const release = page.getByTestId("release-panel");
    await expect(release.getByTestId("scheduler-status")).toContainText("Demo scheduler is on");
    await release.getByTestId("scheduler-status").scrollIntoViewIfNeeded();
    // Before there is an agent token, this section is empty and shows no error.
    await expect(release.getByTestId("released-empty")).toBeVisible();

    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await agent.getByLabel("USDC").fill("5");
    await agent.getByLabel("Note").fill("Server bill");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/paid automatically, no approval needed: 5\.00 USDC/)).toBeVisible();

    const waiting = page.getByTestId("waiting-panel");
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Server bill" })).toBeVisible();
    // The built-in demo data already has one released payment (bike rental 12.00).
    await release.scrollIntoViewIfNeeded();
    await expect(release.getByTestId("released-total")).toHaveText("12.00");
    await expect(release.getByTestId("released-list")).toContainText("1 payment");
    await expect(release.getByTestId("released-row").filter({ hasText: "Server bill" })).toHaveCount(0);
    await expect(release.getByTestId("release-flow")).toContainText("held for 1 minute");
    // The beam keeps moving; wait a moment so its flash is mid-path in the screenshot.
    await page.waitForTimeout(1200);
    if (shots) await release.screenshot({ path: `${shots}/release-before-${info.project.name}.png` });

    // Wait for the 1-minute waiting period to end. No button is pressed.
    const row = release.getByTestId("released-row").filter({ hasText: "Server bill" });
    await expect(row).toBeVisible({ timeout: 90_000 });
    await expect(row).toContainText("Sent");
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Server bill" })).toHaveCount(0);
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Server bill" });
    await expect(stamp).toHaveAttribute("data-status", "released");
    await expect(stamp.getByTestId("cancel-button")).toHaveCount(0);

    // Animated numbers are scrolled into view first, then their final value is checked.
    await release.getByTestId("released-total").scrollIntoViewIfNeeded();
    await expect(release.getByTestId("released-total")).toHaveText("17.00");
    await expect(release.getByTestId("released-list")).toContainText("2 payments");
    await page.waitForTimeout(1200);
    if (shots) await release.screenshot({ path: `${shots}/release-after-${info.project.name}.png` });
    await page.getByTestId("held-total").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("held-total")).toHaveText("22.70");
    // Released money still counts against the mandate limit: 20 - 5 = 15.
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Mandate limit left\s*15.00\s*USDC/);
    // The full-page shot is taken from the top, so the sticky header isn't drawn in the middle.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    if (shots) await page.screenshot({ path: `${shots}/release-page-${info.project.name}.png`, fullPage: true });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract or scheduler: no crash, names the empty settings", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=live");
    const release = page.getByTestId("release-panel");
    await expect(release.getByTestId("release-not-ready")).toBeVisible();
    await release.getByTestId("release-not-ready").scrollIntoViewIfNeeded();
    await expect(release.getByTestId("release-not-ready")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(release.getByTestId("scheduler-status")).toContainText("The scheduler is not set up yet");
    await expect(release.getByTestId("scheduler-status")).toContainText("CRON_SECRET");
    await expect(page.getByTestId("release-now")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
