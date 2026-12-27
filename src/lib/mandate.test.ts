import { describe, expect, it } from "vitest";
import { encodeDemoLimits, parseDemoLimits, parseMandateForm, sameLimits } from "@/lib/mandate";
import { DEMO_TOKEN_RE, newDemoToken } from "@/lib/agent-token";
import { agentErrorToIndonesian } from "@/lib/agent-errors";

const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);

describe("izin bayar otomatis", () => {
  it("membaca form jadi batas izin", () => {
    const r = parseMandateForm({ perPayment: "25", total: "100,50", delaySeconds: 86400, days: 30 }, NOW);
    expect(r).toEqual({
      ok: true,
      limits: { maxPerPayment: BigInt(25_000_000), totalLimit: BigInt(100_500_000), delaySeconds: 86400, expiresAt: NOW / 1000 + 30 * 86400 },
    });
  });

  it("menolak isian yang tidak masuk akal, dengan pesan bahasa Indonesia", () => {
    const bad = (perPayment: string, total: string, delaySeconds = 86400, days = 30) =>
      parseMandateForm({ perPayment, total, delaySeconds, days }, NOW);
    expect(bad("0", "10")).toMatchObject({ ok: false, error: expect.stringContaining("per pembayaran") });
    expect(bad("50", "10")).toMatchObject({ ok: false, error: expect.stringContaining("tidak boleh lebih besar") });
    expect(bad("1.234", "10")).toMatchObject({ ok: false });
    expect(bad("1", "2000000")).toMatchObject({ ok: false, error: expect.stringContaining("1.000.000") });
    expect(bad("1", "10", 10)).toMatchObject({ ok: false, error: expect.stringContaining("Masa tunggu") });
    expect(bad("abc", "10")).toMatchObject({ ok: false });
  });

  it("batas izin ikut di token contoh dan bisa dibaca lagi", () => {
    const r = parseMandateForm({ perPayment: "12.5", total: "40", delaySeconds: 3600, days: 7 }, NOW);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    expect(token).toMatch(DEMO_TOKEN_RE);
    expect(token.startsWith(`stp_demo_${encodeDemoLimits(r.limits)}_`)).toBe(true);
    expect(sameLimits(parseDemoLimits(token), r.limits)).toBe(true);
    expect(parseDemoLimits(newDemoToken())).toBeNull();
    expect(parseDemoLimits("stp_demo_L5000-100-86400-1767225600_abcdefgh")).toBeNull(); // per > total
  });

  it("pesan tolak dari server diterjemahkan untuk halaman", () => {
    expect(agentErrorToIndonesian("The amount is above the per-payment limit the owner set.")).toContain("batas per pembayaran");
    expect(agentErrorToIndonesian("The amount is above what is left of the total budget the owner set.")).toContain("batas total");
    expect(agentErrorToIndonesian("sesuatu yang aneh")).toBe("Server menolak permintaan ini.");
  });
});

describe("delayLabel dan demoStateKey (fitur 4)", () => {
  it("menampilkan masa tunggu dengan kata biasa", async () => {
    const { delayLabel } = await import("@/lib/mandate");
    expect(delayLabel(86400)).toBe("24 jam");
    expect(delayLabel(3 * 86400)).toBe("3 hari");
    expect(delayLabel(90 * 60)).toBe("1 jam 30 mnt");
    expect(delayLabel(86400 + 6 * 3600)).toBe("1 hari 6 jam");
  });
  it("kunci data contoh tidak ikut berubah saat batas izin berubah", async () => {
    const { demoStateKey } = await import("@/lib/mandate");
    expect(demoStateKey("stp_demo_L1000-3000-3600-1767225600_abcDEF123456")).toBe("abcDEF123456");
    expect(demoStateKey("stp_demo_L1000-3000-259200-1767225600_abcDEF123456")).toBe("abcDEF123456");
    expect(demoStateKey("stp_demo_testtoken01")).toBe("stp_demo_testtoken01");
  });
});
