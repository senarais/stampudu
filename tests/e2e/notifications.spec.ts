import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

/** Ganti Notification bawaan browser dengan tiruan yang mencatat setiap notifikasi, dengan izin "granted". */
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
  await agent.getByLabel("Catatan").fill(note);
  await agent.getByTestId("agent-pay").click();
  await expect(page.getByText(new RegExp(`dibayar otomatis tanpa persetujuan: ${amount}\\.00 USDC`))).toBeVisible();
}

test.describe("fitur 8: notifikasi ke user setiap agent membayar", () => {
  test("mode contoh: kartu muncul, lonceng menghitung, notifikasi browser, batal dari daftar", async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await stubBrowserNotifications(page);

    await page.goto("/app?mode=contoh");
    const bell = page.getByTestId("notice-bell");
    await expect(bell).toBeVisible();
    await bell.click();
    await expect(page.getByTestId("notice-hint")).toContainText("Belum ada agent contoh");
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("notice-panel")).toHaveCount(0);
    await expect(bell).toBeFocused();

    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByLabel("Batas total").fill("30");
    await mandate.getByRole("radio", { name: "1 jam" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Izin #1");
    await page.getByTestId("agent-panel").getByTestId("create-token").click();

    // Pembayaran contoh lama masuk sebagai riwayat yang sudah dibaca: tidak ada angka di lonceng, tidak ada kartu.
    await bell.click();
    const panel = page.getByTestId("notice-panel");
    await expect(panel.getByTestId("notice-card").first()).toBeVisible();
    await expect(panel.locator('[data-unread="true"]')).toHaveCount(0);
    await panel.getByTestId("notice-browser-toggle").check();
    await expect(panel.getByTestId("notice-browser-toggle")).toBeChecked();
    await panel.getByRole("button", { name: "Tutup notifikasi" }).click();
    await expect(page.getByTestId("notice-unread")).toHaveCount(0);
    await expect(page.getByTestId("notice-toast")).toHaveCount(0);

    // Agent membayar: kartu muncul di pojok, lonceng menghitung, dan notifikasi browser ikut dikirim.
    await agentPays(page, "8", "Kopi kantor");
    const toast = page.getByTestId("notice-toast").filter({ hasText: "Kopi kantor" });
    await expect(toast).toContainText("Agent membayar 8,00 USDC");
    await expect(page.getByTestId("notice-unread")).toHaveText("1");
    await expect.poll(() => browserNotices(page)).toEqual(["Agent membayar 8,00 USDC"]);
    // Lonceng dan perangko pembayaran tidak membuat halaman melebar melewati layar (di HP).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= (window.visualViewport?.width ?? window.innerWidth) + 1)).toBe(true);
    if (shots) {
      await page.waitForTimeout(900); // tunggu animasi kartu selesai
      await page.screenshot({ path: `${shots}/notifikasi-kartu-${info.project.name}.png` });
    }

    await agentPays(page, "3", "Perpanjang domain");
    await expect(page.getByTestId("notice-unread")).toHaveText("2");
    await expect.poll(() => browserNotices(page)).toEqual(["Agent membayar 8,00 USDC", "Agent membayar 3,00 USDC"]);
    await expect(page.getByTestId("notice-toast")).toHaveCount(2);

    // Tutup satu kartu.
    await toast.getByRole("button", { name: "Tutup pemberitahuan" }).click();
    await expect(page.getByTestId("notice-toast")).toHaveCount(1);

    // Buka lonceng: dua yang baru disorot, angka di lonceng hilang, dan bisa dibatalkan langsung dari daftar.
    await page.evaluate(() => window.scrollTo(0, 0));
    await bell.click();
    await expect(panel.locator('[data-unread="true"]')).toHaveCount(2);
    await expect(page.getByTestId("notice-unread")).toHaveCount(0);
    const kopi = panel.getByTestId("notice-card").filter({ hasText: "Kopi kantor" });
    await expect(kopi).toContainText("masih bisa dibatalkan");
    if (shots) {
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${shots}/notifikasi-daftar-${info.project.name}.png` });
    }
    await kopi.getByTestId("cancel-button").click();
    await kopi.getByTestId("cancel-yes").click();
    await expect(kopi).toContainText("Dibatalkan");
    await expect(kopi.getByTestId("cancel-button")).toHaveCount(0);

    // Pindah halaman tidak memunculkan notifikasi lama lagi.
    await page.goto("/app/bisa-dibatalkan?mode=contoh");
    await expect(page.getByRole("heading", { name: "Pembayaran yang masih bisa dibatalkan" })).toBeVisible();
    await expect(page.getByTestId("cancellable-row").first()).toBeVisible();
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("notice-toast")).toHaveCount(0);
    await expect(page.getByTestId("notice-unread")).toHaveCount(0);
    expect(await browserNotices(page)).toEqual([]);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa kontrak: lonceng menjelaskan yang kurang, tanpa crash", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=asli");
    await page.getByTestId("notice-bell").click();
    await expect(page.getByTestId("notice-hint")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(page.getByTestId("notice-toast")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("halaman depan tidak menampilkan lonceng", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByTestId("notice-bell")).toHaveCount(0);
  });
});
