import { describe, expect, it } from "vitest";
import { decimalToUsdc, usdcToDecimal } from "@/lib/usdc";
import { cleanLabel, DEMO_TOKEN_RE, newDemoToken, tokenMessage } from "@/lib/agent-token";
import { newLiveToken, hashToken } from "@/lib/server/token-store";
import { isLiveToken } from "@/lib/agent-token";

describe("nominal USDC untuk agent", () => {
  it("mengubah satuan terkecil ke desimal dan balik", () => {
    expect(usdcToDecimal(BigInt(4_200_000))).toBe("4.20");
    expect(usdcToDecimal(BigInt(1_234_567))).toBe("1.234567");
    expect(usdcToDecimal(BigInt(0))).toBe("0.00");
    expect(decimalToUsdc("4.2")).toBe(BigInt(4_200_000));
    expect(decimalToUsdc("10")).toBe(BigInt(10_000_000));
  });
  it("menolak format yang bisa disalahpahami", () => {
    for (const bad of ["4,20", "-1", "1.2345678", "1e3", "", "abc"]) expect(decimalToUsdc(bad)).toBeNull();
  });
});

describe("token agent", () => {
  it("token contoh dan token asli punya bentuk berbeda", () => {
    expect(DEMO_TOKEN_RE.test(newDemoToken())).toBe(true);
    const live = newLiveToken();
    expect(isLiveToken(live)).toBe(true);
    expect(newLiveToken()).not.toBe(live);
    expect(hashToken(live)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("nama agent dibersihkan", () => {
    expect(cleanLabel("  Agen   Riset ")).toBe("Agen Riset");
    expect(cleanLabel("<script>")).toBeNull();
    expect(cleanLabel("")).toBeNull();
  });
  it("pesan tanda tangan menyebut bahwa tidak ada uang yang pindah", () => {
    const m = tokenMessage({ address: "0xABC", mandateId: "3", label: "Agen", issuedAt: "2026-12-27T00:00:00.000Z" });
    expect(m).toContain("Nomor izin: 3");
    expect(m).toContain("dompet: 0xabc".replace("dompet", "Dompet"));
    expect(m).toContain("tidak memindahkan uang");
  });
});
