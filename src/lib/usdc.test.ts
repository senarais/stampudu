import { describe, expect, it } from "vitest";
import { decimalToUsdc, usdcToDecimal } from "@/lib/usdc";
import { cleanLabel, DEMO_TOKEN_RE, newDemoToken, tokenMessage } from "@/lib/agent-token";
import { newLiveToken, hashToken } from "@/lib/server/token-store";
import { isLiveToken } from "@/lib/agent-token";

describe("USDC amounts for the agent", () => {
  it("converts the smallest unit to decimal and back", () => {
    expect(usdcToDecimal(BigInt(4_200_000))).toBe("4.20");
    expect(usdcToDecimal(BigInt(1_234_567))).toBe("1.234567");
    expect(usdcToDecimal(BigInt(0))).toBe("0.00");
    expect(decimalToUsdc("4.2")).toBe(BigInt(4_200_000));
    expect(decimalToUsdc("10")).toBe(BigInt(10_000_000));
  });
  it("rejects formats that could be misread", () => {
    for (const bad of ["4,20", "-1", "1.2345678", "1e3", "", "abc"]) expect(decimalToUsdc(bad)).toBeNull();
  });
});

describe("agent token", () => {
  it("demo and live tokens look different", () => {
    expect(DEMO_TOKEN_RE.test(newDemoToken())).toBe(true);
    const live = newLiveToken();
    expect(isLiveToken(live)).toBe(true);
    expect(newLiveToken()).not.toBe(live);
    expect(hashToken(live)).toMatch(/^[0-9a-f]{64}$/);
  });
  it("the agent name is cleaned", () => {
    expect(cleanLabel("  Research   agent ")).toBe("Research agent");
    expect(cleanLabel("<script>")).toBeNull();
    expect(cleanLabel("")).toBeNull();
  });
  it("the signed message says no money moves", () => {
    const m = tokenMessage({ address: "0xABC", mandateId: "3", label: "Agent", issuedAt: "2026-12-27T00:00:00.000Z" });
    expect(m).toContain("Mandate number: 3");
    expect(m).toContain("Wallet: 0xabc");
    expect(m).toContain("moves no money");
  });
});
