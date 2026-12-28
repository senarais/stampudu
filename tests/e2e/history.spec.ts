import { expect, test, type Page } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

/** Gulir ke bawah pelan-pelan supaya semua baris (yang muncul saat terlihat) sudah tampil, lalu kembali ke atas. */
async function revealAll(page: Page) {
  const h = await page.evaluate(() => document.body.scrollHeight);
  for (let y = 0; y < h; y += 400) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(120);
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(900);
}

test.describe("fitur 9: riwayat pembayaran dan pembatalan", () => {
  test("mode contoh: semua status, ringkasan, saring, cari, dan batal dari riwayat", async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Sebelum ada agent contoh, halaman menjelaskan langkahnya dan tidak error.
    await page.goto("/app/riwayat?mode=contoh");
    await expect(page.getByTestId("history-blocked")).toContainText("Belum ada agent contoh");

    await page.goto("/app?mode=contoh");
    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByLabel("Batas total").fill("30");
    await mandate.getByRole("radio", { name: "1 jam" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Izin #1");
    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    for (const [amount, note] of [["8", "Kopi kantor"], ["3", "Perpanjang domain"]]) {
      await agent.getByLabel("USDC").fill(amount);
      await agent.getByLabel("Catatan").fill(note);
      await agent.getByTestId("agent-pay").click();
      await expect(page.getByText(new RegExp(`dibayar otomatis tanpa persetujuan: ${amount}\\.00 USDC`))).toBeVisible();
    }

    // Dari bagian Masa tunggu ada tautan ke riwayat.
    await page.getByTestId("open-history-page").click();
    await expect(page).toHaveURL(/\/app\/riwayat/);
    await expect(page.getByRole("heading", { name: "Riwayat pembayaran dan pembatalan" })).toBeVisible();

    // Dua pembayaran baru + empat contoh bawaan (dua ditahan, satu terkirim, satu dibatalkan).
    const entries = page.getByTestId("history-entry");
    await expect(entries).toHaveCount(6);
    // Angka ringkasan mulai berjalan begitu terlihat di layar.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId("sum-all-total")).toHaveText("95,69", { timeout: 10_000 });
    await expect(page.getByTestId("sum-held-total")).toHaveText("33,70");
    await expect(page.getByTestId("sum-released-total")).toHaveText("12,00");
    await expect(page.getByTestId("sum-cancelled-total")).toHaveText("49,99");
    // Terbaru di atas, dan tiap pembayaran menunjukkan jalannya.
    await expect(entries.first()).toContainText("Perpanjang domain");
    await expect(entries.first()).toContainText("Dibayar agent");
    await expect(entries.first().getByTestId("entry-left")).toContainText(/59 mnt|1 jam/);
    await expect(entries.filter({ hasText: "Sewa 2 hari" })).toContainText("Diteruskan ke penerima");
    await expect(entries.filter({ hasText: "Perpanjangan otomatis" })).toContainText("Dibatalkan, uang kembali");
    await expect(entries.filter({ hasText: "Sewa 2 hari" }).getByTestId("cancel-button")).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Hari ini" }).filter({ visible: true }).first()).toBeVisible();
    // Halaman tidak melebar melewati layar (di HP).
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= (window.visualViewport?.width ?? window.innerWidth) + 1)).toBe(true);
    if (shots) {
      await revealAll(page);
      await page.screenshot({ path: `${shots}/riwayat-semua-${info.project.name}.png`, fullPage: true });
    }

    // Batalkan dari riwayat, dengan konfirmasi yang sama.
    const kopi = entries.filter({ hasText: "Kopi kantor" });
    await kopi.getByTestId("cancel-button").click();
    await expect(kopi.getByTestId("cancel-confirm")).toContainText("Batalkan 8,00 USDC");
    await kopi.getByTestId("cancel-yes").click();
    await expect(kopi).toHaveAttribute("data-status", "cancelled");
    await expect(kopi).toContainText("Dibatalkan, uang kembali");
    await expect(kopi.getByTestId("cancel-button")).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.getByTestId("sum-held-total")).toHaveText("25,70", { timeout: 10_000 });
    await expect(page.getByTestId("sum-cancelled-total")).toHaveText("57,99");

    // Saring: hanya yang dibatalkan.
    await page.getByTestId("tab-cancelled").click();
    await expect(page.getByTestId("tab-cancelled")).toHaveAttribute("aria-pressed", "true");
    await expect(entries).toHaveCount(2);
    for (const s of await entries.all()) await expect(s).toHaveAttribute("data-status", "cancelled");
    await expect(page.getByRole("status").filter({ hasText: "Menampilkan" })).toHaveText("Menampilkan 2 pembayaran");
    if (shots) {
      await revealAll(page);
      await page.screenshot({ path: `${shots}/riwayat-dibatalkan-${info.project.name}.png`, fullPage: true });
    }
    await page.getByTestId("tab-released").click();
    await expect(entries).toHaveCount(1);
    await expect(entries.first()).toContainText("Sewa 2 hari");

    // Cari, lalu cari yang tidak ada.
    await page.getByTestId("tab-all").click();
    await page.getByTestId("history-search").fill("domain");
    await expect(entries).toHaveCount(1);
    await page.getByTestId("history-search").fill("tidak ada yang begini");
    await expect(page.getByTestId("history-empty")).toContainText("Tidak ada yang cocok");
    await page.getByTestId("history-search").fill("");
    await page.getByTestId("tab-held").click();
    await expect(entries).toHaveCount(3);

    // Di halaman aplikasi, pembayarannya juga Dibatalkan dan sisa batas kembali (30 - 3 = 27).
    await page.getByRole("link", { name: "Kembali ke aplikasi" }).click();
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Kopi kantor" });
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Sisa batas izin\s*27,00\s*USDC/);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa kontrak: tidak crash, menyebut pengaturan yang kosong", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app/riwayat?mode=asli");
    await expect(page.getByTestId("history-not-ready")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(page.getByTestId("history-entry")).toHaveCount(0);
    await page.getByRole("button", { name: "Coba di mode contoh" }).click();
    await expect(page.getByTestId("history-blocked")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
