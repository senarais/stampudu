import { describe, expect, it } from "vitest";
import { DEFAULT_USDC_BASE_SEPOLIA, missingPublicKeys, readConfig, resolveMode } from "./config";

describe("readConfig", () => {
  it("works with an empty ENV", () => {
    const c = readConfig({});
    expect(c.escrowAddress).toBeNull();
    expect(c.usdcAddress).toBe(DEFAULT_USDC_BASE_SEPOLIA);
    expect(c.rpcUrl).toBe("https://sepolia.base.org");
  });
  it("rejects values that are not addresses", () => {
    expect(readConfig({ NEXT_PUBLIC_ESCROW_ADDRESS: "abc" }).escrowAddress).toBeNull();
    const ok = "0x" + "a".repeat(40);
    expect(readConfig({ NEXT_PUBLIC_ESCROW_ADDRESS: ` ${ok} ` }).escrowAddress).toBe(ok);
  });
});

describe("missingPublicKeys", () => {
  it("names every empty value", () => {
    expect(missingPublicKeys({})).toEqual([
      "NEXT_PUBLIC_ESCROW_ADDRESS",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]);
  });
});

describe("resolveMode", () => {
  it("defaults to demo mode when the contract is not set", () => {
    expect(resolveMode({ configured: false })).toBe("demo");
    expect(resolveMode({ configured: true })).toBe("real");
  });
  it("the URL parameter wins, then the remembered choice", () => {
    expect(resolveMode({ param: "demo", stored: "live", configured: true })).toBe("demo");
    expect(resolveMode({ param: "live", configured: false })).toBe("real");
    expect(resolveMode({ stored: "demo", configured: true })).toBe("demo");
    expect(resolveMode({ param: "nonsense", stored: null, configured: true })).toBe("real");
  });
});
