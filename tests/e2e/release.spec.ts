import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("fitur 6: penerusan otomatis setelah masa tunggu", () => {
  test("mode contoh: masa tunggu 1 menit habis, uang diteruskan tanpa ditekan apa pun", async ({ page }, info) => {
    test.setTimeout(150_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=contoh");
    await page.getByTestId("connect-button").click();

    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByLabel("Batas total").fill("20");
    await mandate.getByRole("radio", { name: /1 menit/ }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Izin #1");

    const release = page.getByTestId("release-panel");
    await expect(release.getByTestId("scheduler-status")).toContainText("Penjadwal contoh aktif");
    await release.getByTestId("scheduler-status").scrollIntoViewIfNeeded();
    // Sebelum ada token agent, bagian ini kosong dan tidak error.
    await expect(release.getByTestId("released-empty")).toBeVisible();

    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await agent.getByLabel("USDC").fill("5");
    await agent.getByLabel("Catatan").fill("Tagihan server");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/dibayar otomatis tanpa persetujuan: 5\.00 USDC/)).toBeVisible();

    const waiting = page.getByTestId("waiting-panel");
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Tagihan server" })).toBeVisible();
    // Contoh bawaan sudah punya satu pembayaran yang diteruskan (sewa sepeda 12,00).
    await release.scrollIntoViewIfNeeded();
    await expect(release.getByTestId("released-total")).toHaveText("12,00");
    await expect(release.getByTestId("released-list")).toContainText("1 pembayaran");
    await expect(release.getByTestId("released-row").filter({ hasText: "Tagihan server" })).toHaveCount(0);
    await expect(release.getByTestId("release-flow")).toContainText("ditahan 1 menit");
    // Garis beam bergerak terus; ditunggu sebentar supaya kilatannya ada di tengah jalur saat difoto.
    await page.waitForTimeout(1200);
    if (shots) await release.screenshot({ path: `${shots}/teruskan-sebelum-${info.project.name}.png` });

    // Tunggu masa tunggu 1 menit habis. Tidak ada tombol yang ditekan.
    const row = release.getByTestId("released-row").filter({ hasText: "Tagihan server" });
    await expect(row).toBeVisible({ timeout: 90_000 });
    await expect(row).toContainText("Terkirim");
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Tagihan server" })).toHaveCount(0);
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Tagihan server" });
    await expect(stamp).toHaveAttribute("data-status", "released");
    await expect(stamp.getByTestId("cancel-button")).toHaveCount(0);

    // Angka beranimasi digulir dulu sampai terlihat, lalu dicek nilai akhirnya.
    await release.getByTestId("released-total").scrollIntoViewIfNeeded();
    await expect(release.getByTestId("released-total")).toHaveText("17,00");
    await expect(release.getByTestId("released-list")).toContainText("2 pembayaran");
    await page.waitForTimeout(1200);
    if (shots) await release.screenshot({ path: `${shots}/teruskan-sesudah-${info.project.name}.png` });
    await page.getByTestId("held-total").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("held-total")).toHaveText("22,70");
    // Uang yang sudah diteruskan tetap terpakai dari batas izin: 20 - 5 = 15.
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Sisa batas izin\s*15,00\s*USDC/);
    // Foto satu halaman diambil dari atas, supaya kepala halaman yang menempel tidak ikut tergambar di tengah.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    if (shots) await page.screenshot({ path: `${shots}/teruskan-halaman-${info.project.name}.png`, fullPage: true });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa kontrak dan penjadwal: tidak crash, menyebut pengaturan yang kosong", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=asli");
    const release = page.getByTestId("release-panel");
    await expect(release.getByTestId("release-not-ready")).toBeVisible();
    await release.getByTestId("release-not-ready").scrollIntoViewIfNeeded();
    await expect(release.getByTestId("release-not-ready")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(release.getByTestId("scheduler-status")).toContainText("Penjadwal belum disiapkan");
    await expect(release.getByTestId("scheduler-status")).toContainText("CRON_SECRET");
    await expect(page.getByTestId("release-now")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
