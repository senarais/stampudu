import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

/** Scroll down slowly so every row (they appear once visible) is shown, then back to the top. */
async function revealAll(page: Page) {
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 400) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
}

test.describe("feature 9: payment and cancellation history", () => {
  test("demo mode: every status, summary, filter, search, and cancel from the history", async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Before there is a demo agent, the page explains the steps and shows no error.
    await page.goto("/app/history?mode=demo");
    await expect(page.getByTestId("history-blocked")).toContainText("No demo agent yet");

    await page.goto("/app?mode=demo");
    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByLabel("Total limit").fill("30");
    await mandate.getByRole("radio", { name: "1 hour" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Mandate #1");
    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    for (const [amount, note] of [["8", "Office coffee"], ["3", "Domain renewal"]]) {
      await agent.getByLabel("USDC").fill(amount);
      await agent.getByLabel("Note").fill(note);
      await agent.getByTestId("agent-pay").click();
      await expect(page.getByText(new RegExp(`paid automatically, no approval needed: ${amount}\\.00 USDC`))).toBeVisible();
    }

    // The Waiting period section links to the history.
    await page.getByTestId("open-history-page").click();
    await expect(page).toHaveURL(/\/app\/history/);
    await expect(page.getByRole("heading", { name: "Payment and cancellation history" })).toBeVisible();

    // Two new payments + four built-in demo payments (two held, one sent, one cancelled).
    const entries = page.getByTestId("history-entry");
    await expect(entries).toHaveCount(6);
    // The summary numbers start counting once on screen.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId("sum-all-total")).toHaveText("95.69", { timeout: 10_000 });
    await expect(page.getByTestId("sum-held-total")).toHaveText("33.70");
    await expect(page.getByTestId("sum-released-total")).toHaveText("12.00");
    await expect(page.getByTestId("sum-cancelled-total")).toHaveText("49.99");
    // Newest on top, and each payment shows its path.
    await expect(entries.first()).toContainText("Domain renewal");
    await expect(entries.first()).toContainText("Paid by the agent");
    await expect(entries.first().getByTestId("entry-left")).toContainText(/59 min|1 h/);
    await expect(entries.filter({ hasText: "2-day rental" })).toContainText("Released to the recipient");
    await expect(entries.filter({ hasText: "Automatic renewal" })).toContainText("Cancelled, money returned");
    await expect(entries.filter({ hasText: "2-day rental" }).getByTestId("cancel-button")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Today" }).filter({ visible: true }).first()).toBeVisible();
    // The page doesn't overflow the screen (on phones).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= (window.visualViewport?.width ?? window.innerWidth) + 1)).toBe(true);
    if (shots) {
      await revealAll(page);
      await page.screenshot({ path: `${shots}/history-all-${info.project.name}.png`, fullPage: true });
    }

    // Cancel from the history, with the same confirmation.
    const coffee = entries.filter({ hasText: "Office coffee" });
    await coffee.getByTestId("cancel-button").click();
    await expect(coffee.getByTestId("cancel-confirm")).toContainText("Cancel 8.00 USDC");
    await coffee.getByTestId("cancel-yes").click();
    await expect(coffee).toHaveAttribute("data-status", "cancelled");
    await expect(coffee).toContainText("Cancelled, money returned");
    await expect(coffee.getByTestId("cancel-button")).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId("sum-held-total")).toHaveText("25.70", { timeout: 10_000 });
    await expect(page.getByTestId("sum-cancelled-total")).toHaveText("57.99");

    // Filter: cancelled only.
    await page.getByTestId("tab-cancelled").click();
    await expect(page.getByTestId("tab-cancelled")).toHaveAttribute("aria-pressed", "true");
    await expect(entries).toHaveCount(2);
    for (const s of await entries.all()) await expect(s).toHaveAttribute("data-status", "cancelled");
    await expect(page.getByRole("status").filter({ hasText: "Showing" })).toHaveText("Showing 2 payments");
    if (shots) {
      await revealAll(page);
      await page.screenshot({ path: `${shots}/history-cancelled-${info.project.name}.png`, fullPage: true });
    }
    await page.getByTestId("tab-released").click();
    await expect(entries).toHaveCount(1);
    await expect(entries.first()).toContainText("2-day rental");

    // Search, then search for something that isn't there.
    await page.getByTestId("tab-all").click();
    await page.getByTestId("history-search").fill("domain");
    await expect(entries).toHaveCount(1);
    await page.getByTestId("history-search").fill("nothing like this");
    await expect(page.getByTestId("history-empty")).toContainText("Nothing matches");
    await page.getByTestId("history-search").fill("");
    await page.getByTestId("tab-held").click();
    await expect(entries).toHaveCount(3);

    // On the app page the payment is Cancelled too and the limit is back (30 - 3 = 27).
    await page.getByRole("link", { name: "Back to the app" }).click();
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Office coffee" });
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Mandate limit left\s*27.00\s*USDC/);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract: no crash, names the empty settings", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app/history?mode=live");
    await expect(page.getByTestId("history-not-ready")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(page.getByTestId("history-entry")).toHaveCount(0);
    await page.getByRole("button", { name: "Try it in demo mode" }).click();
    await expect(page.getByTestId("history-blocked")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
