import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("fitur 5: tombol batalkan pembayaran", () => {
  test("mode contoh: batalkan selama masa tunggu, ada konfirmasi, sisa batas kembali", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=contoh");
    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByLabel("Batas total").fill("20");
    await mandate.getByRole("radio", { name: "1 jam" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Izin #1");

    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await agent.getByLabel("USDC").fill("8");
    await agent.getByLabel("Catatan").fill("Salah bayar");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/dibayar otomatis tanpa persetujuan: 8\.00 USDC/)).toBeVisible();
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("12,00");

    // Di daftar "Sedang ditahan": klik batal, muncul konfirmasi, "Jangan" tidak mengubah apa pun.
    const waiting = page.getByTestId("waiting-panel");
    const row = waiting.getByTestId("held-row").filter({ hasText: "Salah bayar" });
    await row.getByTestId("cancel-button").click();
    const confirm = row.getByTestId("cancel-confirm");
    await expect(confirm).toContainText("Batalkan 8,00 USDC");
    await expect(confirm).toContainText("kembali ke dompetmu");
    if (shots) await row.screenshot({ path: `${shots}/batal-konfirmasi-${info.project.name}.png` });
    await confirm.getByTestId("cancel-no").click();
    await expect(row.getByTestId("cancel-confirm")).toHaveCount(0);
    await expect(row).toBeVisible();

    await row.getByTestId("cancel-button").click();
    await row.getByTestId("cancel-yes").click();
    // Hilang dari daftar yang ditahan, perangkonya diberi cap Dibatalkan, dan sisa batas kembali.
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Salah bayar" })).toHaveCount(0);
    const stamp = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Salah bayar" });
    await expect(stamp).toHaveAttribute("data-status", "cancelled");
    await expect(stamp).toContainText("Dibatalkan");
    await expect(stamp.getByTestId("cancel-button")).toHaveCount(0);
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("20,00");

    // Batal juga bisa langsung dari perangko di bagian agent.
    await agent.getByLabel("USDC").fill("3");
    await agent.getByLabel("Catatan").fill("Bayar dua");
    await agent.getByTestId("agent-pay").click();
    const stamp2 = page.getByTestId("agent-payments").getByTestId("stamp").filter({ hasText: "Bayar dua" });
    await expect(stamp2).toHaveAttribute("data-status", "held");
    await stamp2.getByTestId("cancel-button").click();
    await stamp2.getByTestId("cancel-yes").click();
    await expect(stamp2).toHaveAttribute("data-status", "cancelled");
    await expect(waiting.getByTestId("held-row").filter({ hasText: "Bayar dua" })).toHaveCount(0);

    await page.getByTestId("agent-payments").scrollIntoViewIfNeeded();
    if (shots) await page.getByTestId("agent-payments").screenshot({ path: `${shots}/batal-perangko-${info.project.name}.png` });
    // Angka di halaman berakhir benar sesudah dua pembatalan: tinggal dua pembayaran contoh (18,50 + 4,20) yang ditahan,
    // dan sisa batas izin kembali penuh. Angkanya baru beranimasi saat terlihat, jadi digulir dulu sebelum dicek dan difoto.
    await page.getByTestId("held-total").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("held-total")).toHaveText("22,70");
    await expect(waiting.getByTestId("held-list")).toContainText("2 pembayaran");
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText(/Sisa batas izin\s*20,00\s*USDC/);
    if (shots) await page.screenshot({ path: `${shots}/batal-halaman-${info.project.name}.png`, fullPage: true });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa kontrak: tidak crash, tidak ada tombol batal palsu", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=asli");
    await expect(page.getByTestId("waiting-not-ready")).toBeVisible();
    await expect(page.getByTestId("cancel-button")).toHaveCount(0);
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
