import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("fitur 4: masa tunggu sebelum uang diteruskan", () => {
  test("mode contoh: lihat dan ubah masa tunggu, hanya pembayaran baru yang ikut", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=contoh");
    const waiting = page.getByTestId("waiting-panel");
    await expect(waiting.getByRole("heading", { name: "Uang ditahan dulu, baru diteruskan" })).toBeVisible();
    await expect(waiting.getByTestId("waiting-needs-mandate")).toBeVisible();

    await page.getByTestId("connect-button").click();
    const mandate = page.getByTestId("mandate-panel");
    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByLabel("Batas total").fill("30");
    await mandate.getByRole("radio", { name: "1 jam" }).click();
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Izin #1");

    await expect(waiting.getByTestId("waiting-current")).toHaveText("1 jam");
    await expect(waiting.getByTestId("waiting-example")).toContainText("baru sampai ke penerima");
    await expect(waiting.getByTestId("waiting-save")).toBeDisabled();

    // Agent membayar dengan masa tunggu 1 jam.
    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await agent.getByLabel("USDC").fill("9");
    await agent.getByLabel("Catatan").fill("Bayar lama");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/dibayar otomatis tanpa persetujuan: 9\.00 USDC/)).toBeVisible();
    const oldRow = waiting.getByTestId("held-row").filter({ hasText: "Bayar lama" });
    await expect(oldRow).toContainText("dari 1 jam");
    await expect(oldRow.getByTestId("held-left")).toContainText("59 mnt");

    // Ubah ke 3 hari: izin tetap #1, token agent tetap jalan.
    await waiting.getByRole("radio", { name: "3 hari" }).click();
    await waiting.getByTestId("waiting-save").click();
    await expect(waiting.getByTestId("waiting-saved")).toBeVisible();
    await expect(waiting.getByTestId("waiting-current")).toHaveText("3 hari");
    await expect(mandate.getByTestId("mandate-summary")).toContainText("Izin #1");
    await expect(mandate.getByTestId("mandate-summary")).toContainText("3 hari");
    await expect(agent.getByTestId("agent-needs-mandate")).toHaveCount(0);
    const saved = await page.evaluate(() => localStorage.getItem("stampudu-demo-agent"));
    expect(JSON.parse(saved!).token).toMatch(/^stp_demo_L1000-3000-259200-\d{10}_/);

    await agent.getByLabel("USDC").fill("4");
    await agent.getByLabel("Catatan").fill("Bayar baru");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/dibayar otomatis tanpa persetujuan: 4\.00 USDC/)).toBeVisible();
    const newRow = waiting.getByTestId("held-row").filter({ hasText: "Bayar baru" });
    await expect(newRow).toContainText("dari 3 hari");
    // Pembayaran lama tetap memakai masa tunggu lamanya.
    await expect(oldRow).toContainText("dari 1 jam");
    // Sisa batas tetap terhitung dari pembayaran sebelumnya: 30 - 9 - 4.
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("17,00");

    await waiting.scrollIntoViewIfNeeded();
    await waiting.getByTestId("held-total").scrollIntoViewIfNeeded();
    // 9 + 4 dari agent, ditambah dua contoh bawaan yang masih ditahan (18,50 dan 4,20).
    await expect(waiting.getByTestId("held-total")).toHaveText("35,70", { timeout: 10_000 });
    await expect(waiting).toContainText("4 pembayaran");
    // Tidak ada yang meluber ke samping, termasuk di lebar HP.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    if (shots) await waiting.screenshot({ path: `${shots}/masa-tunggu-${info.project.name}.png` });
    if (shots) await page.screenshot({ path: `${shots}/masa-tunggu-halaman-${info.project.name}.png`, fullPage: true });
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa alamat kontrak: tidak crash, menyebut yang kosong", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=asli");
    const box = page.getByTestId("waiting-not-ready");
    await expect(box).toBeVisible();
    await expect(box).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    if (shots) await page.getByTestId("waiting-panel").screenshot({ path: `${shots}/masa-tunggu-asli-belum-siap-${info.project.name}.png` });
    await box.getByRole("button", { name: "Coba di mode contoh" }).click();
    await expect(page.getByTestId("waiting-needs-mandate")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });
});
