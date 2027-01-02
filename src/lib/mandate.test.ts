import { describe, expect, it } from "vitest";
import { encodeDemoLimits, parseDemoLimits, parseMandateForm, sameLimits } from "@/lib/mandate";
import { DEMO_TOKEN_RE, newDemoToken } from "@/lib/agent-token";
import { agentErrorToPlain } from "@/lib/agent-errors";

const NOW = Date.UTC(2026, 11, 27, 0, 0, 0);

describe("automatic payment mandate", () => {
  it("reads the form into mandate limits", () => {
    const r = parseMandateForm({ perPayment: "25", total: "100.50", delaySeconds: 86400, days: 30 }, NOW);
    expect(r).toEqual({
      ok: true,
      limits: { maxPerPayment: BigInt(25_000_000), totalLimit: BigInt(100_500_000), delaySeconds: 86400, expiresAt: NOW / 1000 + 30 * 86400 },
    });
  });

  it("rejects input that makes no sense, with a plain message", () => {
    const bad = (perPayment: string, total: string, delaySeconds = 86400, days = 30) =>
      parseMandateForm({ perPayment, total, delaySeconds, days }, NOW);
    expect(bad("0", "10")).toMatchObject({ ok: false, error: expect.stringContaining("per-payment") });
    expect(bad("50", "10")).toMatchObject({ ok: false, error: expect.stringContaining("can't be larger") });
    expect(bad("1.234", "10")).toMatchObject({ ok: false });
    expect(bad("1", "2000000")).toMatchObject({ ok: false, error: expect.stringContaining("1,000,000") });
    expect(bad("1", "10", 10)).toMatchObject({ ok: false, error: expect.stringContaining("waiting period") });
    expect(bad("abc", "10")).toMatchObject({ ok: false });
  });

  it("mandate limits travel inside the demo token and can be read back", () => {
    const r = parseMandateForm({ perPayment: "12.5", total: "40", delaySeconds: 3600, days: 7 }, NOW);
    if (!r.ok) throw new Error(r.error);
    const token = newDemoToken(r.limits);
    expect(token).toMatch(DEMO_TOKEN_RE);
    expect(token.startsWith(`stp_demo_${encodeDemoLimits(r.limits)}_`)).toBe(true);
    expect(sameLimits(parseDemoLimits(token), r.limits)).toBe(true);
    expect(parseDemoLimits(newDemoToken())).toBeNull();
    expect(parseDemoLimits("stp_demo_L5000-100-86400-1767225600_abcdefgh")).toBeNull(); // per > total
  });

  it("server refusals are reworded for the page", () => {
    expect(agentErrorToPlain("The amount is above the per-payment limit the owner set.")).toContain("per-payment limit");
    expect(agentErrorToPlain("The amount is above what is left of the total budget the owner set.")).toContain("total limit");
    expect(agentErrorToPlain("something odd")).toBe("The server refused this request.");
  });
});

describe("delayLabel and demoStateKey", () => {
  it("shows the waiting period in plain words", async () => {
    const { delayLabel } = await import("@/lib/mandate");
    expect(delayLabel(86400)).toBe("24 hours");
    expect(delayLabel(3 * 86400)).toBe("3 days");
    expect(delayLabel(90 * 60)).toBe("1 h 30 min");
    expect(delayLabel(86400 + 6 * 3600)).toBe("1 day 6 h");
  });
  it("the demo data key stays the same when limits change", async () => {
    const { demoStateKey } = await import("@/lib/mandate");
    expect(demoStateKey("stp_demo_L1000-3000-3600-1767225600_abcDEF123456")).toBe("abcDEF123456");
    expect(demoStateKey("stp_demo_L1000-3000-259200-1767225600_abcDEF123456")).toBe("abcDEF123456");
    expect(demoStateKey("stp_demo_testtoken01")).toBe("stp_demo_testtoken01");
  });
});
