import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("feature 7: page listing the payments that can still be cancelled", () => {
  test("demo mode: everything held is listed, and can be sorted, searched and cancelled", async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Before there is a demo agent, the page explains the steps and shows no error.
    await page.goto("/app/cancellable?mode=demo");
    await expect(page.getByTestId("list-blocked")).toContainText("No demo agent yet");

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
    for (const [amount, note] of [["8", "Office coffee"], ["3", "Domain renewal"], ["5", "Server rental"]]) {
      await agent.getByLabel("USDC").fill(amount);
      await agent.getByLabel("Note").fill(note);
      await agent.getByTestId("agent-pay").click();
      await expect(page.getByText(new RegExp(`paid automatically, no approval needed: ${amount}\\.00 USDC`))).toBeVisible();
    }

    // The Waiting period section links to the list page.
    await page.getByTestId("open-cancellable-page").click();
    await expect(page).toHaveURL(/\/app\/cancellable/);
    await expect(page.getByRole("heading", { name: "Payments you can still cancel" })).toBeVisible();

    const list = page.getByTestId("cancellable-list");
    const rows = list.getByTestId("cancellable-row");
    // Three new payments + the two built-in demo payments still held (18.50 and 4.20).
    await expect(rows).toHaveCount(5);
    await expect(page.getByTestId("cancellable-count")).toHaveText("5");
    await expect(page.getByTestId("cancellable-total")).toHaveText("38.70");
    // Default order: nearest cancel deadline first. The 1-hour payment is marked "soon".
    await expect(rows.first()).toContainText("Office coffee");
    await expect(rows.first()).toHaveAttribute("data-soon", "true");
    await expect(rows.filter({ hasText: "A4 paper" })).toHaveAttribute("data-soon", "false");
    await expect(page.getByTestId("cancellable-nearest")).toContainText(/59 min|1 h/);

    // Sort by amount: largest first, pressed again smallest first.
    // On wide screens the button is in the column header, on phones above the list: use the visible one.
    const sortAmount = page.getByTestId("sort-amount").filter({ visible: true });
    await expect(sortAmount).toHaveCount(1);
    await sortAmount.click();
    await expect(sortAmount).toHaveAttribute("aria-pressed", "true");
    await expect(rows.first().getByTestId("row-amount")).toHaveText("18.50");
    await sortAmount.click();
    await expect(rows.first().getByTestId("row-amount")).toHaveText("3.00");
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${shots}/cancellable-page-${info.project.name}.png`, fullPage: true });
    }

    // Search by note.
    await page.getByTestId("cancellable-search").fill("domain");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Domain renewal");
    await page.getByTestId("cancellable-search").fill("nothing like this");
    await expect(page.getByTestId("cancellable-empty")).toContainText("Nothing matches");
    await page.getByTestId("cancellable-search").fill("domain");

    // Cancel from this page, with the same confirmation.
    const row = rows.filter({ hasText: "Domain renewal" });
    await row.getByTestId("cancel-button").click();
    await expect(row.getByTestId("cancel-confirm")).toContainText("Cancel 3.00 USDC");
    if (shots) await row.screenshot({ path: `${shots}/cancellable-confirm-${info.project.name}.png` });
    await row.getByTestId("cancel-yes").click();
    await expect(page.getByTestId("cancellable-empty")).toBeVisible();
    await page.getByTestId("cancellable-search").fill("");
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId("cancellable-count")).toHaveText("4");
    await expect(page.getByTestId("cancellable-total")).toHaveText("35.70");

    // On the app page the payment is Cancelled and the limit is back (30 - 8 - 5 = 17).
    await page.getByRole("link", { name: "Back to the app" }).click();
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Domain renewal" });
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Mandate limit left\s*17.00\s*USDC/);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract: no crash, names the empty settings", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app/cancellable?mode=live");
    await expect(page.getByTestId("list-not-ready")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    await page.getByRole("button", { name: "Try it in demo mode" }).click();
    await expect(page.getByTestId("list-blocked")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
