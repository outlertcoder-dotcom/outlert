import { describe, expect, it } from "vitest";
import { linkifyParts } from "@/lib/linkify";

describe("linkifyParts", () => {
  it("finds web links and emails, keeping the surrounding text and line breaks", () => {
    expect(linkifyParts("Open 9–5.\nSee https://shop.example.com/menu or mail hi@shop.example.com 🙂")).toEqual([
      { kind: "text", text: "Open 9–5.\nSee " },
      { kind: "url", text: "https://shop.example.com/menu", href: "https://shop.example.com/menu" },
      { kind: "text", text: " or mail " },
      { kind: "email", text: "hi@shop.example.com", href: "mailto:hi@shop.example.com" },
      { kind: "text", text: " 🙂" },
    ]);
  });
  it("adds https to www links and drops trailing punctuation", () => {
    expect(linkifyParts("Visit www.example.com.")).toEqual([
      { kind: "text", text: "Visit " },
      { kind: "url", text: "www.example.com", href: "https://www.example.com/" },
      { kind: "text", text: "." },
    ]);
    expect(linkifyParts("(menu: https://example.com/menu)")[1]).toMatchObject({ text: "https://example.com/menu" });
    expect(linkifyParts("https://en.wikipedia.org/wiki/Foo_(bar)")[0]).toMatchObject({ text: "https://en.wikipedia.org/wiki/Foo_(bar)" });
  });
  it("never produces script links or links with credentials", () => {
    expect(linkifyParts("javascript:alert(1)")).toEqual([{ kind: "text", text: "javascript:alert(1)" }]);
    expect(linkifyParts("https://user:pass@example.com").every((p) => p.kind === "text")).toBe(true);
    expect(linkifyParts("http://localhost").every((p) => p.kind === "text")).toBe(true);
  });
});
