import { describe, expect, it } from "vitest";
import { parseQueryPlace, stateCodeOf } from "@/lib/search/query-place";

describe("parseQueryPlace", () => {
  it("finds ZIP codes anywhere", () => {
    expect(parseQueryPlace("bike repair 78704")).toMatchObject({ zip: "78704", text: "bike repair", place: [] });
    expect(parseQueryPlace("78701-1234")).toMatchObject({ zip: "78701", text: "" });
  });
  it("treats words after in / near as a place", () => {
    expect(parseQueryPlace("pizza in austin").place[0]).toEqual({
      name: "austin",
      stateCode: null,
      strong: true,
      text: "pizza",
    });
    expect(parseQueryPlace("oil change near Denver, CO").place[0]).toEqual({
      name: "Denver",
      stateCode: "CO",
      strong: true,
      text: "oil change",
    });
    expect(parseQueryPlace("deals in texas")).toMatchObject({ text: "", stateOnly: { code: "TX" }, place: [] });
  });
  it("offers trailing words as weak place candidates, longest first", () => {
    const p = parseQueryPlace("tacos san antonio tx");
    expect(p.place.map((c) => [c.name, c.stateCode, c.text])).toEqual([
      ["tacos san antonio", "TX", ""],
      ["san antonio", "TX", "tacos"],
      ["antonio", "TX", "tacos san"],
    ]);
    expect(p.place.every((c) => !c.strong)).toBe(true);
    expect(parseQueryPlace("iphone case").place.map((c) => c.name)).toEqual(["iphone case", "case"]);
  });
  it("keeps everyday words from becoming states or places", () => {
    expect(stateCodeOf("or")).toBeNull();
    expect(stateCodeOf("OR")).toBe("OR");
    expect(stateCodeOf("tx")).toBe("TX");
    expect(stateCodeOf("New York")).toBe("NY");
    expect(parseQueryPlace("pizza or tacos").stateOnly).toBeNull();
    expect(parseQueryPlace("coffee near me")).toMatchObject({ text: "coffee", place: [], stateOnly: null });
    expect(parseQueryPlace("best deals").place.map((c) => c.name)).toEqual([]);
  });
  it("leaves the matching words without filler", () => {
    expect(parseQueryPlace("best pizza deals in Austin").place[0]?.text).toBe("pizza");
  });
});
