import { defineConfig, devices } from "@playwright/test";

// PW_CHROMIUM_PATH dipakai di server kerja Claude yang tidak bisa mengunduh browser Playwright.
// Di komputer biasa cukup `npx playwright install chromium` dan biarkan kosong.
const executablePath = process.env.PW_CHROMIUM_PATH || undefined;
const launchOptions = executablePath
  ? { executablePath, args: ["--no-sandbox", "--no-zygote", "--disable-gpu", "--use-angle=swiftshader", "--headless=new"] }
  : {};
const port = Number(process.env.PORT || 3100);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 30_000,
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  use: { baseURL: `http://127.0.0.1:${port}`, launchOptions, trace: "off" },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 860 }, launchOptions } },
    { name: "hp", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 }, launchOptions } },
  ],
  webServer: {
    command: `npx next start -p ${port}`,
    url: `http://127.0.0.1:${port}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
