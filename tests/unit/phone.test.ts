import { describe, expect, it } from "vitest";
import { normalizeCanadianPhone } from "@/lib/phone";

describe("normalizeCanadianPhone", () => {
  it("normalizes common GTA and Canadian phone formatting variations to E.164", () => {
    expect(normalizeCanadianPhone("4165550199")).toBe("+14165550199");
    expect(normalizeCanadianPhone("(416) 555-0199")).toBe("+14165550199");
    expect(normalizeCanadianPhone("416-555-0199")).toBe("+14165550199");
    expect(normalizeCanadianPhone("416.555.0199")).toBe("+14165550199");
    expect(normalizeCanadianPhone("+1 905 555 0142")).toBe("+19055550142");
    expect(normalizeCanadianPhone("1-647-555-0188")).toBe("+16475550188");
    expect(normalizeCanadianPhone("  +1 (437) 555-0123  ")).toBe("+14375550123");
  });

  it("rejects invalid lengths, non-NANP country codes, letters, and invalid area codes", () => {
    expect(normalizeCanadianPhone("")).toBeNull();
    expect(normalizeCanadianPhone("   ")).toBeNull();
    expect(normalizeCanadianPhone("416555019")).toBeNull();
    expect(normalizeCanadianPhone("41655501999")).toBeNull();
    expect(normalizeCanadianPhone("+44 20 7946 0958")).toBeNull();
    expect(normalizeCanadianPhone("416-CALL-NOW")).toBeNull();
    expect(normalizeCanadianPhone("016-555-0199")).toBeNull();
    expect(normalizeCanadianPhone("116-555-0199")).toBeNull();
    expect(normalizeCanadianPhone("911-555-0199")).toBeNull();
    expect(normalizeCanadianPhone("416-055-0199")).toBeNull();
    expect(normalizeCanadianPhone("416+555-0199")).toBeNull();
  });
});
