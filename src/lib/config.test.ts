import { describe, expect, it } from "vitest";
import { DEFAULT_USDC_BASE_SEPOLIA, missingPublicKeys, readConfig, resolveMode } from "./config";

describe("readConfig", () => {
  it("jalan dengan ENV kosong", () => {
    const c = readConfig({});
    expect(c.escrowAddress).toBeNull();
    expect(c.usdcAddress).toBe(DEFAULT_USDC_BASE_SEPOLIA);
    expect(c.rpcUrl).toBe("https://sepolia.base.org");
  });
  it("menolak alamat yang bukan alamat", () => {
    expect(readConfig({ NEXT_PUBLIC_ESCROW_ADDRESS: "abc" }).escrowAddress).toBeNull();
    const ok = "0x" + "a".repeat(40);
    expect(readConfig({ NEXT_PUBLIC_ESCROW_ADDRESS: ` ${ok} ` }).escrowAddress).toBe(ok);
  });
});

describe("missingPublicKeys", () => {
  it("menyebut semua yang kosong", () => {
    expect(missingPublicKeys({})).toEqual([
      "NEXT_PUBLIC_ESCROW_ADDRESS",
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
    ]);
  });
});

describe("resolveMode", () => {
  it("default mode contoh kalau kontrak belum diisi", () => {
    expect(resolveMode({ configured: false })).toBe("demo");
    expect(resolveMode({ configured: true })).toBe("real");
  });
  it("parameter URL menang, lalu pilihan yang diingat", () => {
    expect(resolveMode({ param: "contoh", stored: "asli", configured: true })).toBe("demo");
    expect(resolveMode({ param: "asli", configured: false })).toBe("real");
    expect(resolveMode({ stored: "contoh", configured: true })).toBe("demo");
    expect(resolveMode({ param: "ngawur", stored: null, configured: true })).toBe("real");
  });
});
