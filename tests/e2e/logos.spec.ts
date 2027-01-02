import { expect, test, type Locator } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

/** The image really loaded from /public/logos (not a broken image). */
async function expectLoaded(img: Locator) {
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
}

test.describe("real logos", () => {
  test("landing page: the MetaMask fox names the wallet in the steps", async ({ page }) => {
    await page.goto("/");
    await expectLoaded(page.locator('img[data-logo="metamask"]:visible').first());
  });

  test("demo mode: the Base logo marks the network chip", async ({ page }, info) => {
    await page.goto("/app?mode=demo");
    await page.getByTestId("connect-button").click();
    await expect(page.getByTestId("wallet-connected")).toContainText("Demo wallet connected");
    await expectLoaded(page.getByTestId("wallet-connected").locator('img[data-logo="base"]'));
    await expectLoaded(page.getByTestId("wallet-connected").locator('img[data-logo="usdc"]'));
    if (shots) await page.screenshot({ path: `${shots}/logos-demo-wallet-${info.project.name}.png` });
  });

  test("live mode without MetaMask: the fox sits on the link to MetaMask's official site", async ({ page }, info) => {
    await page.goto("/app?mode=live");
    await expect(page.getByTestId("no-wallet")).toBeVisible();
    const link = page.getByRole("link", { name: "Official MetaMask site" });
    await expectLoaded(link.locator('img[data-logo="metamask"]'));
    if (shots) await page.screenshot({ path: `${shots}/logos-live-no-metamask-${info.project.name}.png` });
  });

  test("the logo files are served as SVG", async ({ request }) => {
    for (const file of ["metamask-fox.svg", "base-square-blue.svg", "usdc.svg"]) {
      const res = await request.get(`/logos/${file}`);
      expect(res.status(), file).toBe(200);
      expect(res.headers()["content-type"], file).toContain("image/svg+xml");
    }
  });
});
