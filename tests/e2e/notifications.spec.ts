import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

/** Replaces the browser's Notification with a fake that records each notification, with "granted" permission. */
async function stubBrowserNotifications(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __notices: { title: string; body?: string }[] };
    w.__notices = [];
    class FakeNotification {
      static permission = "default";
      static async requestPermission() {
        FakeNotification.permission = "granted";
        return "granted";
      }
      constructor(title: string, opts?: { body?: string }) {
        w.__notices.push({ title, body: opts?.body });
      }
    }
    Object.defineProperty(window, "Notification", { value: FakeNotification, configurable: true });
  });
}

const browserNotices = (page: Page) => page.evaluate(() => (window as unknown as { __notices: { title: string }[] }).__notices.map((n) => n.title));

async function agentPays(page: Page, amount: string, note: string) {
  const agent = page.getByTestId("agent-panel");
  await agent.getByLabel("USDC").fill(amount);
  await agent.getByLabel("Note").fill(note);
  await agent.getByTestId("agent-pay").click();
  await expect(page.getByText(new RegExp(`paid automatically, no approval needed: ${amount}\\.00 USDC`))).toBeVisible();
}

test.describe("feature 8: a notification to the user every time the agent pays", () => {
  test("demo mode: a card shows, the bell counts, a browser notification, cancel from the list", async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await stubBrowserNotifications(page);

    await page.goto("/app?mode=demo");
    const bell = page.getByTestId("notice-bell");
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page.getByTestId("notice-hint")).toContainText("No demo agent yet");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("notice-panel")).toHaveCount(0);
    await expect(bell).toBeFocused();

    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Max per payment").fill("10");
    await mandate.getByLabel("Total limit").fill("30");
    await mandate.getByRole("radio", { name: "1 hour" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Mandate #1");
    await page.getByTestId("agent-panel").getByTestId("create-token").click();

    // Old demo payments come in as already-read history: no number on the bell, no card.
    await bell.click();
    const panel = page.getByTestId("notice-panel");
    await expect(panel.getByTestId("notice-card").first()).toBeVisible();
    await expect(panel.locator('[data-unread="true"]')).toHaveCount(0);
    await panel.getByTestId("notice-browser-toggle").check();
    await expect(panel.getByTestId("notice-browser-toggle")).toBeChecked();
    await panel.getByRole("button", { name: "Close notifications" }).click();
    await expect(page.getByTestId("notice-unread")).toHaveCount(0);
    await expect(page.getByTestId("notice-toast")).toHaveCount(0);

    // The agent pays: a card shows in the corner, the bell counts, and a browser notification is sent too.
    await agentPays(page, "8", "Office coffee");
    const toast = page.getByTestId("notice-toast").filter({ hasText: "Office coffee" });
    await expect(toast).toContainText("Agent paid 8.00 USDC");
    await expect(page.getByTestId("notice-unread")).toHaveText("1");
    await expect.poll(() => browserNotices(page)).toEqual(["Agent paid 8.00 USDC"]);
    // The bell and the payment stamps don't make the page overflow the screen (on phones).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= (window.visualViewport?.width ?? window.innerWidth) + 1)).toBe(true);
    if (shots) {
      await page.waitForTimeout(900); // wait for the card animation to finish
      await page.screenshot({ path: `${shots}/notification-card-${info.project.name}.png` });
    }

    await agentPays(page, "3", "Domain renewal");
    await expect(page.getByTestId("notice-unread")).toHaveText("2");
    await expect.poll(() => browserNotices(page)).toEqual(["Agent paid 8.00 USDC", "Agent paid 3.00 USDC"]);
    await expect(page.getByTestId("notice-toast")).toHaveCount(2);

    // Close one card.
    await toast.getByRole("button", { name: "Close notice" }).click();
    await expect(page.getByTestId("notice-toast")).toHaveCount(1);

    // Open the bell: the two new ones are highlighted, the bell number goes away, and they can be cancelled from the list.
    await page.evaluate(() => window.scrollTo(0, 0));
    await bell.click();
    await expect(panel.locator('[data-unread="true"]')).toHaveCount(2);
    await expect(page.getByTestId("notice-unread")).toHaveCount(0);
    const coffee = panel.getByTestId("notice-card").filter({ hasText: "Office coffee" });
    await expect(coffee).toContainText("can still be cancelled");
    if (shots) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${shots}/notification-list-${info.project.name}.png` });
    }
    await coffee.getByTestId("cancel-button").click();
    await coffee.getByTestId("cancel-yes").click();
    await expect(coffee).toContainText("Cancelled");
    await expect(coffee.getByTestId("cancel-button")).toHaveCount(0);

    // Changing page doesn't bring old notifications back.
    await page.goto("/app/cancellable?mode=demo");
    await expect(page.getByRole("heading", { name: "Payments you can still cancel" })).toBeVisible();
    await expect(page.getByTestId("cancellable-row").first()).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("notice-toast")).toHaveCount(0);
    await expect(page.getByTestId("notice-unread")).toHaveCount(0);
    expect(await browserNotices(page)).toEqual([]);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("live mode without a contract: the bell explains what is missing, no crash", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=live");
    await page.getByTestId("notice-bell").click();
    await expect(page.getByTestId("notice-hint")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(page.getByTestId("notice-toast")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("the landing page shows no bell", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("notice-bell")).toHaveCount(0);
  });
});
