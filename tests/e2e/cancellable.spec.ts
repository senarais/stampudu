import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("fitur 7: halaman daftar pembayaran yang masih bisa dibatalkan", () => {
  test("mode contoh: semua yang ditahan tampil, bisa diurutkan, dicari dan dibatalkan", async ({ page }, info) => {
    test.setTimeout(60_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));

    // Sebelum ada agent contoh, halaman menjelaskan langkahnya dan tidak error.
    await page.goto("/app/bisa-dibatalkan?mode=contoh");
    await expect(page.getByTestId("list-blocked")).toContainText("Belum ada agent contoh");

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
    for (const [amount, note] of [["8", "Kopi kantor"], ["3", "Perpanjang domain"], ["5", "Sewa server"]]) {
      await agent.getByLabel("USDC").fill(amount);
      await agent.getByLabel("Catatan").fill(note);
      await agent.getByTestId("agent-pay").click();
      await expect(page.getByText(new RegExp(`dibayar otomatis tanpa persetujuan: ${amount}\\.00 USDC`))).toBeVisible();
    }

    // Dari bagian Masa tunggu ada tautan ke halaman daftar.
    await page.getByTestId("open-cancellable-page").click();
    await expect(page).toHaveURL(/\/app\/bisa-dibatalkan/);
    await expect(page.getByRole("heading", { name: "Pembayaran yang masih bisa dibatalkan" })).toBeVisible();

    const list = page.getByTestId("cancellable-list");
    const rows = list.getByTestId("cancellable-row");
    // Tiga pembayaran baru + dua pembayaran contoh bawaan yang masih ditahan (18,50 dan 4,20).
    await expect(rows).toHaveCount(5);
    await expect(page.getByTestId("cancellable-count")).toHaveText("5");
    await expect(page.getByTestId("cancellable-total")).toHaveText("38,70");
    // Urutan awal: batas batal terdekat dulu. Pembayaran 1 jam ditandai "segera".
    await expect(rows.first()).toContainText("Kopi kantor");
    await expect(rows.first()).toHaveAttribute("data-soon", "true");
    await expect(rows.filter({ hasText: "Kertas A4" })).toHaveAttribute("data-soon", "false");
    await expect(page.getByTestId("cancellable-nearest")).toContainText(/59 mnt|1 jam/);

    // Urut nominal: terbesar dulu, ditekan lagi jadi terkecil dulu.
    // Di layar lebar tombolnya di kepala kolom, di HP di atas daftar: pakai yang terlihat.
    const sortAmount = page.getByTestId("sort-amount").filter({ visible: true });
    await expect(sortAmount).toHaveCount(1);
    await sortAmount.click();
    await expect(sortAmount).toHaveAttribute("aria-pressed", "true");
    await expect(rows.first().getByTestId("row-amount")).toHaveText("18,50");
    await sortAmount.click();
    await expect(rows.first().getByTestId("row-amount")).toHaveText("3,00");
    if (shots) {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(800);
      await page.screenshot({ path: `${shots}/daftar-halaman-${info.project.name}.png`, fullPage: true });
    }

    // Cari lewat catatan.
    await page.getByTestId("cancellable-search").fill("domain");
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText("Perpanjang domain");
    await page.getByTestId("cancellable-search").fill("tidak ada yang begini");
    await expect(page.getByTestId("cancellable-empty")).toContainText("Tidak ada yang cocok");
    await page.getByTestId("cancellable-search").fill("domain");

    // Batalkan dari halaman ini, dengan konfirmasi yang sama.
    const row = rows.filter({ hasText: "Perpanjang domain" });
    await row.getByTestId("cancel-button").click();
    await expect(row.getByTestId("cancel-confirm")).toContainText("Batalkan 3,00 USDC");
    if (shots) await row.screenshot({ path: `${shots}/daftar-konfirmasi-${info.project.name}.png` });
    await row.getByTestId("cancel-yes").click();
    await expect(page.getByTestId("cancellable-empty")).toBeVisible();
    await page.getByTestId("cancellable-search").fill("");
    await expect(rows).toHaveCount(4);
    await expect(page.getByTestId("cancellable-count")).toHaveText("4");
    await expect(page.getByTestId("cancellable-total")).toHaveText("35,70");

    // Di halaman aplikasi, pembayarannya sudah Dibatalkan dan sisa batas kembali (30 - 8 - 5 = 17).
    await page.getByRole("link", { name: "Kembali ke aplikasi" }).click();
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Perpanjang domain" });
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Sisa batas izin\s*17,00\s*USDC/);
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa kontrak: tidak crash, menyebut pengaturan yang kosong", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app/bisa-dibatalkan?mode=asli");
    await expect(page.getByTestId("list-not-ready")).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    await page.getByRole("button", { name: "Coba di mode contoh" }).click();
    await expect(page.getByTestId("list-blocked")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
