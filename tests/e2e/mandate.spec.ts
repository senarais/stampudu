import { expect, test } from "@playwright/test";

const shots = process.env.SCREENSHOT_DIR;

test.describe("fitur 3: bayar otomatis tanpa menunggu persetujuan", () => {
  test("mode contoh: atur izin sekali, agent bayar sendiri di dalam batas, ditolak di luar batas", async ({ page }, info) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto("/app?mode=contoh");
    const mandate = page.getByTestId("mandate-panel");
    await expect(mandate.getByRole("heading", { name: "Agent bayar sendiri, kamu yang pasang batasnya" })).toBeVisible();

    // Tanpa dompet contoh, form terkunci.
    await expect(mandate.getByTestId("mandate-submit")).toBeDisabled();
    await page.getByTestId("connect-button").click();

    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByLabel("Batas total").fill("15");
    await mandate.getByRole("radio", { name: "1 jam" }).click();
    // "7 hari" juga ada di pilihan masa tunggu sejak fitur 6, jadi dipilih dari kelompok masa berlaku izin.
    await mandate.getByRole("radiogroup", { name: "Izin berlaku selama" }).getByRole("radio", { name: "7 hari" }).click();
    if (shots) await page.screenshot({ path: `${shots}/izin-form-${info.project.name}.png`, fullPage: true });

    // Batas per bayar lebih besar dari total ditolak dengan pesan jelas.
    await mandate.getByLabel("Maks per bayar").fill("20");
    await mandate.getByTestId("mandate-submit").click();
    await expect(mandate.getByRole("alert")).toContainText("tidak boleh lebih besar dari batas total");
    await mandate.getByLabel("Maks per bayar").fill("10");
    await mandate.getByTestId("mandate-submit").click();

    const summary = mandate.getByTestId("mandate-summary");
    await expect(summary).toContainText("Izin #1");
    await expect(summary).toContainText("10,00 USDC");
    await expect(summary).toContainText("15,00 USDC");
    await expect(summary).toContainText("1 jam");
    await expect(summary.getByTestId("mandate-state")).toHaveText("Aktif");

    // Token agent terikat ke izin #1, lalu agent bayar tanpa klik persetujuan apa pun.
    const agent = page.getByTestId("agent-panel");
    await agent.getByTestId("create-token").click();
    await expect(page.getByTestId("agent-token")).toContainText("stp_demo_L1000");
    const saved = await page.evaluate(() => localStorage.getItem("stampudu-demo-agent"));
    expect(JSON.parse(saved!).token).toMatch(/^stp_demo_L1000-1500-3600-\d{10}_/);
    // Number Ticker baru bergerak saat terlihat di layar.
    await page.getByTestId("budget-left").scrollIntoViewIfNeeded();
    await expect(page.getByTestId("budget-left")).toContainText("15,00");

    await agent.getByLabel("USDC").fill("9");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText(/dibayar otomatis tanpa persetujuan: 9\.00 USDC/)).toBeVisible();
    const first = page.getByTestId("agent-payments").getByTestId("stamp").first();
    await expect(first).toHaveAttribute("data-status", "held");
    await expect(first.getByTestId("countdown")).toContainText("59 mnt");
    await expect(page.getByTestId("budget-left")).toContainText("6,00");

    await agent.getByLabel("USDC").fill("10.5");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText("ditolak: Nominalnya melebihi batas per pembayaran yang kamu atur.")).toBeVisible();
    await agent.getByLabel("USDC").fill("7");
    await agent.getByTestId("agent-pay").click();
    await expect(page.getByText("ditolak: Nominalnya melebihi sisa batas total izin.")).toBeVisible();
    if (shots) await page.screenshot({ path: `${shots}/izin-agent-bayar-otomatis-${info.project.name}.png`, fullPage: true });

    // Ubah batas: izin baru, token lama tidak berlaku dan harus dibuat ulang.
    await mandate.getByRole("button", { name: "Ubah batas" }).click();
    await mandate.getByLabel("Batas total").fill("50");
    await mandate.getByTestId("mandate-submit").click();
    await expect(summary).toContainText("Izin #2");
    await expect(agent.getByTestId("create-token")).toContainText("izin #2");

    // Cabut izin: agent tidak punya jalan bayar lagi.
    await mandate.getByTestId("mandate-revoke").click();
    await expect(agent.getByTestId("agent-needs-mandate")).toBeVisible();
    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("mode asli tanpa kontrak dan key server: tidak crash, menyebut yang kosong", async ({ page }, info) => {
    await page.goto("/app?mode=asli");
    const box = page.getByTestId("mandate-not-ready");
    await expect(box).toBeVisible();
    await expect(box).toContainText("NEXT_PUBLIC_ESCROW_ADDRESS");
    await expect(box).toContainText("RELAYER_PRIVATE_KEY");
    if (shots) await page.screenshot({ path: `${shots}/izin-asli-belum-siap-${info.project.name}.png` });
  });
});
