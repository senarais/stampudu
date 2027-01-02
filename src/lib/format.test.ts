import { describe, expect, it } from "vitest";
import { formatDuration, formatUsdc, parseUsdc, shortAddress } from "./format";

describe("formatUsdc", () => {
  it("6 decimals, comma thousands separator", () => {
    expect(formatUsdc(BigInt(18_500_000))).toBe("18.50");
    expect(formatUsdc(BigInt(1_234_567_890_000))).toBe("1,234,567.89");
    expect(formatUsdc(BigInt(0))).toBe("0.00");
  });
});

describe("parseUsdc", () => {
  it("reads English-style numbers", () => {
    expect(parseUsdc("18.5")).toBe(BigInt(18_500_000));
    expect(parseUsdc("1,000")).toBe(BigInt(1_000_000_000));
    expect(parseUsdc("0.000001")).toBe(BigInt(1));
  });
  it("rejects odd input", () => {
    expect(parseUsdc("abc")).toBeNull();
    expect(parseUsdc("-1")).toBeNull();
    expect(parseUsdc("1.1234567")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("is short", () => {
    expect(formatDuration(86_400 + 3600)).toBe("1 day 1 h");
    expect(formatDuration(23 * 3600 + 59 * 60)).toBe("23 h 59 min");
    expect(formatDuration(250)).toBe("4 min 10 s");
    expect(formatDuration(-5)).toBe("0 s");
  });
});

describe("shortAddress", () => {
  it("shortens an address", () => {
    expect(shortAddress("0x036CbD53842c5426634e7929541eC2318f3dCF7e")).toBe("0x036C…CF7e");
  });
});
