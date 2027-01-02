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

  test("pembayaran contoh bisa dibatalkan lalu diulang", async ({ page }, info) => {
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

  test("waktu bisa dimajukan: sebelum habis masih bisa batal, sesudahnya diteruskan", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const sun = page.getByRole("slider", { name: "Majukan waktu tunggu pembayaran contoh" });
    const stamp = page.getByTestId("stamp");

    // Digeser dengan kursor: matahari ikut, sisa waktunya jadi pendek, tombol batal masih ada.
    const box = (await sun.boundingBox())!;
    const y = box.y + 30;
    await page.mouse.move(box.x + box.width * 0.62, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId("countdown")).toHaveText(/^0[1-3]:\d\d:\d\d lagi$/);
    await expect(page.getByTestId("cancel-button")).toBeVisible();
    const jarak = async () => {
      const dot = (await page.locator(".lp-hero .lp-sun").boundingBox())!;
      return Math.abs(dot.x + dot.width / 2 - (box.x + box.width * 0.9));
    };
    await expect.poll(jarak).toBeLessThan(12);

    // Sampai ujung (papan ketik): diteruskan, tidak bisa dibatalkan lagi.
    await sun.press("End");
    await expect(stamp).toHaveAttribute("data-status", "released");
    await expect(stamp).toContainText("Diteruskan");
    await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    await expect(sun).toBeDisabled();
    await page.getByRole("button", { name: "Ulangi contoh" }).click();
    await expect(stamp).toHaveAttribute("data-status", "held");
  });

  test("masa tunggu dan batas bisa dicoba", async ({ page }) => {
    await page.goto("/");
    const panel = page.locator("#kendali");
    await expect(panel).toContainText("Selasa 09.00");
    await panel.getByRole("radio", { name: "3 hari" }).click();
    await expect(panel).toContainText("Kamis 09.00");
    await expect(panel).toContainText("Ditolak. Uangnya tidak bergerak.");
    await panel.getByRole("radio", { name: "18,50" }).click();
    await expect(panel).toContainText("Diterima, lalu ditahan dulu.");
  });

  test("tidak melebar ke samping dan tautan menu sampai ke bagiannya", async ({ page }) => {
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await page.getByRole("link", { name: "Lihat cara kerja" }).click();
    await expect(page.locator("#cara-kerja")).toBeInViewport();
    await page.goto("/#developer");
    await expect(page.locator("#developer")).toBeInViewport();
    await expect(page.locator("#developer")).toContainText("/api/mcp");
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
