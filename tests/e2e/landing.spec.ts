import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("halaman depan", () => {
  test("tampil tanpa ENV, dengan label mode contoh", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tombol undo untuk pembayaran AI agent.");
    await expect(page.getByTestId("mode-banner")).toContainText("Mode contoh");
    await expect(page.getByTestId("countdown")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/landing-${info.project.name}.png` });
    if (shots) await page.screenshot({ path: `${shots}/landing-full-${info.project.name}.png`, fullPage: true });
    expect(errors).toEqual([]);
  });

  test("perangko contoh bisa dibatalkan lalu diulang", async ({ page }, info) => {
    await page.goto("/");
    const stamp = page.getByTestId("stamp").first();
    await expect(stamp).toHaveAttribute("data-status", "held");
    await page.getByTestId("cancel-button").click();
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await expect(stamp).toContainText("Dibatalkan");
    if (shots) await stamp.screenshot({ path: `${shots}/stamp-dibatalkan-${info.project.name}.png` });
    await page.getByRole("button", { name: "Ulangi contoh" }).click();
    await expect(stamp).toHaveAttribute("data-status", "held");
  });

  test("tema gelap bisa dipilih dan diingat", async ({ page }, info) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Pakai tema gelap" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    if (shots) await page.screenshot({ path: `${shots}/landing-gelap-${info.project.name}.png` });
  });

  test("bisa pindah ke mode asli dan kembali", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Pindah ke mode asli" }).click();
    await expect(page.getByTestId("mode-banner")).toContainText("Mode asli");
    await expect(page.getByTestId("mode-banner")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await page.goto("/?mode=contoh");
    await expect(page.getByTestId("mode-banner")).toContainText("Mode contoh");
  });
});
