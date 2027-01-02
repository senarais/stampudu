import { describe, expect, it } from "vitest";
import { formatDuration, formatUsdc, parseUsdc, shortAddress } from "./format";

describe("formatUsdc", () => {
  it("6 desimal, pemisah ribuan titik", () => {
    expect(formatUsdc(BigInt(18_500_000))).toBe("18,50");
    expect(formatUsdc(BigInt(1_234_567_890_000))).toBe("1.234.567,89");
    expect(formatUsdc(BigInt(0))).toBe("0,00");
  });
});

describe("parseUsdc", () => {
  it("membaca angka gaya Indonesia", () => {
    expect(parseUsdc("18,5")).toBe(BigInt(18_500_000));
    expect(parseUsdc("1.000")).toBe(BigInt(1_000_000_000));
    expect(parseUsdc("0,000001")).toBe(BigInt(1));
  });
  it("menolak isian aneh", () => {
    expect(parseUsdc("abc")).toBeNull();
    expect(parseUsdc("-1")).toBeNull();
    expect(parseUsdc("1,1234567")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("ringkas", () => {
    expect(formatDuration(86_400 + 3600)).toBe("1 hari 1 jam");
    expect(formatDuration(23 * 3600 + 59 * 60)).toBe("23 jam 59 mnt");
    expect(formatDuration(250)).toBe("4 mnt 10 dtk");
    expect(formatDuration(-5)).toBe("0 dtk");
  });
});

describe("shortAddress", () => {
  it("memotong alamat", () => {
    expect(shortAddress("0x036CbD53842c5426634e7929541eC2318f3dCF7e")).toBe("0x036C…CF7e");
  });
});
