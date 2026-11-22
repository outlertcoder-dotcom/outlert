import { describe, expect, it } from "vitest";
import { normalizeHost, safeInternalPath, validateOutboundUrl } from "@/lib/url";

describe("validateOutboundUrl", () => {
  it("accepts https and normalizes", () => {
    const r = validateOutboundUrl(" https://Shop.Example.com/item?id=1#reviews ");
    expect(r).toEqual({ ok: true, url: "https://shop.example.com/item?id=1", host: "shop.example.com", warnings: [] });
  });
  it.each([
    ["http://shop.example.com", "NOT_HTTPS"],
    ["javascript:alert(1)", "NOT_HTTPS"],
    ["https://user:pass@shop.example.com", "CREDENTIALS"],
    ["https://192.168.0.1/admin", "IP_LITERAL"],
    ["https://[::1]/", "IP_LITERAL"],
    ["https://localhost:3000", "INTERNAL_HOST"],
    ["https://intranet/", "INTERNAL_HOST"],
    ["https://svc.internal/x", "INTERNAL_HOST"],
    ["not a url", "INVALID"],
  ])("rejects %s (%s)", (url, reason) => {
    expect(validateOutboundUrl(url)).toEqual({ ok: false, reason });
  });
  it("flags shorteners and punycode hosts", () => {
    const s = validateOutboundUrl("https://bit.ly/abc");
    expect(s.ok && s.warnings).toContain("URL_SHORTENER");
    const p = validateOutboundUrl("https://xn--pple-43d.com/");
    expect(p.ok && p.warnings).toContain("PUNYCODE_HOST");
  });
  it("rejects very long URLs", () => {
    expect(validateOutboundUrl(`https://a.com/${"x".repeat(2100)}`)).toEqual({ ok: false, reason: "TOO_LONG" });
  });
});

describe("safeInternalPath (open-redirect guard)", () => {
  it.each([
    ["/dashboard", "/dashboard"],
    ["/deals/abc?x=1", "/deals/abc?x=1"],
    ["//evil.com", "/"],
    ["/\\evil.com", "/"],
    ["https://evil.com", "/"],
    ["javascript:alert(1)", "/"],
    [null, "/"],
    ["/ok\u0000", "/"],
  ])("%s -> %s", (input, expected) => {
    expect(safeInternalPath(input as string | null)).toBe(expected);
  });
  it("normalizes www", () => {
    expect(normalizeHost("WWW.Example.com")).toBe("example.com");
  });
});
