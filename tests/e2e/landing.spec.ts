import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("landing page", () => {
  test("renders without ENV, with the Demo mode label", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("An undo button for AI agent payments.");
    await expect(page.getByTestId("mode-banner")).toContainText("Demo mode");
    await expect(page.getByTestId("countdown")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/landing-${info.project.name}.png` });
    if (shots) await page.screenshot({ path: `${shots}/landing-full-${info.project.name}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });

  test("the demo payment can be cancelled and replayed", async ({ page }, info) => {
    await page.goto("/");
    const stamp = page.getByTestId("stamp").first();
    await expect(stamp).toHaveAttribute("data-status", "held");
    await page.getByTestId("cancel-button").click();
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await expect(stamp).toContainText("Cancelled");
    if (shots) await stamp.screenshot({ path: `${shots}/stamp-cancelled-${info.project.name}.png` });
    await page.getByRole("button", { name: "Replay demo" }).click();
    await expect(stamp).toHaveAttribute("data-status", "held");
  });

  test("time can be moved forward: before the end it can still be cancelled, after it is released", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const sun = page.getByRole("slider", { name: "Move the demo payment's waiting time forward" });
    const stamp = page.getByTestId("stamp");

    // Dragged with the pointer: the sun follows, the time left gets short, the cancel button is still there.
    const box = (await sun.boundingBox())!;
    const y = box.y + 30;
    await page.mouse.move(box.x + box.width * 0.62, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId("countdown")).toHaveText(/^0[1-3]:\d\d:\d\d more$/);
    await expect(page.getByTestId("cancel-button")).toBeVisible();
    const distance = async () => {
      const dot = (await page.locator(".lp-hero .lp-sun").boundingBox())!;
      return Math.abs(dot.x + dot.width / 2 - (box.x + box.width * 0.9));
    };
    await expect.poll(distance).toBeLessThan(12);

    // To the end (keyboard): released, no longer cancellable.
    await sun.press("End");
    await expect(stamp).toHaveAttribute("data-status", "released");
    await expect(stamp).toContainText("Released");
    await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    await expect(sun).toBeDisabled();
    await page.getByRole("button", { name: "Replay demo" }).click();
    await expect(stamp).toHaveAttribute("data-status", "held");
  });

  test("the waiting period and the limit can be tried", async ({ page }) => {
    await page.goto("/");
    const panel = page.locator("#controls");
    await expect(panel).toContainText("Tuesday 9:00 AM");
    await panel.getByRole("radio", { name: "3 days" }).click();
    await expect(panel).toContainText("Thursday 9:00 AM");
    await expect(panel).toContainText("Refused. The money doesn't move.");
    await panel.getByRole("radio", { name: "18.50" }).click();
    await expect(panel).toContainText("Accepted, then held first.");
  });

  test("no sideways overflow, and menu links reach their sections", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole("link", { name: "See how it works" }).click();
    await expect(page.locator("#how-it-works")).toBeInViewport();
    await page.goto("/#developers");
    await expect(page.locator("#developers")).toBeInViewport();
    await expect(page.locator("#developers")).toContainText("/api/mcp");
  });

  test("dark theme can be picked and is remembered", async ({ page }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Use dark theme" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    if (shots) await page.screenshot({ path: `${shots}/landing-dark-${info.project.name}.png` });
  });

  test("can switch to live mode and back", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Switch to live mode" }).click();
    await expect(page.getByTestId("mode-banner")).toContainText("Live mode");
    await expect(page.getByTestId("mode-banner")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await page.goto("/?mode=demo");
    await expect(page.getByTestId("mode-banner")).toContainText("Demo mode");
  });
});
